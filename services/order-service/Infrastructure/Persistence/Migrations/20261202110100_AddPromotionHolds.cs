using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
[DbContext(typeof(OrderDbContext))]
[Migration("20261202110100_AddPromotionHolds")]
public sealed class AddPromotionHolds : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE promotion_holds (
            "CampaignId" uuid NOT NULL,
            "OrderId" uuid NOT NULL REFERENCES orders("Id") ON DELETE RESTRICT,
            "CustomerId" varchar(64) NOT NULL,
            "Quantity" integer NOT NULL CHECK ("Quantity" BETWEEN 1 AND 20),
            PRIMARY KEY ("CampaignId", "OrderId")
        );
        CREATE INDEX promotion_holds_customer_idx ON promotion_holds ("CampaignId", "CustomerId");
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("""
        DO $$ BEGIN IF EXISTS (SELECT 1 FROM promotion_holds) THEN RAISE EXCEPTION 'Promotion usage history exists'; END IF; END $$;
        DROP TABLE promotion_holds;
        """);
}
