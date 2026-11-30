using Microsoft.EntityFrameworkCore.Migrations;

namespace Catalog.Api.Infrastructure.Persistence.Migrations;

public partial class AddProductFamilies : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(name: "product_families", columns: table => new
        {
            Id = table.Column<Guid>(type: "uuid", nullable: false),
            Code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true)
        }, constraints: table => table.PrimaryKey("PK_product_families", x => x.Id));
        migrationBuilder.CreateIndex(name: "IX_product_families_Code", table: "product_families", column: "Code", unique: true);
        migrationBuilder.AddColumn<Guid>(name: "ProductFamilyId", table: "products", type: "uuid", nullable: true);
        migrationBuilder.Sql("""
            INSERT INTO product_families ("Id", "Code")
            SELECT DISTINCT ON ("FamilyCode") "Id", "FamilyCode"
            FROM products WHERE "FamilyCode" IS NOT NULL ORDER BY "FamilyCode", "Id";
            INSERT INTO product_families ("Id", "Code")
            SELECT "Id", NULL FROM products WHERE "FamilyCode" IS NULL;
            UPDATE products p SET "ProductFamilyId" = f."Id"
            FROM product_families f WHERE p."FamilyCode" = f."Code"
                OR (p."FamilyCode" IS NULL AND p."Id" = f."Id");
            """);
        migrationBuilder.AlterColumn<Guid>(name: "ProductFamilyId", table: "products", type: "uuid", nullable: false,
            oldClrType: typeof(Guid), oldType: "uuid", oldNullable: true);
        migrationBuilder.CreateIndex(name: "IX_products_ProductFamilyId", table: "products", column: "ProductFamilyId");
        migrationBuilder.AddForeignKey(name: "FK_products_product_families_ProductFamilyId", table: "products",
            column: "ProductFamilyId", principalTable: "product_families", principalColumn: "Id", onDelete: ReferentialAction.Restrict);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(name: "FK_products_product_families_ProductFamilyId", table: "products");
        migrationBuilder.DropIndex(name: "IX_products_ProductFamilyId", table: "products");
        migrationBuilder.DropColumn(name: "ProductFamilyId", table: "products");
        migrationBuilder.DropTable(name: "product_families");
    }
}
