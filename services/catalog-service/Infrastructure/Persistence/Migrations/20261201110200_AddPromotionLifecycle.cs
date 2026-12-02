using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
[DbContext(typeof(CatalogDbContext))]
[Migration("20261201110200_AddPromotionLifecycle")]
public sealed class AddPromotionLifecycle : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        ALTER TABLE promotion_drafts ADD COLUMN "State" text NOT NULL DEFAULT 'DRAFT'
            CHECK ("State" IN ('DRAFT', 'SCHEDULED', 'STOPPED'));
        CREATE INDEX promotion_schedule_idx ON promotion_drafts ("StartsAtUtc", "EndsAtUtc") WHERE "State" = 'SCHEDULED';
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("""
        DROP INDEX promotion_schedule_idx;
        ALTER TABLE promotion_drafts DROP COLUMN "State";
        """);
}
