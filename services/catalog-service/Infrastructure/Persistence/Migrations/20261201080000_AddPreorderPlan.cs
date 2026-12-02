using Microsoft.EntityFrameworkCore.Migrations;
namespace Catalog.Api.Infrastructure.Persistence.Migrations;
public partial class AddPreorderPlan : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("PreorderPlanJson", "products", type: "text", nullable: true);
        m.Sql("""
        CREATE OR REPLACE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
                SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
                    'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
                    'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
                    'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive", 'RegionPolicy', p."RegionPolicyJson"::jsonb, 'PublishAtUtc', p."PublishAtUtc", 'PreorderPlan', p."PreorderPlanJson"::jsonb)
            $$;
        """);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("""
        CREATE OR REPLACE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
                SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
                    'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
                    'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
                    'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive", 'RegionPolicy', p."RegionPolicyJson"::jsonb, 'PublishAtUtc', p."PublishAtUtc")
            $$;
        """);
        m.DropColumn("PreorderPlanJson", "products");
    }
}
