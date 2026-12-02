using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddTaxSnapshot : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<decimal>("TaxRatePercent", "orders", type: "numeric(5,2)", precision: 5, scale: 2, nullable: true);
        m.AddColumn<decimal>("TaxAmount", "orders", type: "numeric(12,2)", precision: 12, scale: 2, nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("""
            DO $$ BEGIN IF EXISTS (SELECT 1 FROM orders WHERE "TaxRatePercent" IS NOT NULL)
            THEN RAISE EXCEPTION 'Tax snapshot history exists'; END IF; END $$;
            """);
        m.DropColumn("TaxRatePercent", "orders");
        m.DropColumn("TaxAmount", "orders");
    }
}
