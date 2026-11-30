using Catalog.Api.Domain.Entities;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
namespace Catalog.Api.Application.Services;
public static class PricingRules
{
    public const decimal Maximum = 9999999999.99m;
    public static decimal? Calculate(Product p)
    {
        if (p.PricingMode == "Manual") return p.Price;
        if (p.ReferencePriceUsd is null || p.ReferenceExchangeRate is null || p.CheapSharkGameId is null) return null;
        var reference = p.ReferencePriceUsd.Value * p.ReferenceExchangeRate.Value;
        var value = p.PricingMode == "Percentage" ? reference * (1 + p.PricingAdjustment / 100) : reference + p.PricingAdjustment;
        value = Math.Max(p.MinimumPrice, decimal.Round(value, 0, MidpointRounding.AwayFromZero));
        return value > 0 && value <= Maximum ? value : null;
    }
    public static void Reset(Product p) { p.PricingMode = "Manual"; p.PricingAdjustment = 0; p.MinimumPrice = 0; }
    public static Task Audit(CatalogDbContext db, string source, string? actor, string? actorName, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT set_config('dlm.price_source', {source}, true), set_config('dlm.price_actor', {actor ?? ""}, true), set_config('dlm.price_actor_name', {actorName ?? ""}, true)", ct);
}
