import type { LicenseInventory, Product } from "../api/types";

function preorderOpen(p: Product, now: number): boolean {
  const plan = p.preorderPlan;
  if (!plan?.reservationEnabled) return false;
  const opens = Date.parse(plan.opensAtUtc), delivery = Date.parse(plan.deliveryAtUtc);
  return Number.isFinite(opens) && Number.isFinite(delivery) && opens <= now && now < delivery;
}

function completenessScore(p: Product): number {
  const d = p.gameDetails, s = p.steam;
  const genres = (d?.genres ?? "").trim() || (s?.genres?.join(",") ?? "");
  return [d?.system, d?.productType, genres, d?.developer || s?.developers?.join(","), d?.publisher || s?.publishers?.join(","), d?.releaseDate || s?.releaseDate, d?.languages, d?.features].filter(v => v?.trim()).length;
}

const FORMULA_PREFIX = /^(?:[\s\u0000-\u001f\ufeff]*[=+\-@]|[\t\r\n])/;

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = typeof value !== "number" && FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map(row => row.map(escapeCsvCell).join(",")).join("\n");
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const blob = new Blob(["\uFEFF" + buildCsv(headers, rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function catalogSummary(products: Product[], now = Date.now()) {
  let published = 0, draft = 0, scheduled = 0, preorder = 0, completenessSum = 0;
  const byCategory: Record<string, number> = {};
  const byPlatform: Record<string, number> = {};
  for (const p of products) {
    if (!p.isActive) draft++;
    else if (p.publishAtUtc && Date.parse(p.publishAtUtc) > now) scheduled++;
    else published++;
    if (p.isActive && preorderOpen(p, now)) preorder++;
    completenessSum += completenessScore(p);
    byCategory[p.category || "Other"] = (byCategory[p.category || "Other"] ?? 0) + 1;
    const plat = p.platform?.trim() || "Unspecified";
    byPlatform[plat] = (byPlatform[plat] ?? 0) + 1;
  }
  return {
    total: products.length,
    published,
    draft,
    scheduled,
    preorder,
    avgCompleteness: products.length ? Number((completenessSum / products.length).toFixed(1)) : 0,
    byCategory,
    byPlatform,
  };
}

export function licenseSummary(rows: LicenseInventory[], lowThreshold = 5) {
  let available = 0, reserved = 0, assigned = 0, disabled = 0;
  let knownCostVnd = 0, knownCostKeys = 0, lowStock = 0, outOfStock = 0;
  for (const r of rows) {
    available += r.available;
    reserved += r.reserved ?? 0;
    assigned += r.assigned;
    disabled += r.disabled;
    knownCostVnd += r.availableKnownCostVnd ?? 0;
    knownCostKeys += r.availableKnownCostKeys ?? 0;
    if (r.available === 0) outOfStock++;
    else if (r.available <= lowThreshold) lowStock++;
  }
  const unknownCostKeys = Math.max(0, available - knownCostKeys);
  const costCoveragePct = available > 0 ? Math.round((knownCostKeys / available) * 100) : null;
  const totalKeys = available + reserved + assigned + disabled;
  const disabledRatePct = totalKeys > 0 ? Number(((disabled / totalKeys) * 100).toFixed(1)) : null;
  return {
    available, reserved, assigned, disabled, totalKeys,
    knownCostVnd, knownCostKeys, unknownCostKeys, costCoveragePct,
    lowStock, outOfStock, disabledRatePct,
  };
}

export function promotionSummary(drafts: { state: string; quantityLimit?: number | null; voucherCode?: string | null }[]) {
  let draft = 0, scheduled = 0, stopped = 0, flashSale = 0, voucher = 0;
  for (const d of drafts) {
    if (d.state === "DRAFT") draft++;
    else if (d.state === "SCHEDULED") scheduled++;
    else if (d.state === "STOPPED") stopped++;
    if (d.quantityLimit != null) flashSale++;
    if (d.voucherCode) voucher++;
  }
  return { total: drafts.length, draft, scheduled, stopped, flashSale, voucher };
}

// Business calendar dates use Vietnam time (UTC+07, no DST).
export function transactionDateBounds(from: string, to: string) {
  if (from && to && from > to) throw new Error("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
  const start = (date: string) => new Date(`${date}T00:00:00+07:00`).getTime();
  return { from: from ? new Date(start(from)).toISOString() : undefined,
    toExclusive: to ? new Date(start(to) + 86400000).toISOString() : undefined };
}

// Refuse incomplete exports if the result count or page identities change.
export async function collectExportRows<T extends { id: string }>(fetchPage: (page: number) => Promise<{items: T[]; total: number}>, pageSize: number): Promise<T[]> {
  const rows: T[] = [];
  const ids = new Set<string>();
  let total: number | undefined;
  for (let page = 1; ; page++) {
    const result = await fetchPage(page);
    total ??= result.total;
    if (total !== result.total || total > 100000 || total < 0 || result.items.length !== Math.min(pageSize, total - rows.length)) throw new Error("Dữ liệu thay đổi hoặc quá lớn. Hãy thu hẹp bộ lọc và thử lại.");
    for (const row of result.items) {
      if (ids.has(row.id)) throw new Error("Dữ liệu thay đổi trong lúc xuất. Vui lòng thử lại.");
      ids.add(row.id); rows.push(row);
    }
    if (rows.length === total) return rows;
  }
}
