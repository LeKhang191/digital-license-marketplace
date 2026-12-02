using System;
using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddRegionSnapshot : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<string>("ActivationCountry", "order_items", type: "text", nullable: true);
        m.AddColumn<string>("RegionPolicyJson", "order_items", type: "text", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("RegionPolicyJson", "order_items");
        m.DropColumn("ActivationCountry", "order_items");
    }
}
