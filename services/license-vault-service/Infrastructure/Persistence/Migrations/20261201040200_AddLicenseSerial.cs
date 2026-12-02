using Microsoft.EntityFrameworkCore.Migrations;
namespace LicenseVault.Api.Infrastructure.Persistence.Migrations;
public partial class AddLicenseSerial : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("SerialNumber", "license_keys", type: "text", nullable: false,
            defaultValueSql: "'DLM-' || upper(replace(gen_random_uuid()::text, '-', ''))");
        m.CreateIndex("IX_license_keys_SerialNumber", "license_keys", "SerialNumber", unique: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropIndex("IX_license_keys_SerialNumber", "license_keys");
        m.DropColumn("SerialNumber", "license_keys");
    }
}
