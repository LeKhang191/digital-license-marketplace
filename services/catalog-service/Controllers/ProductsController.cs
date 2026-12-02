
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Catalog.Api.Application.DTOs;
using Catalog.Api.Application.Interfaces;
using Catalog.Api.Application.Services;
using Microsoft.AspNetCore.Mvc;

namespace Catalog.Api.Controllers;

[ApiController]
[Route("api/products")]
public sealed class ProductsController(
    IProductService products, Catalog.Api.Infrastructure.Persistence.CatalogDbContext db
) : ControllerBase
{
    // Public: View active products
    [HttpGet]
    [AllowAnonymous]
    public async Task<IActionResult> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? category = null,
        CancellationToken ct = default)
    {
        if (page < 1 || pageSize < 1 || pageSize > 100)
            return BadRequest("Invalid pagination");

        return Ok(await products.ListAsync(
            page, pageSize, search, category, ct));
    }

    // Catalog Manager: View all products
    [HttpGet("manage")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> ManageList(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? category = null,
        CancellationToken ct = default)
    {
        if (page < 1 || pageSize < 1 || pageSize > 100)
            return BadRequest("Invalid pagination");

        return Ok(await products.ListAsync(
            page,
            pageSize,
            search,
            category,
            ct,
            includeInactive: true));
    }

    [HttpGet("{id:guid}/preview")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Preview(Guid id, CancellationToken ct)
    {
        var product = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        return product is null ? NotFound() : Ok(ProductResponse.From(product));
    }

    // Inventory preparation is staff-only and does not publish a scheduled game.
    // Keep this narrower than the manager preview: inactive drafts are not importable.
    [HttpGet("early-inventory")]
    [Authorize(Roles = "license_coordinator")]
    public async Task<IActionResult> EarlyInventory([FromQuery] int page = 1,
        [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        if (page < 1 || page > 1000000 || pageSize < 1 || pageSize > 100)
            return BadRequest("Invalid pagination");
        var now = DateTime.UtcNow;
        var query = db.Products.AsNoTracking().Where(p => p.IsActive &&
            p.PublishAtUtc > now && p.PreorderPlanJson != null);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderBy(p => p.Name).ThenBy(p => p.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Ok(new PagedProducts(rows.Select(p => ProductResponse.From(p) with { PreorderPlan = null }).ToList(), page, pageSize, total));
    }

    [HttpGet("{id:guid}/early-inventory")]
    [Authorize(Roles = "license_coordinator")]
    public async Task<IActionResult> EarlyInventoryIdentity(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var product = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id &&
            p.IsActive && p.PublishAtUtc > now && p.PreorderPlanJson != null, ct);
        return product is null ? NotFound() : Ok(new { product.Slug });
    }

    // Public: View product details
    [HttpGet("{id:guid}")]
    [AllowAnonymous]
    public async Task<IActionResult> Get(
        Guid id,
        CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var product = await products.GetAsync(id, ct, Request.Headers["X-Promotion-Voucher"].FirstOrDefault());

        return product is null
            ? NotFound()
            : Ok(product);
    }

    [HttpGet("{id:guid}/variants")]
    [AllowAnonymous]
    public async Task<IActionResult> Variants(Guid id, CancellationToken ct)
    {
        var variants = await products.VariantsAsync(id, ct);
        return variants is null ? NotFound() : Ok(variants);
    }

    // Catalog Manager: Create product
    [HttpPost]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Create(
        [FromBody] ProductUpsertRequest request,
        CancellationToken ct)
    {
        if (!await ValidDetails(request, null, ct)) return BadRequest("Invalid base game or system.");
        var result = await products.CreateAsync(
            request, ct);

        if (result.conflict)
            return Conflict("Product slug or related product changed; refresh and retry.");

        return CreatedAtAction(
            nameof(Get),
            new { id = result.product!.Id },
            result.product
        );
    }

    public sealed record BulkRequest(Guid[]? ProductIds, string? Category, bool? IsActive);

    [HttpPut("bulk")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Bulk(BulkRequest request, CancellationToken ct)
    {
        var ids = request.ProductIds;
        var category = request.Category?.Trim();
        if (ids is null || ids.Length is < 1 or > 50 || ids.Contains(Guid.Empty) || ids.Distinct().Count() != ids.Length ||
            (category is not null && (category.Length is < 2 or > 80)) || (category is null && request.IsActive is null))
            return BadRequest(new { error = "Invalid bulk edit. Select 1–50 products and a valid change." });
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var rows = await db.Products.Where(p => ids.Contains(p.Id)).ToListAsync(ct);
        if (rows.Count != ids.Length) return NotFound(new { error = "At least one product no longer exists; no changes saved." });
        await CatalogAudit.SetActor(db, User, ct);
        var now = DateTime.UtcNow;
        foreach (var row in rows)
        {
            if (category is not null) row.Category = category;
            if (request.IsActive.HasValue) row.IsActive = request.IsActive.Value;
            row.UpdatedAtUtc = now;
        }
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { error = "A product changed; refresh and retry." }); }
        return Ok(new { updated = rows.Count });
    }

    // Catalog Manager: Update product
    [HttpPut("{id:guid}")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] ProductUpsertRequest request,
        CancellationToken ct)
    {
        if (!await ValidDetails(request, id, ct)) return BadRequest("Invalid base game or system.");
        var result = await products.UpdateAsync(
            id, request, ct);

        if (result.conflict)
            return Conflict("Product slug or related product changed; refresh and retry.");

        return result.product is null
            ? NotFound()
            : Ok(result.product);
    }

    private async Task<bool> ValidDetails(ProductUpsertRequest request, Guid? id, CancellationToken ct)
    {
        var existing = id.HasValue ? await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct) : null;
        var platform = request.Platform ?? existing?.Platform;
        var details = request.GameDetails ?? (existing?.GameDetailsJson is null ? null : GameDetails.Read(existing.GameDetailsJson, existing.Platform));
        if (details is null) return true;
        if (!details.IsValid(platform)) return false;
        if (id.HasValue && details.ProductType is not (null or "Base Game") &&
            await db.Products.AnyAsync(p => p.BaseGameId == id.Value, ct)) return false;
        if (details.BaseGameId is Guid baseId)
        {
            if (baseId == id) return false;
            var parent = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == baseId, ct);
            if (parent is null || GameDetails.Read(parent.GameDetailsJson, parent.Platform)?.ProductType is not (null or "Base Game")) return false;
        }
        return true;
    }

    // Catalog Manager: Delete product
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Delete(
        Guid id,
        CancellationToken ct)
    {
        if (await db.Products.AnyAsync(p => p.BaseGameId == id, ct))
            return Conflict("Remove related DLC and expansions before deleting the base game.");
        try { return await products.DeleteAsync(id, ct) ? NoContent() : NotFound(); }
        catch (DbUpdateException ex) when (ex.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.ForeignKeyViolation })
        { return Conflict("Product is referenced by another product."); }
    }
}
