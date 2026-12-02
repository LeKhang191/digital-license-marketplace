using Catalog.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
namespace Catalog.Api.Controllers;
[ApiController]
[Authorize(Policy = "CatalogManagerOnly")]
[Route("api/products")]
public sealed class CatalogHistoryController(CatalogDbContext db) : ControllerBase
{
    public sealed class Entry
    {
        public Guid Id { get; set; }
        public Guid ProductId { get; set; }
        public string Action { get; set; } = "";
        public string? Actor { get; set; }
        public string? ActorName { get; set; }
        public string? BeforeJson { get; set; }
        public string? AfterJson { get; set; }
        public DateTime CreatedAtUtc { get; set; }
    }
    [HttpGet("{id:guid}/catalog-history")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct, int page = 1)
    {
        if (page is < 1 or > 10000) return BadRequest();
        return Ok(await db.Database.SqlQuery<Entry>($"""
            SELECT "Id", "ProductId", "Action", "Actor", "ActorName", "Before"::text AS "BeforeJson", "After"::text AS "AfterJson", "CreatedAtUtc"
            FROM product_catalog_history WHERE "ProductId" = {id}
            """).OrderByDescending(x => x.CreatedAtUtc).ThenByDescending(x => x.Id).Skip((page-1)*20).Take(20).ToListAsync(ct));
    }
}
