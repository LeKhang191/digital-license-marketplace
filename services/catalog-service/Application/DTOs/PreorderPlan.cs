using System.Text.Json;

namespace Catalog.Api.Application.DTOs;

// Planning plus opt-in test reservations; does not authorize payment.
public sealed record PreorderPlan(DateTimeOffset OpensAtUtc, DateTimeOffset DeliveryAtUtc, int QuantityLimit, decimal Price, bool ReservationEnabled = false)
{
    public bool IsValid() => OpensAtUtc != default && DeliveryAtUtc > OpensAtUtc
        && QuantityLimit is >= 1 and <= 100000 && Price is > 0 and <= 9999999999.99m
        && decimal.Round(Price, 2) == Price;

    public static PreorderPlan? Read(string? json) => json is null ? null : JsonSerializer.Deserialize<PreorderPlan>(json);

    public string Write() => JsonSerializer.Serialize(this with
    {
        OpensAtUtc = OpensAtUtc.ToUniversalTime(), DeliveryAtUtc = DeliveryAtUtc.ToUniversalTime()
    });
}
