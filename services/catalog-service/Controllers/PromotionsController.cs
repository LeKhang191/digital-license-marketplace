using System.Security.Claims;
using System.Text.Json;
using Catalog.Api.Application.Services;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api.Controllers;

// Staff campaign management; public pricing is separately feature-gated.
[ApiController]
[Authorize(Roles = "promotion_manager")]
[Route("api/promotions")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PromotionsController(CatalogDbContext db) : ControllerBase
{
    public sealed record DraftInput(string Name, DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc, decimal DiscountPercent, int Revision = 0, IReadOnlyList<PromotionRule>? Rules = null, int? QuantityLimit = null, int? CustomerLimit = null, string? VoucherCode = null, decimal? VoucherAmount = null, int? StockTarget = null);
    public sealed class Draft
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = "";
        public DateTime StartsAtUtc { get; set; }
        public DateTime EndsAtUtc { get; set; }
        public decimal DiscountPercent { get; set; }
        public int Revision { get; set; }
        public DateTime UpdatedAtUtc { get; set; }
        public string RulesJson { get; set; } = "[]";
        public string State { get; set; } = "DRAFT";
        public int? QuantityLimit { get; set; }
        public int? CustomerLimit { get; set; }
        public string? VoucherCode { get; set; }
        public decimal? VoucherAmount { get; set; }
        public int? StockTarget { get; set; }
    }
    private static bool Valid(DraftInput input) => !string.IsNullOrWhiteSpace(input.Name) && input.Name.Trim().Length <= 160 &&
        input.StartsAtUtc < input.EndsAtUtc && input.DiscountPercent is > 0 and <= 100 &&
        decimal.Round(input.DiscountPercent, 2) == input.DiscountPercent &&
        (input.Rules is null || PromotionRules.Valid(input.Rules)) &&
        (input.QuantityLimit is null or (>= 1 and <= 1000000)) &&
        (input.CustomerLimit is null || input.QuantityLimit is not null && input.CustomerLimit > 0 && input.CustomerLimit <= input.QuantityLimit) &&
        (input.StockTarget is null or (>= 1 and <= 1000000)) &&
        (input.VoucherCode is null || EffectivePromotions.NormalizeCode(input.VoucherCode) is not null && input.QuantityLimit is not null && input.CustomerLimit is not null) &&
        (input.VoucherAmount is null || input.VoucherCode is not null && input.VoucherAmount > 0 && input.VoucherAmount <= 9999999999.99m && decimal.Round(input.VoucherAmount.Value, 2) == input.VoucherAmount);
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct, int page = 1, bool summary = false)
    {
        if (page is < 1 or > 10000) return BadRequest();
        var query = db.Database.SqlQueryRaw<Draft>("SELECT * FROM promotion_drafts");
        if (summary)
        {
            var now = DateTime.UtcNow;
            var totals = await query.GroupBy(_ => 1).Select(g => new {
                total = g.Count(), draft = g.Count(x => x.State == "DRAFT"),
                scheduled = g.Count(x => x.State == "SCHEDULED" && x.StartsAtUtc > now),
                active = g.Count(x => x.State == "SCHEDULED" && x.StartsAtUtc <= now && x.EndsAtUtc > now),
                ended = g.Count(x => x.State == "SCHEDULED" && x.EndsAtUtc <= now),
                stopped = g.Count(x => x.State == "STOPPED"),
                flashSale = g.Count(x => x.QuantityLimit != null && x.VoucherCode == null),
                voucher = g.Count(x => x.VoucherCode != null)
            }).SingleOrDefaultAsync(ct);
            if (totals is null) return Ok(new { total = 0, draft = 0, scheduled = 0, active = 0, ended = 0, stopped = 0, flashSale = 0, voucher = 0 });
            return Ok(totals);
        }
        return Ok(await query
            .OrderByDescending(x => x.UpdatedAtUtc).ThenBy(x => x.Id).Skip((page - 1) * 20).Take(20).ToListAsync(ct));
    }
    [HttpPost]
    public Task<IActionResult> Create(DraftInput input, CancellationToken ct) => Save(Guid.NewGuid(), input, true, ct);
    [HttpPut("{id:guid}")]
    public Task<IActionResult> Update(Guid id, DraftInput input, CancellationToken ct) => Save(id, input, false, ct);
    [HttpGet("{id:guid}/preview")]
    public async Task<IActionResult> Preview(Guid id, CancellationToken ct, string? search = null, int page = 1)
    {
        if (page is < 1 or > 10000 || search?.Length > 160) return BadRequest();
        var draft = await db.Database.SqlQuery<Draft>($"SELECT * FROM promotion_drafts WHERE \"Id\"={id}").SingleOrDefaultAsync(ct);
        if (draft is null) return NotFound();
        var rules = JsonSerializer.Deserialize<PromotionRule[]>(draft.RulesJson) ?? [];
        var now = DateTime.UtcNow;
        var query = db.Products.AsNoTracking().Where(p => p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now));
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(p => p.Name.ToLower().Contains(term) || p.Slug.ToLower().Contains(term));
        }
        var products = await query.OrderBy(p => p.Name).ThenBy(p => p.Id).Skip((page - 1) * 20).Take(20).ToListAsync(ct);
        return Ok(products.Select(p => PromotionRules.Preview(p, draft.DiscountPercent, rules, draft.VoucherAmount)));
    }
    // Staff-only effective-price simulation. Does not change public prices or checkout.
    [HttpGet("effective-preview/{productId:guid}")]
    public async Task<IActionResult> EffectivePreview(Guid productId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var product = await db.Products.AsNoTracking().SingleOrDefaultAsync(p => p.Id == productId &&
            p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now), ct);
        if (product is null) return NotFound();
        var campaigns = await EffectivePromotions.LoadAsync(db, now, ct);
        var quote = EffectivePromotions.Quote(product, campaigns, now);
        return Ok(new { productId, basePrice = product.Price,
            finalPrice = quote?.FinalPrice ?? product.Price,
            campaignId = quote?.CampaignId, campaignRevision = quote?.CampaignRevision,
            matchedScope = quote?.MatchedScope, excluded = quote?.Excluded ?? false,
            floorApplied = quote?.FloorApplied ?? false, evaluatedAtUtc = now });
    }
    public sealed record RevisionInput(int Revision);
    public sealed record CloneInput(string Name, DateTimeOffset StartsAtUtc, DateTimeOffset EndsAtUtc, int Revision, string? VoucherCode = null);
    public sealed class HistoryRow
    {
        public int Revision { get; set; }
        public string Actor { get; set; } = "";
        public string Snapshot { get; set; } = "";
        public DateTime CreatedAtUtc { get; set; }
    }
    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct, int page = 1)
    {
        if (page is < 1 or > 10000) return BadRequest();
        return Ok(await db.Database.SqlQuery<HistoryRow>($"""
            SELECT "Revision", "Actor", "Snapshot"::text AS "Snapshot", "CreatedAtUtc"
            FROM promotion_draft_history WHERE "CampaignId"={id}
            """).OrderByDescending(x => x.Revision).Skip((page - 1) * 20).Take(20).ToListAsync(ct));
    }
    [HttpPost("{id:guid}/schedule")]
    public Task<IActionResult> Schedule(Guid id, RevisionInput input, CancellationToken ct) => Transition(id, input, true, ct);
    [HttpPost("{id:guid}/stop")]
    public Task<IActionResult> Stop(Guid id, RevisionInput input, CancellationToken ct) => Transition(id, input, false, ct);
    [HttpPost("{id:guid}/clone")]
    public async Task<IActionResult> Clone(Guid id, CloneInput input, CancellationToken ct)
    {
        var source = await db.Database.SqlQuery<Draft>($"SELECT * FROM promotion_drafts WHERE \"Id\"={id}").SingleOrDefaultAsync(ct);
        if (source is null) return NotFound();
        if (source.Revision != input.Revision) return Conflict(new { error = "Campaign changed; reload before cloning" });
        if (source.VoucherCode is not null && input.VoucherCode is null) return BadRequest(new { error = "A new voucher code is required" });
        return await Save(Guid.NewGuid(), new DraftInput(input.Name, input.StartsAtUtc, input.EndsAtUtc,
            source.DiscountPercent, 0, JsonSerializer.Deserialize<PromotionRule[]>(source.RulesJson), source.QuantityLimit,
            source.CustomerLimit, input.VoucherCode, source.VoucherAmount, source.StockTarget), true, ct);
    }
    private async Task<IActionResult> Transition(Guid id, RevisionInput input, bool schedule, CancellationToken ct)
    {
        if (input.Revision is < 1 or int.MaxValue) return BadRequest();
        var actor = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrWhiteSpace(actor)) return Forbid();
        var now = DateTime.UtcNow;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var from = schedule ? "DRAFT" : "SCHEDULED";
        var to = schedule ? "SCHEDULED" : "STOPPED";
        var changed = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE promotion_drafts SET "State"={to}, "Revision"="Revision"+1, "UpdatedAtUtc"={now}
            WHERE "Id"={id} AND "Revision"={input.Revision} AND "State"={from} AND "EndsAtUtc">{now}
            """, ct);
        if (changed != 1) return Conflict(new { error = "Campaign changed, expired or transition unavailable" });
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO promotion_draft_history ("Id", "CampaignId", "Revision", "Actor", "Snapshot", "CreatedAtUtc")
            SELECT {Guid.NewGuid()}, "Id", "Revision", {actor}, to_jsonb(d), {now} FROM promotion_drafts d WHERE "Id"={id}
            """, ct);
        var saved = await db.Database.SqlQuery<Draft>($"SELECT * FROM promotion_drafts WHERE \"Id\"={id}").SingleAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(saved);
    }
    private async Task<IActionResult> Save(Guid id, DraftInput input, bool create, CancellationToken ct)
    {
        if (!Valid(input) || (create ? input.Revision != 0 : input.Revision < 1 || input.Revision == int.MaxValue))
            return BadRequest(new { error = "Invalid campaign draft" });
        var actor = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrWhiteSpace(actor)) return Forbid();
        var name = input.Name.Trim();
        var start = input.StartsAtUtc.UtcDateTime;
        var end = input.EndsAtUtc.UtcDateTime;
        var now = DateTime.UtcNow;
        var revision = create ? 1 : input.Revision + 1;
        var rulesJson = input.Rules is null ? null : JsonSerializer.Serialize(input.Rules);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var voucher = EffectivePromotions.NormalizeCode(input.VoucherCode);
        if (voucher is not null)
        {
            var key = "voucher:" + voucher;
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
            if (await db.Database.SqlQuery<int>($"SELECT 1 AS \"Value\" FROM promotion_drafts WHERE \"VoucherCode\"={voucher} AND \"Id\"<>{id}").AnyAsync(ct))
                return Conflict(new { error = "Voucher code already exists" });
        }
        var changed = create
            ? await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO promotion_drafts ("Id", "Name", "StartsAtUtc", "EndsAtUtc", "DiscountPercent", "Revision", "UpdatedAtUtc", "RulesJson", "QuantityLimit", "CustomerLimit", "VoucherCode", "VoucherAmount", "StockTarget")
                VALUES ({id}, {name}, {start}, {end}, {input.DiscountPercent}, {revision}, {now}, {rulesJson ?? "[]"}, {input.QuantityLimit}, {input.CustomerLimit}, {voucher}, {input.VoucherAmount}, {input.StockTarget})
                """, ct)
            : await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE promotion_drafts SET "Name"={name}, "StartsAtUtc"={start}, "EndsAtUtc"={end},
                    "DiscountPercent"={input.DiscountPercent}, "Revision"={revision}, "UpdatedAtUtc"={now}, "QuantityLimit"={input.QuantityLimit}, "CustomerLimit"={input.CustomerLimit},
                    "VoucherCode"={voucher}, "VoucherAmount"={input.VoucherAmount}, "StockTarget"={input.StockTarget}, "RulesJson"=CASE WHEN {input.Rules is not null} THEN {rulesJson ?? "[]"} ELSE "RulesJson" END
                WHERE "Id"={id} AND "Revision"={input.Revision} AND "State"='DRAFT'
                """, ct);
        if (changed != 1) return Conflict(new { error = "Draft changed or no longer exists; reload before editing" });
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO promotion_draft_history ("Id", "CampaignId", "Revision", "Actor", "Snapshot", "CreatedAtUtc")
            SELECT {Guid.NewGuid()}, "Id", "Revision", {actor}, to_jsonb(d), {now} FROM promotion_drafts d WHERE "Id"={id}
            """, ct);
        var saved = await db.Database.SqlQuery<Draft>($"SELECT * FROM promotion_drafts WHERE \"Id\"={id}").SingleAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(saved);
    }
}
