using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddPricingRules : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("PricingMode", "products", type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "Manual");
        m.AddColumn<decimal>("PricingAdjustment", "products", type: "numeric(12,2)", precision: 12, scale: 2, nullable: false, defaultValue: 0m);
        m.AddColumn<decimal>("MinimumPrice", "products", type: "numeric(12,2)", precision: 12, scale: 2, nullable: false, defaultValue: 0m);
        m.Sql("""
            CREATE TABLE product_price_history (
                "Id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                "ProductId" uuid NOT NULL, "ProductName" text NOT NULL, "OldPrice" numeric(12,2) NOT NULL,
                "NewPrice" numeric(12,2) NOT NULL, "Source" text NOT NULL,
                "Actor" text NULL, "ActorName" text NULL, "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX ix_product_price_history_product ON product_price_history ("ProductId", "CreatedAtUtc");
            CREATE FUNCTION record_product_price() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW."Price" IS DISTINCT FROM OLD."Price" THEN
                    INSERT INTO product_price_history ("ProductId", "ProductName", "OldPrice", "NewPrice", "Source", "Actor", "ActorName")
                    VALUES (NEW."Id", NEW."Name", OLD."Price", NEW."Price", COALESCE(NULLIF(current_setting('dlm.price_source', true), ''), 'Manual'), NULLIF(current_setting('dlm.price_actor', true), ''), NULLIF(current_setting('dlm.price_actor_name', true), ''));
                END IF;
                RETURN NEW;
            END; $$;
            CREATE TRIGGER product_price_changed AFTER UPDATE OF "Price" ON products FOR EACH ROW EXECUTE FUNCTION record_product_price();
            """);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("DROP TRIGGER product_price_changed ON products; DROP FUNCTION record_product_price(); DROP TABLE product_price_history;");
        m.DropColumn("PricingMode", "products"); m.DropColumn("PricingAdjustment", "products"); m.DropColumn("MinimumPrice", "products");
    }
}
