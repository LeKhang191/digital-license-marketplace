
using Microsoft.AspNetCore.Authorization;
using Catalog.Api.Application.DTOs;
using Catalog.Api.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace Catalog.Api.Controllers;

[ApiController]
[Route("api/products")]
public sealed class ProductsController(
    IProductService products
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

    // Public: View product details
    [HttpGet("{id:guid}")]
    [AllowAnonymous]
    public async Task<IActionResult> Get(
        Guid id,
        CancellationToken ct)
    {
        var product = await products.GetAsync(id, ct);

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
        var result = await products.CreateAsync(
            request, ct);

        if (result.conflict)
            return Conflict("Slug already exists");

        return CreatedAtAction(
            nameof(Get),
            new { id = result.product!.Id },
            result.product
        );
    }

    // Catalog Manager: Update product
    [HttpPut("{id:guid}")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] ProductUpsertRequest request,
        CancellationToken ct)
    {
        var result = await products.UpdateAsync(
            id, request, ct);

        if (result.conflict)
            return Conflict("Slug already exists");

        return result.product is null
            ? NotFound()
            : Ok(result.product);
    }

    // Catalog Manager: Delete product
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = "CatalogManagerOnly")]
    public async Task<IActionResult> Delete(
        Guid id,
        CancellationToken ct)
    {
        return await products.DeleteAsync(id, ct)
            ? NoContent()
            : NotFound();
    }
}
