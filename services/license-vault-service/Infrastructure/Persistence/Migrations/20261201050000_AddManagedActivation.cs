using Microsoft.EntityFrameworkCore.Migrations;

namespace LicenseVault.Api.Infrastructure.Persistence.Migrations;

public partial class AddManagedActivation : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.CreateTable(name: "managed_activations", columns: t => new
        {
            LicenseId = t.Column<Guid>(type: "uuid", nullable: false),
            OrderId = t.Column<Guid>(type: "uuid", nullable: false),
            CustomerId = t.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
            ConfiguredBy = t.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
            ActivationLimit = t.Column<int>(type: "integer", nullable: false),
            ActivationCount = t.Column<int>(type: "integer", nullable: false),
            DeviceLimit = t.Column<int>(type: "integer", nullable: false),
            AllowTransfer = t.Column<bool>(type: "boolean", nullable: false),
            CreatedAtUtc = t.Column<DateTime>(type: "timestamp with time zone", nullable: false),
            ExpiresAtUtc = t.Column<DateTime>(type: "timestamp with time zone", nullable: true),
            EventsJson = t.Column<string>(type: "jsonb", nullable: false)
        }, constraints: t =>
        {
            t.PrimaryKey("PK_managed_activations", x => x.LicenseId);
            t.ForeignKey("FK_managed_activations_license_keys_LicenseId", x => x.LicenseId, "license_keys", "Id", onDelete: ReferentialAction.Restrict);
            t.CheckConstraint("CK_managed_activation_limits", "\"ActivationLimit\" BETWEEN 1 AND 100 AND \"DeviceLimit\" BETWEEN 1 AND 10 AND \"DeviceLimit\" <= \"ActivationLimit\" AND \"ActivationCount\" BETWEEN 0 AND \"ActivationLimit\"");
        });
    }
    protected override void Down(MigrationBuilder m) => m.DropTable("managed_activations");
}
