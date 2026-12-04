import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getVariantAvailability } from "../api/licenses";
import { listProducts } from "../api/products";
import type { Product } from "../api/types";
import { vnd } from "../components/format";
import { ProductCard } from "../components/ProductCard";
import { RefreshButton } from "../components/RefreshButton";
import { useLanguage } from "../i18n/LanguageContext";
import { discountPercent, gameGenres, filterProducts, pageNumbers, readPrice, storefrontSections, PAGE_SIZE, SORT_OPTIONS, type StoreSort } from "./storefrontFilters";

export function HomePage() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const genre = params.get("genre") ?? "";
  const system = params.get("system") ?? "";
  const platform = params.get("platform") ?? "";
  const edition = params.get("edition") ?? "";
  const region = params.get("region") ?? "";
  const type = params.get("type") ?? "";
  const inStockOnly = params.get("inStock") === "1";
  const minParam = params.get("min") ?? "";
  const maxParam = params.get("max") ?? "";
  const min = readPrice(minParam);
  const max = readPrice(maxParam);
  const rawSort = params.get("sort") as StoreSort | null;
  const sort = rawSort && SORT_OPTIONS.includes(rawSort) ? rawSort : "default";
  const requestedPage = Number(params.get("page")) || 1;
  const [products, setProducts] = useState<Product[] | null>(null);
  const [stockMap, setStockMap] = useState<Record<string, number> | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [minDraft, setMinDraft] = useState(minParam);
  const [maxDraft, setMaxDraft] = useState(maxParam);
  const [priceError, setPriceError] = useState("");
  useEffect(() => {
    setMinDraft(minParam);
    setMaxDraft(maxParam);
    setPriceError("");
  }, [minParam, maxParam]);

  // Load every public page once per visit, not just the visible 12 products.
  // Keep the last successful dataset during retry; never publish a partial load.
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLoading(true);
    setStockMap(undefined);
    setError(null);
    async function load() {
      const first = await listProducts({ page: 1, pageSize: 100, signal });
      const all = new Map(first.items.map(p => [p.id, p]));
      if (first.pageSize <= 0) throw new Error("Phân trang không hợp lệ");
      const last = Math.ceil(first.total / first.pageSize);
      for (let page = 2; page <= last; page++) {
        const result = await listProducts({ page, pageSize: 100, signal });
        result.items.forEach(p => all.set(p.id, p));
      }
      const active = [...all.values()].filter(p => p.isActive);
      if (!signal.aborted) setProducts(active);
      if (active.length > 0 && !signal.aborted) {
        getVariantAvailability(active.map(p => p.id), signal)
          .then(counts => { if (!signal.aborted) setStockMap(counts); })
          .catch(() => { if (!signal.aborted) setError("Không xác minh được tồn kho. Vui lòng tải lại."); });
      }
    }
    void load().catch((e: unknown) => {
      if (!signal.aborted) setError(e instanceof Error ? e.message : "Không tải được sản phẩm");
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  const uniq = (vals: (string | null | undefined)[]) => [...new Set(vals.map(v => v?.trim()).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "vi"));
  const genres = useMemo(() => uniq((products ?? []).flatMap(gameGenres)), [products]);
  const systems = useMemo(() => uniq((products ?? []).map(p => p.gameDetails?.system)), [products]);
  const platforms = useMemo(() => uniq((products ?? []).map(p => p.platform)), [products]);
  const editions = useMemo(() => uniq((products ?? []).map(p => p.edition)), [products]);
  const regions = useMemo(() => uniq((products ?? []).map(p => p.region)), [products]);
  const types = useMemo(() => uniq((products ?? []).map(p => p.gameDetails?.productType)), [products]);

  const filtered = useMemo(() => filterProducts(products ?? [], {
    search, category, genre, system, platform, edition, region, type, inStockOnly, stockMap, min, max, sort,
  }), [products, search, category, genre, system, platform, edition, region, type, inStockOnly, stockMap, min, max, sort]);
  const sections = useMemo(() => storefrontSections(products ?? [], stockMap), [products, stockMap]);
  const lastPage = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(lastPage, Math.max(1, Math.trunc(requestedPage)));
  const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value); else next.delete(key);
    }
    setParams(next);
  };
  const go = (number: number) => {
    const next = new URLSearchParams(params);
    if (number === 1) next.delete("page"); else next.set("page", String(number));
    setParams(next);
  };
  const home = !category && !search && !genre && !system && !platform && !edition && !region && !type && !inStockOnly && min === undefined && max === undefined && sort === "default";
  const heroPromo = sections.flashSale[0] ?? sections.deals[0];
  const applyPrices = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const low = readPrice(minDraft), high = readPrice(maxDraft);
    if ((minDraft !== "" && low === undefined) || (maxDraft !== "" && high === undefined) || (low !== undefined && high !== undefined && low > high)) {
      setPriceError("Khoảng giá không hợp lệ."); return;
    }
    setPriceError(""); update({ min: minDraft, max: maxDraft });
  };
  const rail = (title: string, list: Product[]) => list.length > 0 ? (
    <section className="featured-section">
      <h2 className="section-heading">{title}</h2>
      <div className="featured-rail">{list.slice(0, 7).map(p => <ProductCard key={p.id} product={p} featured available={stockMap?.[p.id]} />)}</div>
    </section>
  ) : null;
  const selectOpt = (label: string, key: string, value: string, options: string[]) => (options.length > 0 || value) ? (
    <label>{label}<select value={value} onChange={e => update({ [key]: e.target.value })}><option value="">{t("Tất cả", "All")}</option>{value && !options.includes(value) && <option value={value}>{value}</option>}{options.map(o => <option key={o}>{o}</option>)}</select></label>
  ) : null;

  return <main className="storefront">
    {home && heroPromo && (
      <section className="campaign-banner card">
        <div className="campaign-banner-copy">
          <span className="badge-promo">-{discountPercent(heroPromo)}% {heroPromo.promotion?.quantityLimit != null ? "· Flash Sale" : ""}</span>
          <h2>{heroPromo.name}</h2>
          <p className="muted"><del>{vnd(heroPromo.promotion!.basePrice)}</del> <strong className="price">{vnd(heroPromo.price)}</strong></p>
        </div>
        <div className="row">
          <Link className="btn" to={`/products/${heroPromo.id}`}>{t("Xem ưu đãi", "View deal")}</Link>
          <button type="button" className="btn btn-secondary" onClick={() => update({ sort: "discount" })}>{t("Tất cả ưu đãi", "All deals")}</button>
        </div>
      </section>
    )}
    {home && !products && loading && <section className="featured-section"><h2 className="section-heading">{t("Khám phá sản phẩm", "Featured Games")}</h2><div className="featured-rail">{Array.from({length:7}, (_,i) => <div className="featured-placeholder skeleton" key={i}/>)}</div></section>}
    {home && rail(t("Flash Sale", "Flash Sale"), sections.flashSale)}
    {home && rail(t("Ưu đãi nổi bật", "Top Deals"), sections.deals)}
    {home && rail(t("Đặt trước", "Preorder"), sections.preorders)}
    {home && rail(t("Mới phát hành", "New Releases"), sections.newReleases)}
    {home && rail(t("DLC & Mở rộng", "DLC & Expansions"), sections.dlc)}
    <section className="catalog-section">
      <div className="catalog-head"><h1 className="section-heading">{search ? `${t("Kết quả", "Results")}: ${search}` : system ? `${t("Game", "Games")} · ${system}` : category === "Game" ? t("Kho game", "Game Library") : t("Tất cả sản phẩm", "All Products")}</h1>
        <RefreshButton loading={loading} onClick={() => setRetry(n => n + 1)} />
      </div>
      <div className="store-filters">
        {selectOpt(t("Hệ máy", "System"), "system", system, systems)}
        {selectOpt(t("Nền tảng", "Platform"), "platform", platform, platforms)}
        {selectOpt(t("Phiên bản", "Edition"), "edition", edition, editions)}
        {selectOpt(t("Khu vực", "Region"), "region", region, regions)}
        {selectOpt(t("Loại", "Type"), "type", type, types)}
        <label>{t("Thể loại game", "Genre")}<select value={genre} onChange={e => update({genre:e.target.value})}><option value="">{t("Tất cả", "All")}</option>{genre && !genres.includes(genre) && <option value={genre}>{genre}</option>}{genres.map(g => <option key={g}>{g}</option>)}</select></label>
        <label>{t("Sắp xếp", "Sort by")}<select value={sort} onChange={e => update({sort:e.target.value === "default" ? "" : e.target.value})}><option value="default">{t("Mặc định", "Default")}</option><option value="discount">{t("Ưu đãi tốt nhất", "Best deals")}</option><option value="price-asc">{t("Giá thấp đến cao", "Price: Low to High")}</option><option value="price-desc">{t("Giá cao đến thấp", "Price: High to Low")}</option><option value="name-asc">{t("Tên A–Z", "Name A–Z")}</option><option value="name-desc">{t("Tên Z–A", "Name Z–A")}</option><option value="newest">{t("Mới thêm", "Newest")}</option></select></label>
        {stockMap && <label className="filter-check"><input type="checkbox" checked={inStockOnly} onChange={e => update({ inStock: e.target.checked ? "1" : "" })} /> {t("Chỉ còn hàng", "In stock only")}</label>}
        <form className="price-filter" onSubmit={applyPrices}><label>{t("Giá từ (₫)", "Min price (₫)")}<input type="number" min={0} step={1} value={minDraft} onChange={e => setMinDraft(e.target.value)}/></label><label>{t("Đến (₫)", "Max price (₫)")}<input type="number" min={0} step={1} value={maxDraft} onChange={e => setMaxDraft(e.target.value)}/></label><button className="btn btn-secondary" type="submit">{t("Áp dụng", "Apply")}</button></form>
        <button type="button" className="btn btn-secondary" onClick={() => {setMinDraft("");setMaxDraft("");setPriceError("");update({genre:"",system:"",platform:"",edition:"",region:"",type:"",inStock:"",min:"",max:"",sort:""});}}>{t("Xóa bộ lọc", "Clear filters")}</button>
      </div>
      {priceError && <p role="alert" className="alert">{priceError}</p>}
      <p className="catalog-status muted" role="status">{loading ? t("Đang tải danh sách…", "Loading catalog…") : products ? `${filtered.length} ${t("sản phẩm", "products")}` : t("Không có dữ liệu", "No data")}</p>
      {error && <div className="alert" role="alert">{t("Không tải được danh sách:", "Failed to load catalog:")} {error}{products && t(" (đang hiển thị dữ liệu lần tải trước)", " (showing previous data)")} <button className="btn btn-secondary" onClick={() => setRetry(n => n+1)}>{t("Thử lại", "Retry")}</button></div>}
      <div className={`catalog-grid${(!products && loading) || filtered.length > PAGE_SIZE ? " catalog-stable" : ""}`} aria-busy={loading}>
        {!products && loading ? Array.from({length:PAGE_SIZE}, (_,i) => <div className="skeleton" key={i}/>) : items.map(p => <ProductCard key={p.id} product={p} available={stockMap?.[p.id]}/>)}
        {products && !items.length && <p className="muted empty-state">{t("Không có sản phẩm phù hợp.", "No matching products found.")}</p>}
      </div>
      {products && filtered.length > 0 && <nav className="pagination" aria-label={t("Phân trang sản phẩm", "Product pagination")}><button className="btn btn-secondary" disabled={page <= 1} onClick={() => go(page-1)}>{t("Trước", "Prev")}</button>{pageNumbers(page,lastPage).map(n => typeof n === "number" ? <button key={n} className={`btn btn-secondary${n === page ? " page-current" : ""}`} aria-current={n === page ? "page" : undefined} onClick={() => go(n)}>{n}</button> : <span key={n}>…</span>)}<button className="btn btn-secondary" disabled={page >= lastPage} onClick={() => go(page+1)}>{t("Sau", "Next")}</button></nav>}
    </section>
  </main>;
}
