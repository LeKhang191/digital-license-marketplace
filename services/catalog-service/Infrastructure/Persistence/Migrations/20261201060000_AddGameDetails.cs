using System;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddGameDetails : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("GameDetailsJson", "products", type: "text", nullable: true);
        m.AddColumn<Guid>("BaseGameId", "products", type: "uuid", nullable: true);
        m.CreateIndex("IX_products_BaseGameId", "products", "BaseGameId");
        m.AddForeignKey("FK_products_products_BaseGameId", "products", "BaseGameId", "products", principalColumn: "Id", onDelete: ReferentialAction.Restrict);
        m.Sql("""
            CREATE TABLE product_catalog_history (
                "Id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "ProductId" uuid NOT NULL,
                "Action" text NOT NULL, "Actor" text NULL, "ActorName" text NULL,
                "Before" jsonb NULL, "After" jsonb NULL, "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX ix_product_catalog_history_product ON product_catalog_history ("ProductId", "CreatedAtUtc");
            CREATE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
                SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
                    'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
                    'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
                    'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive")
            $$;
            CREATE FUNCTION record_catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
            DECLARE old_data jsonb; new_data jsonb; product_id uuid;
            BEGIN
                IF TG_OP <> 'INSERT' THEN old_data := catalog_snapshot(OLD); product_id := OLD."Id"; END IF;
                IF TG_OP <> 'DELETE' THEN new_data := catalog_snapshot(NEW); product_id := NEW."Id"; END IF;
                IF old_data IS DISTINCT FROM new_data THEN
                    INSERT INTO product_catalog_history ("ProductId", "Action", "Actor", "ActorName", "Before", "After")
                    VALUES (product_id, TG_OP, NULLIF(current_setting('dlm.catalog_actor', true), ''), NULLIF(current_setting('dlm.catalog_actor_name', true), ''), old_data, new_data);
                END IF;
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END; $$;
            CREATE TRIGGER product_catalog_changed AFTER INSERT OR UPDATE OR DELETE ON products FOR EACH ROW EXECUTE FUNCTION record_catalog_change();
            """);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("DROP TRIGGER product_catalog_changed ON products; DROP FUNCTION record_catalog_change(); DROP FUNCTION catalog_snapshot(products); DROP TABLE product_catalog_history;");
        m.DropForeignKey("FK_products_products_BaseGameId", "products");
        m.DropIndex("IX_products_BaseGameId", "products");
        m.DropColumn("BaseGameId", "products");
        m.DropColumn("GameDetailsJson", "products");
    }
}
