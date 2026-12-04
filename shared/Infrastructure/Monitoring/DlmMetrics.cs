using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace Marketplace.Shared.Monitoring;

// Fixed labels and buckets: never export URLs, identifiers, tokens or payloads.
public static class DlmMetrics
{
    private const int MetricsPort = 9091;
    private static readonly double[] Bounds = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];
    private static readonly long[] Buckets = new long[Bounds.Length];
    private static readonly long[] Status = new long[6];
    private static readonly object Gate = new();
    private static long count, active, sent, failedAttempts;
    private static double sum;
    private static readonly long Started = Stopwatch.GetTimestamp();
    private static readonly ConcurrentDictionary<string, long> BusinessEvents = new(
        new Dictionary<string, long>(StringComparer.Ordinal)
        {
            ["licenses_assigned"] = 0, ["license_import_batch"] = 0,
            ["promotion_hold_created"] = 0, ["refund_succeeded"] = 0,
            ["vnpay_payment_succeeded"] = 0, ["wallet_payment_succeeded"] = 0,
            ["wishlist_price_drop"] = 0
        }, StringComparer.Ordinal);

    // Fixed low-cardinality event names, present from startup. Unknown labels are ignored;
    // monitoring must never throw after a committed business operation.
    public static void BusinessEvent(string name, long amount = 1)
    {
        if (amount > 0 && BusinessEvents.ContainsKey(name))
            BusinessEvents.AddOrUpdate(name, amount, (_, n) => n + amount);
    }

    public static void NotificationAttempt(bool success)
    {
        if (success) Interlocked.Increment(ref sent);
        else Interlocked.Increment(ref failedAttempts);
    }

    public static void UseDlmMetrics(this WebApplication app, bool openApi = false, bool notification = false)
    {
        app.Use(async (context, next) =>
        {
            var path = context.Request.Path.Value;
            var isMetrics = string.Equals(path, "/metrics", StringComparison.OrdinalIgnoreCase);
            var isDocs = context.Request.Path.StartsWithSegments("/openapi", StringComparison.OrdinalIgnoreCase);
            // Admin endpoints must not be served by the public application listener.
            if (context.Connection.LocalPort == MetricsPort)
            {
                if (isMetrics && HttpMethods.IsGet(context.Request.Method))
                {
                    context.Response.ContentType = "text/plain; version=0.0.4; charset=utf-8";
                    await context.Response.WriteAsync(Render(notification, app.Configuration["Smtp:Enabled"]), context.RequestAborted);
                    return;
                }
                if (openApi && isDocs && HttpMethods.IsGet(context.Request.Method))
                {
                    await next(context);
                    return;
                }
                context.Response.StatusCode = 404;
                return;
            }
            if (isMetrics || isDocs || notification)
            {
                context.Response.StatusCode = 404;
                return;
            }
            if (string.Equals(path, "/health", StringComparison.OrdinalIgnoreCase)) { await next(context); return; }
            var start = Stopwatch.GetTimestamp();
            Interlocked.Increment(ref active);
            var status = 500;
            try
            {
                await next(context);
                status = context.Response.StatusCode;
            }
            finally
            {
                var seconds = Stopwatch.GetElapsedTime(start).TotalSeconds;
                lock (Gate)
                {
                    count++;
                    sum += seconds;
                    Status[Math.Clamp(status / 100, 0, 5)]++;
                    for (int i = 0; i < Bounds.Length; i++)
                        if (seconds <= Bounds[i]) Buckets[i]++;
                }
                Interlocked.Decrement(ref active);
            }
        });
    }

    private static string Render(bool notification, string? smtpEnabled)
    {
        var sb = new StringBuilder();
        void Line(string name, double value) => sb.Append(name).Append(' ').Append(value.ToString("R", CultureInfo.InvariantCulture)).Append('\n');
        void Type(string name, string type, string help) => sb.Append("# HELP ").Append(name).Append(' ').Append(help).Append('\n').Append("# TYPE ").Append(name).Append(' ').Append(type).Append('\n');
        Type("dlm_process_uptime_seconds", "gauge", "Seconds since metrics initialization.");
        Line("dlm_process_uptime_seconds", Stopwatch.GetElapsedTime(Started).TotalSeconds);
        Type("dlm_http_requests_in_flight", "gauge", "Current HTTP requests excluding administrative endpoints.");
        Line("dlm_http_requests_in_flight", Interlocked.Read(ref active));
        Type("dlm_http_requests_total", "counter", "Completed HTTP requests by status class (unhandled exceptions count as 5xx).");
        Type("dlm_http_request_duration_seconds", "histogram", "HTTP request duration in seconds.");
        lock (Gate)
        {
            for (int i = 0; i < Status.Length; i++) Line($"dlm_http_requests_total{{status_class=\"{(i == 0 ? "other" : $"{i}xx")}\"}}", Status[i]);
            for (int i = 0; i < Bounds.Length; i++) Line($"dlm_http_request_duration_seconds_bucket{{le=\"{Bounds[i].ToString(CultureInfo.InvariantCulture)}\"}}", Buckets[i]);
            Line("dlm_http_request_duration_seconds_bucket{le=\"+Inf\"}", count);
            Line("dlm_http_request_duration_seconds_count", count);
            Line("dlm_http_request_duration_seconds_sum", sum);
        }
        if (notification)
        {
            Type("dlm_notification_consumer_ready", "gauge", "RabbitMQ consumer readiness marker (1=connected).");
            Line("dlm_notification_consumer_ready", File.Exists("/tmp/notification-ready") ? 1 : 0);
            Type("dlm_notification_smtp_enabled", "gauge", "SMTP configured enabled (not delivery proof).");
            Line("dlm_notification_smtp_enabled", bool.TryParse(smtpEnabled, out var enabled) && enabled ? 1 : 0);
            Type("dlm_notification_attempts_total", "counter", "Committed notification send attempts by outcome.");
            Line("dlm_notification_attempts_total{outcome=\"sent\"}", Interlocked.Read(ref sent));
            Line("dlm_notification_attempts_total{outcome=\"failed\"}", Interlocked.Read(ref failedAttempts));
        }
        if (!BusinessEvents.IsEmpty)
        {
            Type("dlm_business_events_total", "counter", "Committed domain business events.");
            foreach (var kv in BusinessEvents.OrderBy(k => k.Key, StringComparer.Ordinal))
                Line($"dlm_business_events_total{{event=\"{kv.Key}\"}}", kv.Value);
        }
        return sb.ToString();
    }
}
