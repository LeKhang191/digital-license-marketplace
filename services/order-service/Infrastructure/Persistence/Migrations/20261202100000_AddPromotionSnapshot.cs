using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddPromotionSnapshot : Migration
{
    protected override void Up(MigrationBuilder m) =>
        m.AddColumn<string>("PromotionSnapshotJson", "order_items", type: "text", nullable: true);
    protected override void Down(MigrationBuilder m)
    {
        m.Sql("""
            DO $$ BEGIN IF EXISTS (SELECT 1 FROM order_items WHERE "PromotionSnapshotJson" IS NOT NULL)
            THEN RAISE EXCEPTION 'Promotion financial history exists; downgrade requires explicit recovery'; END IF; END $$;
            """);
        m.DropColumn("PromotionSnapshotJson", "order_items");
    }
}
