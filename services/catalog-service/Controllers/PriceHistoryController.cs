using Catalog.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
namespace Catalog.Api.Controllers;
[ApiController]
[Authorize(Roles = "catalog_manager,transaction_auditor")]
[Route("api/products")]
public sealed class PriceHistoryController(CatalogDbContext db) : ControllerBase
{
    public sealed class Entry
    {
        public Guid Id { get; set; }
        public Guid ProductId { get; set; }
        public string ProductName { get; set; } = "";
        public decimal OldPrice { get; set; }
        public decimal NewPrice { get; set; }
        public string Source { get; set; } = "";
        public string? Actor { get; set; }
        public string? ActorName { get; set; }
        public DateTime CreatedAtUtc { get; set; }
    }
    [HttpGet("{id:guid}/price-history")]
    [HttpGet("price-history")]
    public async Task<IActionResult> Get(Guid? id, CancellationToken ct, int page = 1)
    {
        if (page < 1 || page > 10000) return BadRequest();
        return Ok(await db.Database.SqlQuery<Entry>($"SELECT * FROM product_price_history")
            .Where(x => id == null || x.ProductId == id)
            .OrderByDescending(x => x.CreatedAtUtc).ThenByDescending(x => x.Id).Skip((page-1)*20).Take(20).ToListAsync(ct));
    }
}
