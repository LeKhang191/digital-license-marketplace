using Marketplace.Shared.Licensing;
using System.ComponentModel.DataAnnotations;
using Catalog.Api.Domain.Entities;

namespace Catalog.Api.Application.DTOs;

public sealed class ProductUpsertRequest : IValidatableObject
{
    [Required, StringLength(160, MinimumLength = 2)]
    public string Name { get; set; } = "";

    [Required]
    [StringLength(180)]
    [RegularExpression("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    public string Slug { get; set; } = "";

    [StringLength(2000)]
    public string Description { get; set; } = "";

    [Required, StringLength(80, MinimumLength = 2)]
    public string Category { get; set; } = "";

    [StringLength(40)]
    public string? Platform { get; set; }

    [StringLength(40)]
    public string? Region { get; set; }

    [StringLength(80)]
    public string? Edition { get; set; }

    [StringLength(120)]
    [RegularExpression("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    public string? FamilyCode { get; set; }

    [Range(typeof(decimal), "0", "9999999999.99")]
    public decimal Price { get; set; }

    [StringLength(1000)]
    public string? StoreUrl { get; set; }

    public LicensePolicy? LicensePolicy { get; set; }
    public GameDetails? GameDetails { get; set; }
    public RegionPolicy? RegionPolicy { get; set; }
    public PreorderPlan? PreorderPlan { get; set; }
    public bool ClearPreorderPlan { get; set; }
    public DateTimeOffset? PublishAtUtc { get; set; }
    public bool ClearPublishSchedule { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (ClearPreorderPlan && PreorderPlan is not null || PreorderPlan is not null && !PreorderPlan.IsValid())
            yield return new ValidationResult("Invalid pre-order plan.", [nameof(PreorderPlan)]);
        if (RegionPolicy is not null && !RegionPolicy.IsValid())
            yield return new ValidationResult("Invalid activation country policy.", [nameof(RegionPolicy)]);
        if (ClearPublishSchedule && PublishAtUtc.HasValue)
            yield return new ValidationResult("Cannot set and clear publication together.", [nameof(PublishAtUtc)]);
        if (GameDetails is not null && !GameDetails.IsValid(Platform))
            yield return new ValidationResult("Invalid game details.", [nameof(GameDetails)]);
        if (LicensePolicy is not null && !LicensePolicy.IsValid())
            yield return new ValidationResult("Invalid license policy.", [nameof(LicensePolicy)]);
        if (!string.IsNullOrWhiteSpace(StoreUrl) && !OfficialStoreLinks.IsAllowed(StoreUrl, Platform))
            yield return new ValidationResult("Invalid official game URL for this platform.", [nameof(StoreUrl)]);
    }

    [Range(0, 3650)]
    public int? WarrantyDays { get; set; }

    public bool IsActive { get; set; } = true;
    public bool PreservePrice { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public SteamMetadata? ImportedMetadata { get; set; }
}

public sealed record ProductResponse(
    Guid Id,
    string Name,
    string Slug,
    string Description,
    string Category,
    decimal Price,
    bool IsActive,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc,
    SteamMetadata? Steam,
    string? Platform,
    string? Region,
    string? Edition,
    string? FamilyCode,
    Guid ProductFamilyId,
    int? WarrantyDays,
    string? StoreUrl, LicensePolicy? LicensePolicy = null, GameDetails? GameDetails = null, RegionPolicy? RegionPolicy = null, DateTime? PublishAtUtc = null, PreorderPlan? PreorderPlan = null, Catalog.Api.Application.Services.EffectivePromotion? Promotion = null
)
{
    public static ProductResponse From(Product p) => new(
        p.Id, p.Name, p.Slug, p.Description,
        p.Category, p.Price, p.IsActive,
        p.CreatedAtUtc, p.UpdatedAtUtc,
        p.SteamMetadataJson is null ? null : System.Text.Json.JsonSerializer.Deserialize<SteamMetadata>(p.SteamMetadataJson),
        p.Platform, p.Region, p.Edition, p.FamilyCode, p.ProductFamilyId, p.WarrantyDays, OfficialStoreLinks.Resolve(p), Marketplace.Shared.Licensing.LicensePolicy.Read(p.LicensePolicyJson), Catalog.Api.Application.DTOs.GameDetails.Read(p.GameDetailsJson, p.Platform), Marketplace.Shared.Licensing.RegionPolicy.Read(p.RegionPolicyJson), p.PublishAtUtc, Catalog.Api.Application.DTOs.PreorderPlan.Read(p.PreorderPlanJson)
    );
}

public sealed record PagedProducts(
    IReadOnlyList<ProductResponse> Items,
    int Page,
    int PageSize,
    int Total
);