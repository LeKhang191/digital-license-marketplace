import type { Product } from "../api/types";

export const PAGE_SIZE = 12;
export const SORT_OPTIONS = ["default", "discount", "price-asc", "price-desc", "name-asc", "name-desc", "newest"] as const;
export type StoreSort = typeof SORT_OPTIONS[number];

export function discountPercent(product: Product): number {
  const base = product.promotion?.basePrice;
  if (!base || base <= product.price || base <= 0) return 0;
  return Math.round(((base - product.price) / base) * 100);
}

function hasOpenPreorder(product: Product, now = Date.now()): boolean {
  const plan = product.preorderPlan;
  if (!plan?.reservationEnabled) return false;
  const opens = Date.parse(plan.opensAtUtc);
  const delivery = Date.parse(plan.deliveryAtUtc);
  return Number.isFinite(opens) && Number.isFinite(delivery) && opens <= now && now < delivery;
}

export function readPrice(value: string | null): number | undefined {
  if (!value || !/^\d+(\.\d+)?$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

export function gameGenres(product: Product): string[] {
  const manual = (product.gameDetails?.genres ?? "").split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);
  return manual.length ? [...new Set(manual)] : (product.steam?.genres ?? []);
}
export function metadataCompleteness(product: Product): number {
  const d = product.gameDetails, s = product.steam;
  return [d?.system, d?.productType, gameGenres(product).join(","), d?.developer || s?.developers?.join(","), d?.publisher || s?.publishers?.join(","), d?.releaseDate || s?.releaseDate, d?.languages, d?.features].filter(v=>v?.trim()).length;
}

export function filterProducts(products: Product[], filters: {
  search: string; category: string; genre: string;
  system?: string; platform?: string; edition?: string; region?: string; type?: string;
  inStockOnly?: boolean; stockMap?: Record<string, number>;
  min?: number; max?: number; sort: StoreSort;
}): Product[] {
  const normalize = (value: string) => value.toLocaleLowerCase("vi");
  const eq = (a: string | null | undefined, b: string | undefined) => !b || normalize(a ?? "") === normalize(b);
  const search = normalize(filters.search.trim());
  const items = products.filter(p => p.isActive &&
    (!search || normalize(`${p.name} ${p.description ?? ""}`).includes(search)) &&
    eq(p.category, filters.category) &&
    (!filters.genre || gameGenres(p).some(g => normalize(g) === normalize(filters.genre))) &&
    eq(p.gameDetails?.system, filters.system) &&
    eq(p.platform, filters.platform) &&
    eq(p.edition, filters.edition) &&
    eq(p.region, filters.region) &&
    eq(p.gameDetails?.productType, filters.type) &&
    (!filters.inStockOnly || (filters.stockMap?.[p.id] ?? 0) > 0 || hasOpenPreorder(p)) &&
    (filters.min === undefined || p.price >= filters.min) &&
    (filters.max === undefined || p.price <= filters.max));
  const nameOrder = (a: Product, b: Product) => a.name.localeCompare(b.name, "vi", { sensitivity: "base" });
  const time = (p: Product) => Date.parse(p.createdAtUtc) || 0;
  if (filters.sort !== "default") items.sort((a, b) => {
    let result = 0;
    switch (filters.sort) {
      case "discount": {
        const stockDiff = filters.stockMap ? Number((filters.stockMap[b.id] ?? 0) > 0) - Number((filters.stockMap[a.id] ?? 0) > 0) : 0;
        result = stockDiff || (discountPercent(b) - discountPercent(a));
        break;
      }
      case "price-asc": result = a.price - b.price; break;
      case "price-desc": result = b.price - a.price; break;
      case "name-asc": result = nameOrder(a, b); break;
      case "name-desc": result = nameOrder(b, a); break;
      case "newest": result = time(b) - time(a); break;
    }
    return result || a.id.localeCompare(b.id);
  });
  return items;
}

export function storefrontSections(products: Product[], stockMap?: Record<string, number>, now = Date.now()) {
  const active = products.filter(p => p.isActive);
  const byDiscount = (a: Product, b: Product) => {
    const stockDiff = stockMap ? Number((stockMap[b.id] ?? 0) > 0) - Number((stockMap[a.id] ?? 0) > 0) : 0;
    return stockDiff || (discountPercent(b) - discountPercent(a)) || a.id.localeCompare(b.id);
  };
  const flashSale = active.filter(p => p.promotion?.quantityLimit != null && discountPercent(p) > 0).sort(byDiscount);
  const deals = active.filter(p => discountPercent(p) > 0).sort(byDiscount);
  const preorders = active.filter(p => hasOpenPreorder(p, now));
  const dlc = active.filter(p => {
    const t = (p.gameDetails?.productType ?? "").toLocaleLowerCase("vi");
    return t === "dlc" || t === "expansion";
  });
  const release = (p: Product) => {
    const raw = p.gameDetails?.releaseDate?.trim() || p.steam?.releaseDate?.trim() || "";
    // Unknown dates and release-year-only strings are not evidence of a recent release.
    return /\b\d{4}\b/.test(raw) && !/^\d{4}$/.test(raw) ? Date.parse(raw) : NaN;
  };
  const newReleases = active.filter(p => release(p) <= now && release(p) >= now - 90 * 86400000)
    .sort((a, b) => release(b) - release(a) || a.id.localeCompare(b.id)).slice(0, 7);
  return { flashSale, deals, preorders, dlc, newReleases };
}

export function relatedProducts(product: Product, allProducts: Product[], limit = 4): Product[] {
  const genres = new Set(gameGenres(product).map(g => g.toLocaleLowerCase("vi")));
  const sys = (product.gameDetails?.system ?? "").toLocaleLowerCase("vi");
  return allProducts
    .filter(p => p.isActive && p.id !== product.id && (!product.productFamilyId || p.productFamilyId !== product.productFamilyId))
    .map(p => {
      let score = p.category === product.category ? 1 : 0;
      if (sys && (p.gameDetails?.system ?? "").toLocaleLowerCase("vi") === sys) score += 2;
      for (const g of gameGenres(p)) if (genres.has(g.toLocaleLowerCase("vi"))) score += 3;
      return { p, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id))
    .slice(0, limit)
    .map(x => x.p);
}

export function pageNumbers(page: number, last: number): (number | string)[] {
  const selected = new Set([1, last]);
  for (let i = Math.max(1, page - 2); i <= Math.min(last, page + 2); i++) selected.add(i);
  const result: (number | string)[] = [];
  for (const n of [...selected].sort((a, b) => a - b)) {
    const previous = result[result.length - 1];
    if (typeof previous === "number" && n - previous > 1) result.push(`gap-${n}`);
    result.push(n);
  }
  return result;
}
