using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddLicensePolicy : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("LicensePolicyJson", "products", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("LicensePolicyJson", "products");
    }
}
