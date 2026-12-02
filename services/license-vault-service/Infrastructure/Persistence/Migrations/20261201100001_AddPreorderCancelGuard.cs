using Microsoft.EntityFrameworkCore.Migrations;

namespace LicenseVault.Api.Infrastructure.Persistence.Migrations;

public partial class AddPreorderCancelGuard : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.DropCheckConstraint("CK_license_keys_Status", "license_keys");
        m.AddCheckConstraint("CK_license_keys_Status", "license_keys", "\"Status\" IN ('AVAILABLE', 'ASSIGNED', 'DISABLED', 'RESERVED')");
        m.Sql("""
        CREATE OR REPLACE FUNCTION record_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $fn$
        DECLARE kind text; order_id uuid; unit_cost numeric(18,2); source_method text;
        BEGIN
            IF TG_OP = 'INSERT' THEN
                kind := 'IMPORT'; order_id := NEW."OrderId";
            ELSIF OLD."Status" = NEW."Status" THEN
                RETURN NEW;
            ELSIF NEW."Status" = 'RESERVED' THEN
                kind := 'RESERVE'; order_id := NEW."OrderId";
            ELSIF OLD."Status" = 'RESERVED' AND NEW."Status" = 'AVAILABLE' THEN
                kind := 'RELEASE'; order_id := OLD."OrderId";
            ELSIF NEW."Status" = 'ASSIGNED' THEN
                kind := 'ASSIGN'; order_id := NEW."OrderId";
            ELSIF NEW."Status" = 'AVAILABLE' THEN
                kind := 'RETURN'; order_id := OLD."OrderId";
            ELSIF NEW."Status" = 'DISABLED' THEN
                kind := 'DISABLE'; order_id := OLD."OrderId";
            ELSE
                RETURN NEW;
            END IF;
            SELECT b."UnitCostVnd", b."Method" INTO unit_cost, source_method
              FROM license_import_batches b WHERE b."Id" = NEW."ImportBatchId";
            INSERT INTO inventory_movements ("ProductId", "LicenseId", "OrderId", "Kind", "UnitCostVnd", "Method")
              VALUES (NEW."ProductId", NEW."Id", order_id, kind, unit_cost, source_method);
            RETURN NEW;
        END;
        $fn$;
        """);
        m.DropCheckConstraint("CK_license_refund_guard_mode", "license_refund_guards");
        m.AddCheckConstraint("CK_license_refund_guard_mode", "license_refund_guards", "\"Mode\" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT', 'PREORDER_CANCEL')");
    }
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("""
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM license_keys WHERE "Status"='RESERVED')
                    OR EXISTS (SELECT 1 FROM allocation_results WHERE "Status" IN ('RESERVING_STOCK','STOCK_RESERVED','CANCELED'))
                    OR EXISTS (SELECT 1 FROM inventory_movements WHERE "Kind" IN ('RESERVE','RELEASE'))
                THEN RAISE EXCEPTION 'Preorder stock history exists; downgrade requires explicit recovery'; END IF;
            END $$;
            """);
        m.DropCheckConstraint("CK_license_keys_Status", "license_keys");
        m.AddCheckConstraint("CK_license_keys_Status", "license_keys", "\"Status\" IN ('AVAILABLE', 'ASSIGNED', 'DISABLED')");
        m.Sql("""
        CREATE OR REPLACE FUNCTION record_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $fn$
        DECLARE kind text; order_id uuid; unit_cost numeric(18,2); source_method text;
        BEGIN
            IF TG_OP = 'INSERT' THEN
                kind := 'IMPORT'; order_id := NEW."OrderId";
            ELSIF OLD."Status" = NEW."Status" THEN
                RETURN NEW;
            ELSIF NEW."Status" = 'ASSIGNED' THEN
                kind := 'ASSIGN'; order_id := NEW."OrderId";
            ELSIF NEW."Status" = 'AVAILABLE' THEN
                kind := 'RETURN'; order_id := OLD."OrderId";
            ELSIF NEW."Status" = 'DISABLED' THEN
                kind := 'DISABLE'; order_id := OLD."OrderId";
            ELSE
                RETURN NEW;
            END IF;
            SELECT b."UnitCostVnd", b."Method" INTO unit_cost, source_method
              FROM license_import_batches b WHERE b."Id" = NEW."ImportBatchId";
            INSERT INTO inventory_movements ("ProductId", "LicenseId", "OrderId", "Kind", "UnitCostVnd", "Method")
              VALUES (NEW."ProductId", NEW."Id", order_id, kind, unit_cost, source_method);
            RETURN NEW;
        END;
        $fn$;
        """);
        m.DropCheckConstraint("CK_license_refund_guard_mode", "license_refund_guards");
        m.AddCheckConstraint("CK_license_refund_guard_mode", "license_refund_guards", "\"Mode\" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT')");
    }
}
