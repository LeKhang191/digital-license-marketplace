using System;
using Microsoft.EntityFrameworkCore.Migrations;

namespace OrderService.Infrastructure.Persistence.Migrations;

// Delivery audit table is SQL-only; outbox cancellation is tracked by EF.
public partial class AddPreorderDeliveryHistory : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<DateTime>("CanceledAtUtc", "outbox_messages", type: "timestamp with time zone", nullable: true);
        m.DropCheckConstraint("CK_refund_operations_mode", "refund_operations");
        m.AddCheckConstraint("CK_refund_operations_mode", "refund_operations", "\"Mode\" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT', 'PREORDER_CANCEL')");
        m.Sql("""
        CREATE TABLE preorder_delivery_history (
            "Id" uuid PRIMARY KEY,
            "OrderId" uuid NOT NULL REFERENCES orders("Id") ON DELETE RESTRICT,
            "PreviousAtUtc" timestamptz NOT NULL,
            "DeliveryAtUtc" timestamptz NOT NULL CHECK ("DeliveryAtUtc" > "PreviousAtUtc"),
            "ChangedAtUtc" timestamptz NOT NULL,
            "ChangedBy" text NOT NULL,
            "Reason" varchar(500) NOT NULL
        );
        CREATE INDEX "IX_preorder_delivery_history_OrderId_ChangedAtUtc"
            ON preorder_delivery_history ("OrderId", "ChangedAtUtc");
        """);
    }
    protected override void Down(MigrationBuilder m)
    {
        // Do not silently reactivate canceled fulfillment or remove financial history.
        m.Sql("""
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM outbox_messages WHERE "CanceledAtUtc" IS NOT NULL)
                    OR EXISTS (SELECT 1 FROM preorder_delivery_history)
                    OR EXISTS (SELECT 1 FROM refund_operations WHERE "Mode" = 'PREORDER_CANCEL')
                THEN RAISE EXCEPTION 'Preorder cancellation/delay history exists; downgrade requires an explicit recovery plan'; END IF;
            END $$;
            """);
        m.Sql("DROP TABLE preorder_delivery_history;");
        m.DropCheckConstraint("CK_refund_operations_mode", "refund_operations");
        m.AddCheckConstraint("CK_refund_operations_mode", "refund_operations", "\"Mode\" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT')");
        m.DropColumn("CanceledAtUtc", "outbox_messages");
    }
}
