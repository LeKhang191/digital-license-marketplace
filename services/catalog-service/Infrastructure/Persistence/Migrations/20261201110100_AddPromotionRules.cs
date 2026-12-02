using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
[DbContext(typeof(CatalogDbContext))]
[Migration("20261201110100_AddPromotionRules")]
public sealed class AddPromotionRules : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        ALTER TABLE promotion_drafts ADD COLUMN "RulesJson" text NOT NULL DEFAULT '[]';
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("ALTER TABLE promotion_drafts DROP COLUMN \"RulesJson\";");
}
