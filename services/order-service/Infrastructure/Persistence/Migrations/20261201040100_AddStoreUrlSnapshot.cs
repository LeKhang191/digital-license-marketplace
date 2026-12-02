using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddStoreUrlSnapshot : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("StoreUrl", "order_items", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("StoreUrl", "order_items");
    }
}
