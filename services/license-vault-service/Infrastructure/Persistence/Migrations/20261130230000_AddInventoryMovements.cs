using Microsoft.EntityFrameworkCore.Migrations;

namespace LicenseVault.Api.Infrastructure.Persistence.Migrations;

// SQL-owned audit tables and trigger: intentionally outside the EF entity model.
public sealed partial class AddInventoryMovements : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE inventory_history_start ("StartedAtUtc" timestamptz NOT NULL);
        INSERT INTO inventory_history_start VALUES (clock_timestamp());
        CREATE TABLE inventory_movements (
            "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            "ProductId" uuid NOT NULL, "LicenseId" uuid NOT NULL,
            "OrderId" uuid NULL, "Kind" text NOT NULL,
            "UnitCostVnd" numeric(18,2) NULL, "Method" text NULL,
            "CreatedAtUtc" timestamptz NOT NULL DEFAULT clock_timestamp()
        );
        CREATE INDEX inventory_movements_product_idx ON inventory_movements ("ProductId", "Id" DESC);
        CREATE INDEX inventory_movements_order_idx ON inventory_movements ("OrderId");
        CREATE FUNCTION record_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $fn$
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
        CREATE TRIGGER inventory_movement_trigger AFTER INSERT OR UPDATE OF "Status" ON license_keys
          FOR EACH ROW EXECUTE FUNCTION record_inventory_movement();
        """);

    protected override void Down(MigrationBuilder m) => m.Sql("""
        DROP TRIGGER inventory_movement_trigger ON license_keys;
        DROP FUNCTION record_inventory_movement();
        DROP TABLE inventory_movements;
        DROP TABLE inventory_history_start;
        """);
}
