#!/usr/bin/env python3
from test_local import require_local, account_password

import importlib.util
import sys
import time
from pathlib import Path

source = Path(__file__).with_name(
    "test-license-allocation.py"
)

spec = importlib.util.spec_from_file_location(
    "allocation_test", source
)

t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)


def compose(*args):
    return t.run([
        "docker", "compose", *args
    ])


def ensure(condition, message):
    if not condition:
        raise RuntimeError(message)


def broker_ready():
    try:
        compose(
            "exec", "-T", "rabbitmq",
            "rabbitmq-diagnostics",
            "-q", "check_running"
        )
        return True
    except Exception:
        return False


def broker_node():
    return compose(
        "exec", "-T", "rabbitmq",
        "rabbitmqctl", "-q", "eval",
        "node()."
    )


def retry_count(order_id):
    value = t.sql("order_db", f"""
        SELECT "RetryCount"
        FROM outbox_messages
        WHERE "AggregateId" = {t.literal(order_id)}
          AND "RoutingKey" = 'order.paid';
    """)

    return int(value or 0)


def order_event_published(order_id):
    return t.sql("order_db", f"""
        SELECT count(*)
        FROM outbox_messages
        WHERE "AggregateId" = {t.literal(order_id)}
          AND "RoutingKey" = 'order.paid'
          AND "PublishedAtUtc" IS NOT NULL;
    """) == "1"


def completed(order_id):
    return (
        t.fulfillment(order_id) == "ASSIGNED"
        and t.order_status(order_id) == "COMPLETED"
        and t.assigned_count(order_id) == 1
    )


def queue_counts(queue):
    output = compose(
        "exec", "-T", "rabbitmq",
        "rabbitmqctl", "--quiet",
        "list_queues", "-p", "/",
        "name",
        "messages_ready",
        "messages_unacknowledged",
        "consumers"
    )

    for line in output.splitlines():
        parts = line.split()

        if len(parts) == 4 and parts[0] == queue:
            return tuple(map(int, parts[1:]))

    raise RuntimeError(
        f"Queue not found: {queue}"
    )


def consumers_ready():
    try:
        return (
            queue_counts(
                "license-vault.order-paid"
            )[2] == 1
            and queue_counts(
                "order.license-events"
            )[2] == 1
        )
    except Exception:
        return False


