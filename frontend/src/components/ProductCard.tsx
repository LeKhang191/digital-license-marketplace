import { useState } from "react";
import { Link } from "react-router-dom";
import type { Product } from "../api/types";
import { useLanguage } from "../i18n/LanguageContext";
import { isPreorderOpen } from "../pages/preorder";
import { discountPercent } from "../pages/storefrontFilters";
import { vnd } from "./format";

export function ProductArtwork({product, poster = false}: {product: Product; poster?: boolean}) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = (poster ? [product.steam?.posterImage, product.steam?.headerImage] : [product.steam?.headerImage]).find((url): url is string => !!url && !failed.includes(url));
  const hue = [...product.name].reduce((n,c)=>n+c.charCodeAt(0),0)%360;
  return <div className="product-art" style={{background:`radial-gradient(ellipse at 75% 15%, hsl(${hue} 48% 38%), transparent 65%), linear-gradient(145deg, hsl(${hue} 30% 23%), #101014 85%)`}} aria-hidden="true">{src && <img className="steam-art" src={src} alt="" loading="lazy" onError={()=>setFailed(old=>[...old,src])}/>}<span className="art-orbit"/><span className="art-initial">{product.name.slice(0,2).toUpperCase()}</span><small>{product.category}</small></div>;
}
export function ProductCard({ product, featured = false, available }: { product: Product; featured?: boolean; available?: number }) {
  const { t } = useLanguage();
  const pct = discountPercent(product);
  const preorder = isPreorderOpen(product.preorderPlan);
  const meta = [product.gameDetails?.system, product.platform || (product.steam ? "Steam" : product.category), product.region].filter(Boolean).join(" · ");
  const soldOut = available === 0 && !preorder;
  return <Link className={`store-product ${featured ? "featured-product" : "compact-product"}`} to={`/products/${product.id}`}>
    <ProductArtwork product={product} poster/>
    <div className="product-copy">
      <div className="product-badges">
        {pct > 0 && <span className="badge-promo">-{pct}%</span>}
        {product.promotion?.quantityLimit != null && pct > 0 && <span className="badge-flash">Flash</span>}
        {preorder && <span className="badge-preorder">{t("Đặt trước", "Preorder")}</span>}
        {soldOut && <span className="badge-soldout">{t("Hết hàng", "Sold out")}</span>}
      </div>
      <h3>{product.name}</h3>
      <p>{meta}</p>
      {product.promotion && pct > 0 && <del>{vnd(product.promotion.basePrice)}</del>}
      <strong className="price">{vnd(product.price)}</strong>
      {!featured && <span className="product-arrow" aria-hidden="true">↗</span>}
    </div>
  </Link>;
}
