using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
[DbContext(typeof(CatalogDbContext))]
[Migration("20261202110000_AddPromotionLimits")]
public sealed class AddPromotionLimits : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        ALTER TABLE promotion_drafts ADD COLUMN "QuantityLimit" integer CHECK ("QuantityLimit" BETWEEN 1 AND 1000000),
            ADD COLUMN "CustomerLimit" integer CHECK ("CustomerLimit" BETWEEN 1 AND 1000000),
            ADD COLUMN "VoucherCode" text, ADD COLUMN "VoucherAmount" numeric(12,2) CHECK ("VoucherAmount" > 0),
            ADD COLUMN "StockTarget" integer CHECK ("StockTarget" BETWEEN 1 AND 1000000);
        CREATE UNIQUE INDEX promotion_voucher_code_unique ON promotion_drafts ("VoucherCode") WHERE "VoucherCode" IS NOT NULL;
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("""
        DO $$ BEGIN IF EXISTS (SELECT 1 FROM promotion_drafts WHERE "QuantityLimit" IS NOT NULL OR "VoucherCode" IS NOT NULL OR "StockTarget" IS NOT NULL)
        THEN RAISE EXCEPTION 'Promotion policy history exists'; END IF; END $$;
        DROP INDEX promotion_voucher_code_unique;
        ALTER TABLE promotion_drafts DROP COLUMN "QuantityLimit", DROP COLUMN "CustomerLimit", DROP COLUMN "VoucherCode", DROP COLUMN "VoucherAmount", DROP COLUMN "StockTarget";
        """);
}
