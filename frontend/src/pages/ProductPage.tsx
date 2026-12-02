import { LicensePolicySummary } from "../components/LicenseActivation";

import { regionLabel } from "./regionPolicy";
import { isPreorderOpen } from "./preorder";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getVariantAvailability } from "../api/licenses";
import { getProduct, listProducts, listVariants } from "../api/products";
import type { Product } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { useCart } from "../cart/CartContext";
import { ProductArtwork, ProductCard } from "../components/ProductCard";
import { vnd } from "../components/format";
import { useLanguage } from "../i18n/LanguageContext";
import { discountPercent, relatedProducts } from "./storefrontFilters";

const WISHLIST_KEY = "dlm_wishlist_v1";
function readWishlist(): string[] {
  try { const raw = JSON.parse(localStorage.getItem(WISHLIST_KEY) || "[]"); return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []; }
  catch { return []; }
}

export function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { t } = useLanguage();

  const {
    ready,
    authenticated,
    isCustomer,
  } = useAuth();

  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<Product[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [stockError, setStockError] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [preorderQuantity,setPreorderQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [addedNotice, setAddedNotice] = useState(false);
  const [activeShot, setActiveShot] = useState(0);
  const [wishlist, setWishlist] = useState<string[]>(readWishlist);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setAddedNotice(false);
    return () => {
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
      noticeTimer.current = null;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    setProduct(null);
    setVariants([]);
    setRelated([]);
    setStock({});
    setStockError(false);
    setError(null);
    setQuantity(1);
    setPreorderQuantity(1);
    setActiveShot(0);

    if (!id) return;

    getProduct(id)
      .then(async (data) => {
        if (cancelled) return;
        setProduct(data);
        const items = await listVariants(data.id).catch(() => [data]);
        if (cancelled) return;
        setVariants(items);
        listProducts({ page: 1 }).then(res => {
          if (!cancelled) setRelated(relatedProducts(data, res.items, 4));
        }).catch(() => {});
        try {
          const counts = await getVariantAvailability([data.id, ...items.map(v => v.id)]);
          if (!cancelled) setStock(counts);
        } catch { if (!cancelled) setStockError(true); }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  function buyNow() {
    if (!product || !ready || (stock[product.id] ?? 0) < quantity) return;

    if (authenticated && !isCustomer) {
      setError("Chỉ khách hàng mới có thể mua sản phẩm.");
      return;
    }

    navigate(`/checkout?productId=${encodeURIComponent(product.id)}&qty=${quantity}`);
  }

  function addToCart() {
    if (!product || !ready || (stock[product.id] ?? 0) < quantity || (authenticated && !isCustomer)) return;
    addItem(product, quantity);
    setAddedNotice(true);
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => {
      setAddedNotice(false);
      noticeTimer.current = null;
    }, 5000);
    setError(null);
  }

  const planOpen = (p: Product) => isPreorderOpen(p.preorderPlan);
  const canPurchase =
    ready && (!authenticated || isCustomer);

  const available = product ? stock[product.id] : undefined;
  const maxQuantity = Math.max(1, Math.min(10, available ?? 1));
  const total = product ? product.price * quantity : 0;
  const inWishlist = product ? wishlist.includes(product.id) : false;
  function toggleWishlist() {
    if (!product) return;
    const next = inWishlist ? wishlist.filter(x => x !== product.id) : [...wishlist, product.id];
    setWishlist(next);
    try { localStorage.setItem(WISHLIST_KEY, JSON.stringify(next)); } catch {}
  }

  return (
    <div className="container">
      <div className="product-back">
        <Link to="/" className="btn btn-secondary">
          {t("← Quay về cửa hàng", "← Back to Store")}
        </Link>
      </div>

      {error && !product ? (
        <div className="alert">{error}</div>
      ) : !product ? (
        <p className="muted">{t("Đang tải...", "Loading...")}</p>
      ) : (
        <>
        <div className="detail-layout">
        <ProductArtwork product={product}/>
        <div className="card detail-card">
          <div className="muted">
            {product.category}
          </div>

          <h1>{product.name}</h1>
          {(product.platform || product.region || product.edition) && <p className="muted">{[product.gameDetails?.system, product.platform, product.region, product.edition].filter(Boolean).join(" · ")}</p>}
          {variants.length > 1 && <fieldset><legend>{t("Chọn phiên bản", "Choose variant")}</legend>
            <div className="row" style={{flexWrap: "wrap"}}>{variants.map(v => <button type="button" key={v.id}
              className="btn btn-secondary" aria-pressed={v.id === product.id}
              disabled={v.id === product.id || (!(stock[v.id] > 0) && !planOpen(v))} style={{opacity: v.id !== product.id && !(stock[v.id] > 0) && !planOpen(v) ? 0.5 : 1, outline: v.id === product.id ? "2px solid currentColor" : undefined}} onClick={() => navigate(`/products/${v.id}`)}>
              {[v.gameDetails?.system, v.platform, v.region, v.edition, vnd(v.price)].filter(Boolean).join(" · ")}
              {planOpen(v) ? ` · ${t("Đặt trước", "Preorder")}` : stock[v.id] === 0 ? ` · ${t("Hết hàng", "Sold out")}` : ""}
            </button>)}</div></fieldset>}
          {variants.length > 1 && <details className="edition-compare"><summary>{t('So sánh các phiên bản','Compare editions')}</summary>
            <div className="table-scroll"><table className="compare-table"><thead><tr><th>{t('Phiên bản','Edition')}</th><th>{t('Hệ máy / Nền tảng','System / Platform')}</th><th>{t('Khu vực','Region')}</th><th>{t('Giá','Price')}</th><th>{t('Tình trạng','Status')}</th><th>{t('Nội dung','Contents')}</th></tr></thead><tbody>
              {variants.map(v => <tr key={v.id} className={v.id === product.id ? "compare-current" : ""}>
                <td><strong>{v.edition || v.name}</strong></td>
                <td>{[v.gameDetails?.system, v.platform].filter(Boolean).join(" · ") || "—"}</td>
                <td>{v.region || "—"}</td>
                <td>{vnd(v.price)}{discountPercent(v) > 0 ? ` (-${discountPercent(v)}%)` : ""}</td>
                <td>{planOpen(v) ? t("Đặt trước", "Preorder") : stock[v.id] === undefined ? "—" : stock[v.id] > 0 ? t("Còn hàng", "In stock") : t("Hết hàng", "Sold out")}</td>
                <td style={{whiteSpace:"pre-wrap"}}>{v.gameDetails?.editionContents || "—"}</td>
              </tr>)}
            </tbody></table></div>
          </details>}
          <p role="status">{stockError ? t("Không thể kiểm tra tồn kho", "Stock check unavailable") : available === undefined ? t("Đang kiểm tra tồn kho...", "Checking stock...") : available > 0 ? t("Còn hàng", "In stock") : t("Hết hàng", "Sold out")}</p>
          <LicensePolicySummary policy={product.licensePolicy}/>
          {product.storeUrl && <p><a href={product.storeUrl} target="_blank" rel="noopener noreferrer">{t("Xem game chính thức", "Official game page")}</a></p>}

          {product.description && <p>{product.description}</p>}
          <p className="muted">{regionLabel(product.regionPolicy, t("vi", "en"))}</p>
          {product.gameDetails && <dl>{([['productType','Loại sản phẩm','Product type'],['genres','Thể loại','Genres'],['developer','Nhà phát triển','Developer'],['publisher','Nhà phát hành','Publisher'],['releaseDate','Ngày phát hành','Release date'],['languages','Ngôn ngữ','Languages'],['features','Tính năng','Features'],['players','Chế độ / số người chơi','Players'],['minimumRequirements','Cấu hình tối thiểu','Minimum requirements'],['recommendedRequirements','Cấu hình đề nghị','Recommended requirements'],['editionContents','Nội dung phiên bản','Edition contents']] as const).map(([key,vi,en]) => product.gameDetails?.[key] ? <div key={key}><dt>{t(vi,en)}</dt><dd style={{whiteSpace:'pre-wrap'}}>{product.gameDetails[key]}</dd></div> : null)}</dl>}
          {product.gameDetails?.trailerUrl && <p><a href={product.gameDetails.trailerUrl} target="_blank" rel="noopener noreferrer">{t("Xem trailer", "Watch trailer")}</a></p>}
          {product.gameDetails?.baseGameId && <p><button type="button" className="btn btn-secondary" onClick={() => navigate(`/products/${product.gameDetails!.baseGameId}`)}>{t('Xem game gốc (nếu còn bán)','View base game (if available)')}</button></p>}

          {product.warrantyDays != null && <p>{product.warrantyDays > 0 ? t(`Bảo hành ${product.warrantyDays} ngày`, `${product.warrantyDays}-day warranty`) : t("Không có bảo hành theo thời hạn", "No fixed-term warranty")}</p>}
          <p className="price" style={{ fontSize: 24 }}>
            {product.promotion && discountPercent(product) > 0 && <><del className="muted" style={{ marginRight: 8 }}>{vnd(product.promotion.basePrice)}</del><span className="badge-promo" style={{ marginRight: 8 }}>-{discountPercent(product)}%</span></>}
            {vnd(product.price)}
          </p>
          <div className="row" style={{ marginBottom: 12, alignItems: "center" }}>
            <button type="button" className="btn btn-secondary" aria-pressed={inWishlist} onClick={toggleWishlist}>
              {inWishlist ? t("★ Đã lưu yêu thích", "★ Saved to wishlist") : t("☆ Lưu yêu thích", "☆ Save to wishlist")}
            </button>
            {inWishlist && <span className="muted" style={{ fontSize: 12 }}>{t("Lưu trên trình duyệt này (chưa đồng bộ tài khoản)", "Saved on this browser (local only)")}</span>}
          </div>

          {!ready ? (
            <p className="muted">
              {t("Đang kiểm tra quyền truy cập...", "Checking permissions...")}
            </p>
          ) : canPurchase ? (
            <>
              <div className="purchase-actions">
                <div className="quantity-control">
                  <label htmlFor="purchase-quantity">{t("Số lượng", "Quantity")}</label>
                  <div className="quantity-stepper">
                    <button type="button" aria-label={t("Giảm số lượng", "Decrease quantity")} disabled={quantity <= 1}
                      onClick={() => setQuantity(n => Math.max(1, n - 1))}>−</button>
                    <input id="purchase-quantity" type="number" min={1} max={maxQuantity} step={1}
                      value={quantity}
                      onChange={e => setQuantity(Math.min(maxQuantity, Math.max(1, Math.trunc(Number(e.target.value) || 1))))} />
                    <button type="button" aria-label={t("Tăng số lượng", "Increase quantity")} disabled={quantity >= maxQuantity}
                      onClick={() => setQuantity(n => Math.min(maxQuantity, n + 1))}>+</button>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn purchase-btn"
                  disabled={(available ?? 0) < quantity}
                  onClick={buyNow}
                >
                  {t("Mua ngay", "Buy Now")}
                </button>

                <button
                  type="button"
                  className="btn btn-secondary purchase-btn"
                  disabled={(available ?? 0) < quantity}
                  onClick={addToCart}
                >
                  {t("Thêm vào giỏ", "Add to Cart")}
                </button>
              </div>

              {product.preorderPlan && planOpen(product) && <section className="card" style={{marginTop: 12}}>
                <strong>{t("Đặt trước", "Preorder")} · {vnd(product.preorderPlan.price)}</strong>
                <p>{t("Giao key dự kiến", "Expected delivery")}: {new Date(product.preorderPlan.deliveryAtUtc).toLocaleString()}</p>
                <p className="muted">{t("Giữ chỗ trước, xác nhận giá và thanh toán bằng ví trong lịch sử mua hàng.", "Reserve first, then review your price and pay by wallet in order history.")}</p>
                <label>{t("Số lượng đặt trước", "Preorder quantity")}<input type="number" min={1} max={Math.min(10,product.preorderPlan.quantityLimit)} value={preorderQuantity} onChange={e=>setPreorderQuantity(Math.min(10,product.preorderPlan!.quantityLimit,Math.max(1,Math.trunc(Number(e.target.value)||1))))}/></label>
                <button type="button" className="btn" onClick={() => navigate(`/checkout?productId=${encodeURIComponent(product.id)}&qty=${preorderQuantity}&preorder=1`)}>{t("Đặt trước", "Preorder")}</button>
              </section>}
              <div className="cart-added-slot" role="status">
                <div className="cart-added-inline" hidden={!addedNotice}>
                  {t("Đã thêm vào giỏ hàng.", "Added to cart.")}{" "}
                  <Link to="/cart">{t("Xem giỏ hàng →", "View cart →")}</Link>
                </div>
              </div>

              <div className="purchase-total" aria-live="polite">
                <strong>{t("Tổng thanh toán:", "Total:")} </strong>

                <span
                  className="price"
                  style={{ fontSize: 24 }}
                >
                  {vnd(total)}
                </span>
              </div>
            </>
          ) : (
            <p className="muted">
              {t(
                "Tài khoản nhân viên chỉ được xem thông tin sản phẩm.",
                "Staff accounts have view-only access to products.",
              )}
            </p>
          )}

          {error && (
            <div
              className="alert"
              style={{ marginTop: 16 }}
            >
              {error}
            </div>
          )}
        </div>
        </div>
      {product.steam && <section className="steam-details card">
        <h2>Thông tin game</h2>
        {!product.gameDetails?.genres && !!product.steam.genres.length && <p>{product.steam.genres.join(" · ")}</p>}
        {!product.gameDetails?.developer && !!product.steam.developers.length && <p>Nhà phát triển: {product.steam.developers.join(", ")}</p>}
        {!product.gameDetails?.publisher && !!product.steam.publishers.length && <p>Nhà phát hành: {product.steam.publishers.join(", ")}</p>}
        {!product.gameDetails?.releaseDate && product.steam.releaseDate && <p>Ngày phát hành: {product.steam.releaseDate}</p>}

        {!product.gameDetails?.trailerUrl && product.steam.trailerUrl && <video controls preload="none" src={product.steam.trailerUrl} />}
        {!!product.steam.screenshots.length && <><h2>{t("Hình ảnh trong game", "Screenshots")}</h2>
          <div className="gallery-preview"><a href={product.steam.screenshots[activeShot] ?? product.steam.screenshots[0]} target="_blank" rel="noopener noreferrer"><img src={product.steam.screenshots[activeShot] ?? product.steam.screenshots[0]} alt={`Screenshot ${activeShot + 1}`} loading="lazy"/></a></div>
          <div className="steam-gallery">{product.steam.screenshots.map((url,i)=><button key={i} type="button" className={`gallery-thumb${i === activeShot ? " active" : ""}`} onClick={() => setActiveShot(i)} aria-label={`Screenshot ${i+1}`}><img src={url} alt="" loading="lazy"/></button>)}</div>
        </>}
        {(product.steam.minimumRequirements || product.steam.recommendedRequirements) && <><h2>Cấu hình PC</h2><div className="steam-requirements">{product.steam.minimumRequirements && <div><h3>Tối thiểu</h3><p>{product.steam.minimumRequirements}</p></div>}{product.steam.recommendedRequirements && <div><h3>Khuyến nghị</h3><p>{product.steam.recommendedRequirements}</p></div>}</div></>}
      </section>}
      {related.length > 0 && <section className="featured-section" style={{ marginTop: 24 }}>
        <h2 className="section-heading">{t("Game liên quan", "Related Games")}</h2>
        <div className="featured-rail">{related.map(p => <ProductCard key={p.id} product={p} featured />)}</div>
      </section>}

        </>
      )}
    </div>
  );
}
