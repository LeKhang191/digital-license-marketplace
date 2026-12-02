using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddGameStoreUrl : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("StoreUrl", "products", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("StoreUrl", "products");
    }
}
