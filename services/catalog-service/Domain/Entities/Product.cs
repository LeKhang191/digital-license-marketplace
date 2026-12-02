namespace Catalog.Api.Domain.Entities;

public sealed class Product
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public string Description { get; set; } = "";
    public string Category { get; set; } = "";

    public string? SteamMetadataJson { get; set; }

    public string? Platform { get; set; }
    public string? Region { get; set; }
    public string? Edition { get; set; }
    public string? FamilyCode { get; set; }
    public Guid ProductFamilyId { get; set; }

    public string? CheapSharkGameId { get; set; }
    public string? CheapSharkTitle { get; set; }
    public decimal? ReferencePriceUsd { get; set; }
    public decimal? ReferenceExchangeRate { get; set; }
    public DateTime? ReferenceSyncedAtUtc { get; set; }

    public string PricingMode { get; set; } = "Manual";
    public decimal PricingAdjustment { get; set; }
    public decimal MinimumPrice { get; set; }

    public Guid? BaseGameId { get; set; }
    public string? RegionPolicyJson { get; set; }
    public string? PreorderPlanJson { get; set; }
    public DateTime? PublishAtUtc { get; set; }
    public string? GameDetailsJson { get; set; }
    public string? StoreUrl { get; set; }
    public string? LicensePolicyJson { get; set; }
    public int? WarrantyDays { get; set; }
    public decimal Price { get; set; }
    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}