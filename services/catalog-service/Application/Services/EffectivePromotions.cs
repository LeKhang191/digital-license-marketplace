using System.Text.Json;
using Catalog.Api.Controllers;
using Catalog.Api.Domain.Entities;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api.Application.Services;

public sealed record EffectivePromotion(Guid? CampaignId, int? CampaignRevision, decimal BasePrice,
    decimal FinalPrice, string? MatchedScope, bool Excluded, bool FloorApplied, DateTime EvaluatedAtUtc, int? QuantityLimit = null, int? CustomerLimit = null, bool IsVoucher = false);

public static class EffectivePromotions
{
    public sealed record Campaign(Guid Id, int Revision, decimal Discount, PromotionRule[] Rules, int? QuantityLimit, int? CustomerLimit, string? VoucherCode, decimal? VoucherAmount);

    public static string? NormalizeCode(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return null;
        var normalized = code.Trim().ToUpperInvariant();
        return normalized.Length is >= 4 and <= 32 && normalized.All(c => char.IsAsciiLetterOrDigit(c) || c == '-') ? normalized : null;
    }

    public static async Task<Campaign[]> LoadAsync(CatalogDbContext db, DateTime now, CancellationToken ct)
    {
        var rows = await db.Database.SqlQuery<PromotionsController.Draft>($"""
            SELECT * FROM promotion_drafts WHERE "State"='SCHEDULED'
            AND "StartsAtUtc"<={now} AND "EndsAtUtc">{now}
            """).ToListAsync(ct);
        return rows.Select(c => new Campaign(c.Id, c.Revision, c.DiscountPercent,
            JsonSerializer.Deserialize<PromotionRule[]>(c.RulesJson) ?? [], c.QuantityLimit, c.CustomerLimit, c.VoucherCode, c.VoucherAmount)).ToArray();
    }

    public static EffectivePromotion? Quote(Product product, IReadOnlyList<Campaign> campaigns, DateTime now, string? voucherCode = null)
    {
        var publicCandidates = campaigns.Where(c => c.VoucherCode is null).Select(c => (Campaign: c,
            Quote: PromotionRules.Preview(product, c.Discount, c.Rules))).ToArray();
        var candidates = voucherCode is null ? publicCandidates : campaigns.Where(c => c.VoucherCode == voucherCode)
            .Select(c => (Campaign: c, Quote: PromotionRules.Preview(product, c.Discount, c.Rules, c.VoucherAmount))).ToArray();
        if (publicCandidates.Any(c => c.Quote.Excluded) || candidates.Any(c => c.Quote.Excluded))
            return new(null, null, product.Price, product.Price, null, true, false, now);
        var winner = candidates.Where(c => c.Quote.MatchedScope != null)
            .OrderByDescending(c => PromotionRules.Priority(c.Quote.MatchedScope))
            .ThenBy(c => c.Quote.FinalPrice).ThenBy(c => c.Campaign.Id).FirstOrDefault();
        if (winner.Campaign is null) return null;
        return new(winner.Campaign.Id, winner.Campaign.Revision, product.Price, winner.Quote.FinalPrice,
            winner.Quote.MatchedScope, false, winner.Quote.FloorApplied, now,
            winner.Campaign.QuantityLimit, winner.Campaign.CustomerLimit, winner.Campaign.VoucherCode is not null);
    }
}
