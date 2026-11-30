using Microsoft.EntityFrameworkCore.Migrations;

namespace Catalog.Api.Infrastructure.Persistence.Migrations;

public partial class AddCheapSharkReference : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "CheapSharkGameId", table: "products", type: "character varying(20)", maxLength: 20, nullable: true);
        migrationBuilder.AddColumn<string>(name: "CheapSharkTitle", table: "products", type: "character varying(200)", maxLength: 200, nullable: true);
        migrationBuilder.AddColumn<decimal>(name: "ReferencePriceUsd", table: "products", type: "numeric(12,2)", precision: 12, scale: 2, nullable: true);
        migrationBuilder.AddColumn<decimal>(name: "ReferenceExchangeRate", table: "products", type: "numeric(12,2)", precision: 12, scale: 2, nullable: true);
        migrationBuilder.AddColumn<DateTime>(name: "ReferenceSyncedAtUtc", table: "products", type: "timestamp with time zone", nullable: true);
    }
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "CheapSharkGameId", table: "products");
        migrationBuilder.DropColumn(name: "CheapSharkTitle", table: "products");
        migrationBuilder.DropColumn(name: "ReferencePriceUsd", table: "products");
        migrationBuilder.DropColumn(name: "ReferenceExchangeRate", table: "products");
        migrationBuilder.DropColumn(name: "ReferenceSyncedAtUtc", table: "products");
    }
}