def main():
    print("================================")
    print(" License Resilience Testing")
    print("================================")
    print("Run ID:", t.RUN_ID)

    require_local()

    ensure(
        consumers_ready(),
        "Both consumers must be running."
    )

    ensure(
        t.wait_for(t.queue_idle, timeout=30),
        "Business queues are not empty."
    )

    # Previous negative-event tests may intentionally retain dead letters.
    # Compare counts, never purge existing broker evidence.
    dead_baseline = {queue: queue_counts(queue)[:2] for queue in (
        "license-vault.order-paid.dead", "order.license-events.dead"
    )}

    t.MANAGER = t.login("catalog_manager")
    t.COORDINATOR = t.login("license_coordinator")

    # Create isolated demo products before stopping RabbitMQ.
    p1 = t.create_product("offline", 2)
    p2 = t.create_product("persistent", 2)

    # FT01 - FT03: RabbitMQ offline and recovery.
    print("\nStopping RabbitMQ...", flush=True)

    try:
        compose("stop", "rabbitmq")

        o1 = t.make_order(p1, 1)

        retried = t.wait_for(
            lambda: retry_count(o1) > 0,
            timeout=120,
        )

        t.check(
            "FT01: Offline event retained in Order Outbox",
            not order_event_published(o1)
            and t.order_status(o1) == "PAID"
            and t.assigned_count(o1) == 0,
        )

        t.check(
            "FT02: Outbox records a failed publish and retry",
            retried
        )

    finally:
        print("\nRestoring RabbitMQ...", flush=True)
        compose("start", "rabbitmq")

    ensure(
        t.wait_for(broker_ready, timeout=120),
        "RabbitMQ did not recover."
    )

    recovered = t.wait_for(
        lambda: completed(o1) and order_event_published(o1),
        timeout=180,
    )
    t.check(
        "FT03: Order completed automatically after recovery",
        recovered,
    )
    if not recovered:
        print("FT03 diagnostics:",
              "status=", t.order_status(o1),
              "fulfillment=", t.fulfillment(o1),
              "assigned=", t.assigned_count(o1),
              "paid_published=", order_event_published(o1),
              "retry_count=", retry_count(o1),
              flush=True)
        print("FT03 queue counts:",
              queue_counts("license-vault.order-paid"),
              queue_counts("order.license-events"), flush=True)

    ensure(
        t.wait_for(consumers_ready, timeout=90),
        "Consumers did not reconnect."
    )

    ensure(
        t.wait_for(t.queue_idle, timeout=30),
        "Business queues are not empty."
    )

    # FT04: Persistent message survives broker recreation.
    print(
        "\nStopping License Vault Consumer...",
        flush=True,
    )

    try:
        compose("stop", "license-vault")

        ensure(
            t.wait_for(
                lambda: queue_counts(
                    "license-vault.order-paid"
                )[2] == 0,
                timeout=30,
            ),
            "License Consumer did not stop."
        )

        o2 = t.make_order(p2, 1)

        ensure(
            t.wait_for(
                lambda: order_event_published(o2)
                and queue_counts(
                    "license-vault.order-paid"
                )[:2] == (1, 0),
                timeout=120,
            ),
            "Persistent event was not queued."
        )

        node_before = broker_node()

        # Stop publisher so the test can verify that
        # the original message survives without republishing.
        compose("stop", "order")

        print(
            "Recreating RabbitMQ with existing volume...",
            flush=True,
        )

        compose(
            "up", "-d", "--no-deps",
            "--force-recreate", "rabbitmq"
        )

        ensure(
            t.wait_for(broker_ready, timeout=120),
            "RabbitMQ failed after recreate."
        )

        def retained_message_ready():
            try:
                return (
                    broker_node() == node_before
                    and queue_counts("license-vault.order-paid") == (1, 0, 0)
                )
            except Exception:
                return False

        # check_running alone does not guarantee restored queue counters.
        # Both publisher and consumer remain stopped during this bounded wait.
        survived = t.wait_for(retained_message_ready, timeout=90)
        print("FT04 expected node:", node_before, flush=True)
        print("FT04 actual node:", broker_node(), flush=True)
        print("FT04 queue (ready, unacked, consumers):",
              queue_counts("license-vault.order-paid"), flush=True)

        t.check(
            "FT04: Persistent message survives broker recreate",
            survived,
        )

        ensure(
            survived,
            "Persistent message or broker node was lost."
        )

    finally:
        compose("start", "rabbitmq")

        ensure(
            t.wait_for(broker_ready, timeout=120),
            "RabbitMQ requires manual recovery."
        )

        compose("start", "order", "license-vault")

    t.check(
        "FT04B: Retained event consumed after restart",
        t.wait_for(
            lambda: completed(o2),
            timeout=180,
        )
        and t.assigned_count(o2) == 1,
    )

    t.check(
        "FT04C: Both consumers reconnected",
        t.wait_for(consumers_ready, timeout=90),
    )

    t.check(
        "FT04D: Business queues drained successfully",
        t.wait_for(t.queue_idle, timeout=60),
    )
    ensure(all(queue_counts(queue)[:2] == before for queue, before in dead_baseline.items()),
           "Unexpected new dead-letter events during resilience test")


if __name__ == "__main__":
    try:
        main()

    except Exception as exc:
        t.FAILED += 1

        print(
            f"[ERROR] {type(exc).__name__}: {exc}",
            flush=True,
        )

    finally:
        print("\n================================")
        print("RUN ID :", t.RUN_ID)
        print("PASSED :", t.PASSED)
        print("FAILED :", t.FAILED)
        print("TOTAL  :", t.PASSED + t.FAILED)
        print("================================")

        print("\nTest product IDs:")
        for product_id in t.TEST_PRODUCTS:
            print(product_id)

        print("\nTest order IDs:")
        for order_id in t.TEST_ORDERS:
            print(order_id)

    sys.exit(
        0 if t.PASSED == 7
        and t.FAILED == 0 else 1
    )
