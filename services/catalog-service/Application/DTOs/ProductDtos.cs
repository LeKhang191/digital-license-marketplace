using System.ComponentModel.DataAnnotations;
using Catalog.Api.Domain.Entities;

namespace Catalog.Api.Application.DTOs;

public sealed class ProductUpsertRequest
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
    int? WarrantyDays
)
{
    public static ProductResponse From(Product p) => new(
        p.Id, p.Name, p.Slug, p.Description,
        p.Category, p.Price, p.IsActive,
        p.CreatedAtUtc, p.UpdatedAtUtc,
        p.SteamMetadataJson is null ? null : System.Text.Json.JsonSerializer.Deserialize<SteamMetadata>(p.SteamMetadataJson),
        p.Platform, p.Region, p.Edition, p.FamilyCode, p.ProductFamilyId, p.WarrantyDays
    );
}

public sealed record PagedProducts(
    IReadOnlyList<ProductResponse> Items,
    int Page,
    int PageSize,
    int Total
);