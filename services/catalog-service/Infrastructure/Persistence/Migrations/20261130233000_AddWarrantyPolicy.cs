using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddWarrantyPolicy : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<int> ("WarrantyDays", "products", type: "integer", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("WarrantyDays", "products");
    }
}
