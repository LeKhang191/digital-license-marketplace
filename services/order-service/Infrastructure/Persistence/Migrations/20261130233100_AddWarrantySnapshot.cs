using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddWarrantySnapshot : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<int> ("WarrantyDays", "order_items", type: "integer", nullable: true);
        m.AddColumn<string> ("ActivationPlatform", "order_items", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("WarrantyDays", "order_items");
        m.DropColumn("ActivationPlatform", "order_items");
    }
}
