using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
[DbContext(typeof(CatalogDbContext))]
[Migration("20261202120000_AddWishlist")]
public sealed class AddWishlist : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE wishlist_items (
            "Id" uuid PRIMARY KEY, "CustomerId" varchar(64) NOT NULL,
            "ProductId" uuid NOT NULL REFERENCES products("Id") ON DELETE CASCADE,
            "LastPrice" numeric(12,2), "CreatedAtUtc" timestamptz NOT NULL,
            UNIQUE ("CustomerId", "ProductId")
        );
        CREATE INDEX wishlist_product_idx ON wishlist_items ("ProductId");
        CREATE TABLE wishlist_alerts (
            "Id" uuid PRIMARY KEY, "WishlistId" uuid NOT NULL REFERENCES wishlist_items("Id") ON DELETE CASCADE,
            "OldPrice" numeric(12,2) NOT NULL, "NewPrice" numeric(12,2) NOT NULL,
            "CreatedAtUtc" timestamptz NOT NULL, "ReadAtUtc" timestamptz,
            CHECK ("NewPrice" < "OldPrice")
        );
        CREATE INDEX wishlist_alert_idx ON wishlist_alerts ("WishlistId", "CreatedAtUtc" DESC);
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("""
        DO $$ BEGIN IF EXISTS (SELECT 1 FROM wishlist_items) THEN RAISE EXCEPTION 'Wishlist data exists'; END IF; END $$;
        DROP TABLE wishlist_alerts; DROP TABLE wishlist_items;
        """);
}
