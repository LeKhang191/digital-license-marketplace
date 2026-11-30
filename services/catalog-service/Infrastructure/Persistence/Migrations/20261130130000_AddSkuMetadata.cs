using Microsoft.EntityFrameworkCore.Migrations;

namespace Catalog.Api.Infrastructure.Persistence.Migrations;

public partial class AddSkuMetadata : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "Platform", table: "products", type: "character varying(40)", maxLength: 40, nullable: true);
        migrationBuilder.AddColumn<string>(name: "Region", table: "products", type: "character varying(40)", maxLength: 40, nullable: true);
        migrationBuilder.AddColumn<string>(name: "Edition", table: "products", type: "character varying(80)", maxLength: 80, nullable: true);
        migrationBuilder.AddColumn<string>(name: "FamilyCode", table: "products", type: "character varying(120)", maxLength: 120, nullable: true);
        migrationBuilder.CreateIndex(name: "IX_products_FamilyCode", table: "products", column: "FamilyCode");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_products_FamilyCode", table: "products");
        migrationBuilder.DropColumn(name: "Platform", table: "products");
        migrationBuilder.DropColumn(name: "Region", table: "products");
        migrationBuilder.DropColumn(name: "Edition", table: "products");
        migrationBuilder.DropColumn(name: "FamilyCode", table: "products");
    }
}
