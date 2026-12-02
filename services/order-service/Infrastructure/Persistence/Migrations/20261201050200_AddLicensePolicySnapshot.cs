using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddLicensePolicySnapshot : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("LicensePolicyJson", "order_items", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("LicensePolicyJson", "order_items");
    }
}
