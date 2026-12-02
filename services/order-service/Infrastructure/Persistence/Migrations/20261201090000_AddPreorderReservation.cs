using System;
using Microsoft.EntityFrameworkCore.Migrations;
namespace OrderService.Infrastructure.Persistence.Migrations;
public partial class AddPreorderReservation : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.AddColumn<DateTime>("PreorderDeliveryAtUtc", "orders", type: "timestamp with time zone", nullable: true);
        m.AddColumn<DateTime>("ReservationExpiresAtUtc", "orders", type: "timestamp with time zone", nullable: true);
    }
    protected override void Down(MigrationBuilder m)
    {
        m.DropColumn("ReservationExpiresAtUtc", "orders");
        m.DropColumn("PreorderDeliveryAtUtc", "orders");
    }
}
