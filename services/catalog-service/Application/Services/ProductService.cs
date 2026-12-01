
using Catalog.Api.Application.DTOs;
using Catalog.Api.Application.Interfaces;
using Catalog.Api.Domain.Entities;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Catalog.Api.Application.Services;

public sealed class ProductService(
    CatalogDbContext db, IHttpContextAccessor context
) : IProductService
{
    public async Task<PagedProducts> ListAsync(
        int page,
        int pageSize,
        string? search,
        string? category,
        CancellationToken ct,
        bool includeInactive = false)
    {
        var query = db.Products
            .AsNoTracking()
            .Where(p => includeInactive || p.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();

            query = query.Where(p =>
                EF.Functions.ILike(p.Name, $"%{term}%"));
        }

        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim();
            query = query.Where(p => p.Category == cat);
        }

        var total = await query.CountAsync(ct);

        var entities = await query
            .OrderBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var items = entities
            .Select(ProductResponse.From)
            .ToList();

        return new PagedProducts(items, page, pageSize, total);
    }

    public async Task<IReadOnlyList<ProductResponse>?> VariantsAsync(Guid id, CancellationToken ct)
    {
        var selected = await db.Products.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == id && p.IsActive, ct);
        if (selected is null) return null;
        var variants = await db.Products.AsNoTracking()
            .Where(p => p.IsActive && p.ProductFamilyId == selected.ProductFamilyId)
            .OrderBy(p => p.Platform).ThenBy(p => p.Region).ThenBy(p => p.Edition)
            .ThenBy(p => p.Name).ThenBy(p => p.Id).ToListAsync(ct);
        return variants.Select(ProductResponse.From).ToList();
    }

    public async Task<ProductResponse?> GetAsync(
        Guid id,
        CancellationToken ct)
    {
        var product = await db.Products
            .AsNoTracking()
            .FirstOrDefaultAsync(
                p => p.Id == id && p.IsActive, ct);

        return product is null
            ? null
            : ProductResponse.From(product);
    }

    public async Task<(ProductResponse?, bool)> CreateAsync(
        ProductUpsertRequest request,
        CancellationToken ct)
    {
        var product = new Product();
        request.PreservePrice = false;
        Apply(product, request);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        product.ProductFamilyId = await ResolveFamilyAsync(product.FamilyCode, ct);
        db.Products.Add(product);

        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException) { return (null, true); }
        catch (DbUpdateException ex)
            when (IsUniqueViolation(ex))
        {
            return (null, true);
        }

        return (ProductResponse.From(product), false);
    }

    public async Task<(ProductResponse?, bool)> UpdateAsync(
        Guid id,
        ProductUpsertRequest request,
        CancellationToken ct)
    {
        var product = await db.Products
            .FindAsync([id], ct);

        if (product is null)
            return (null, false);

        var oldCode = product.FamilyCode;
        var oldPrice = product.Price;
        Apply(product, request);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (oldCode != product.FamilyCode)
            product.ProductFamilyId = await ResolveFamilyAsync(product.FamilyCode, ct);
        if (oldPrice != product.Price) PricingRules.Reset(product);
        await PricingRules.Audit(db, "Manual", context.HttpContext?.User.FindFirst("sub")?.Value, context.HttpContext?.User.FindFirst("preferred_username")?.Value, ct);

        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException) { return (null, true); }
        catch (DbUpdateException ex)
            when (IsUniqueViolation(ex))
        {
            return (null, true);
        }

        return (ProductResponse.From(product), false);
    }

    public async Task<bool> DeleteAsync(
        Guid id,
        CancellationToken ct)
    {
        var product = await db.Products
            .FindAsync([id], ct);

        if (product is null)
            return false;

        db.Products.Remove(product);

        await db.SaveChangesAsync(ct);
        return true;
    }

    private async Task<Guid> ResolveFamilyAsync(string? code, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        // Concurrent requests for the same code converge on one parent. Null codes are standalone.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO product_families ("Id", "Code") VALUES ({id}, {code})
            ON CONFLICT ("Code") DO NOTHING
            """, ct);
        return code is null ? id : await db.ProductFamilies.AsNoTracking()
            .Where(f => f.Code == code).Select(f => f.Id).SingleAsync(ct);
    }

    private static void Apply(
        Product product,
        ProductUpsertRequest request)
    {
        if (request.ImportedMetadata is not null)
            product.SteamMetadataJson = System.Text.Json.JsonSerializer.Serialize(request.ImportedMetadata);
        product.Name = request.Name.Trim();
        product.Slug = request.Slug.Trim();
        product.Description = request.Description.Trim();
        product.Category = request.Category.Trim();
        // A changed variant identity requires a fresh, explicit price mapping.
        if ((request.Platform is not null && !string.Equals(product.Platform ?? "", request.Platform.Trim(), StringComparison.OrdinalIgnoreCase))
            || (request.Region is not null && !string.Equals(product.Region ?? "", request.Region.Trim(), StringComparison.OrdinalIgnoreCase))
            || (request.Edition is not null && !string.Equals(product.Edition ?? "", request.Edition.Trim(), StringComparison.OrdinalIgnoreCase)))
        {
            product.CheapSharkGameId = null; product.CheapSharkTitle = null;
            product.ReferencePriceUsd = null; product.ReferenceExchangeRate = null; product.ReferenceSyncedAtUtc = null;
            PricingRules.Reset(product);
        }
        // Null means an older client omitted the field; empty string clears it.
        if (request.Platform is not null)
            product.Platform = string.IsNullOrWhiteSpace(request.Platform) ? null : request.Platform.Trim();
        if (request.Region is not null)
            product.Region = string.IsNullOrWhiteSpace(request.Region) ? null : request.Region.Trim();
        if (request.Edition is not null)
            product.Edition = string.IsNullOrWhiteSpace(request.Edition) ? null : request.Edition.Trim();
        if (request.FamilyCode is not null)
            product.FamilyCode = string.IsNullOrWhiteSpace(request.FamilyCode) ? null : request.FamilyCode.Trim();
        if (request.WarrantyDays.HasValue) product.WarrantyDays = request.WarrantyDays;
        if (!request.PreservePrice) product.Price = request.Price;
        product.IsActive = request.IsActive;
        product.UpdatedAtUtc = DateTime.UtcNow;
    }

    private static bool IsUniqueViolation(DbUpdateException ex)
    {
        return ex.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        };
    }
}
