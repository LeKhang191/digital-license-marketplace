using Catalog.Api.Application.DTOs;
using Catalog.Api.Domain.Entities;

namespace Catalog.Api.Application.Services;

// Preview only. Checkout must use a server-side quote and persist its snapshot before activation.
public sealed record PromotionRule(string Scope, string? Target, decimal? DiscountPercent, bool Excluded = false);
public sealed record PromotionPreview(Guid ProductId, string Name, decimal BasePrice, decimal FinalPrice,
    decimal DiscountAmount, decimal ActualDiscountPercent, string? MatchedScope, bool Excluded, bool FloorApplied);

public static class PromotionRules
{
    private static readonly string[] Scopes = ["Global", "System", "Launcher", "Category", "Family", "Game", "Variant"];
    private static readonly string[] Systems = ["PC", "PS4", "PS5", "Xbox One", "Xbox Series", "Switch", "Switch 2"];
    public static bool Valid(IReadOnlyList<PromotionRule>? rules)
    {
        if (rules is null || rules.Count > 100) return false;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var rule in rules)
        {
            if (rule is null || !Scopes.Contains(rule.Scope) || rule.Target?.Length > 160) return false;
            if (rule.Scope == "Global" ? !string.IsNullOrEmpty(rule.Target) : string.IsNullOrWhiteSpace(rule.Target) || rule.Target != rule.Target.Trim()) return false;
            if (rule.Scope == "System" && !Systems.Contains(rule.Target)) return false;
            if ((rule.Scope is "Family" or "Game" or "Variant") && (!Guid.TryParseExact(rule.Target, "D", out var id) || id == Guid.Empty)) return false;
            if (rule.Excluded) { if (rule.DiscountPercent is not null) return false; }
            else if (rule.DiscountPercent is not decimal d || d <= 0 || d > 100 || decimal.Round(d, 2) != d) return false;
            if (!seen.Add(rule.Scope + ":" + rule.Target)) return false;
        }
        return true;
    }

    private static bool Matches(Product product, PromotionRule rule) => rule.Scope switch
    {
        "Global" => true,
        "System" => Equal(GameDetails.Read(product.GameDetailsJson, product.Platform)?.System, rule.Target),
        "Launcher" => Equal(product.Platform, rule.Target),
        "Category" => Equal(product.Category, rule.Target),
        "Family" => Equal(product.ProductFamilyId.ToString("D"), rule.Target),
        // Explicit game target includes that product and its linked DLC/expansions; other editions use Family.
        "Game" => Equal(product.Id.ToString("D"), rule.Target) || Equal(product.BaseGameId?.ToString("D"), rule.Target),
        "Variant" => Equal(product.Id.ToString("D"), rule.Target),
        _ => false
    };
    public static int Priority(string? scope) => Array.IndexOf(Scopes, scope);

    private static bool Equal(string? a, string? b) => a is not null && string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    public static PromotionPreview Preview(Product product, decimal defaultDiscount, IReadOnlyList<PromotionRule> rules, decimal? fixedAmount = null)
    {
        var matched = rules.Where(r => Matches(product, r)).ToArray();
        var excluded = matched.Any(r => r.Excluded);
        var selected = matched.Where(r => !r.Excluded).OrderByDescending(r => Array.IndexOf(Scopes, r.Scope)).FirstOrDefault();
        // Empty rules mean global draft; nonempty rules apply only to explicit targets.
        var discount = excluded ? 0 : selected?.DiscountPercent ?? (rules.Count == 0 ? defaultDiscount : 0);
        var candidate = fixedAmount is { } amountOff && discount > 0
            ? Math.Max(0m, product.Price - amountOff)
            : decimal.Round(product.Price * (1 - discount / 100), 2, MidpointRounding.AwayFromZero);
        // Never increase the current price or turn a paid product into a free one.
        var floor = Math.Min(product.Price, Math.Max(1m, product.MinimumPrice));
        var final = Math.Min(product.Price, Math.Max(candidate, floor));
        var amount = product.Price - final;
        return new(product.Id, product.Name, product.Price, final, amount,
            product.Price > 0 ? decimal.Round(amount * 100 / product.Price, 2) : 0,
            excluded ? null : selected?.Scope ?? (rules.Count == 0 ? "Global" : null), excluded, final > candidate);
    }
}
