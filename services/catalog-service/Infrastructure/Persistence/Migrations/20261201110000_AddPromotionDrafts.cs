using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
[DbContext(typeof(CatalogDbContext))]
[Migration("20261201110000_AddPromotionDrafts")]
public sealed class AddPromotionDrafts : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE promotion_drafts (
            "Id" uuid PRIMARY KEY,
            "Name" varchar(160) NOT NULL,
            "StartsAtUtc" timestamptz NOT NULL,
            "EndsAtUtc" timestamptz NOT NULL,
            "DiscountPercent" numeric(5,2) NOT NULL CHECK ("DiscountPercent" > 0 AND "DiscountPercent" <= 100),
            "Revision" integer NOT NULL DEFAULT 1 CHECK ("Revision" > 0),
            "UpdatedAtUtc" timestamptz NOT NULL,
            CHECK ("EndsAtUtc" > "StartsAtUtc")
        );
        CREATE TABLE promotion_draft_history (
            "Id" uuid PRIMARY KEY,
            "CampaignId" uuid NOT NULL REFERENCES promotion_drafts("Id"),
            "Revision" integer NOT NULL,
            "Actor" text NOT NULL,
            "Snapshot" jsonb NOT NULL,
            "CreatedAtUtc" timestamptz NOT NULL,
            UNIQUE ("CampaignId", "Revision")
        );
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("DROP TABLE promotion_draft_history; DROP TABLE promotion_drafts;");
}
