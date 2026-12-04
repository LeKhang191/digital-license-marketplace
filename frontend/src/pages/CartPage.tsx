import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getVariantAvailability } from "../api/licenses";
import { getProduct } from "../api/products";
import type { Product } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { useCart } from "../cart/CartContext";
import { vnd } from "../components/format";
import { useLanguage } from "../i18n/LanguageContext";

export function CartPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { ready, authenticated, isCustomer } = useAuth();
  const { items, totalCount, updateQuantity, removeItem, clearCart } = useCart();
  const [live, setLive] = useState<Record<string, Product>>({});
  const [stock, setStock] = useState<Record<string, number> | null>(null);
  const [verifiedItems, setVerifiedItems] = useState<typeof items | null>(null);
  const [checkError, setCheckError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setVerifiedItems(null); setCheckError(false); setStock(null); setLive({});
    if (!items.length) return;
    let cancelled = false;
    const controller = new AbortController();
    const ids = items.map(i => i.productId);
    Promise.all([Promise.all(ids.map(id => getProduct(id, undefined, controller.signal))), getVariantAvailability(ids, controller.signal)])
      .then(([products, counts]) => {
        if (cancelled) return;
        if (ids.some(id => !Object.prototype.hasOwnProperty.call(counts, id))) throw new Error("Incomplete stock response");
        setLive(Object.fromEntries(products.map(p => [p.id, p])));
        setStock(counts); setVerifiedItems(items);
      }).catch(() => { if (!cancelled) setCheckError(true); });
    return () => { cancelled = true; controller.abort(); };
  }, [items, revision]);

  const verified = verifiedItems === items && stock !== null && items.every(i => !!live[i.productId]);

  const itemPrice = (id: string, fallback: number) => live[id]?.price ?? fallback;
  const liveTotal = items.reduce((sum, i) => sum + itemPrice(i.productId, i.price) * i.quantity, 0);
  const priceChanged = items.some(i => live[i.productId] && live[i.productId].price !== i.price);
  const hasUnavailable = items.some(i => (live[i.productId] && !live[i.productId].isActive) || (stock !== null && (stock[i.productId] ?? 0) < i.quantity));
  const overLimit = totalCount > 20;
  if (!ready) return <div className="container"><p role="status">{t("Đang kiểm tra tài khoản...", "Checking account...")}</p></div>;
  if (authenticated && !isCustomer) return <div className="container"><div className="alert">{t("Tài khoản nhân viên không thể sử dụng giỏ hàng.", "Staff accounts cannot use the cart.")}</div><Link to="/">{t("Quay về cửa hàng", "Back to store")}</Link></div>;

  return (
    <div className="container">
      <div className="product-back">
        <Link to="/" className="btn btn-secondary">
          {t("← Tiếp tục mua sắm", "← Continue Shopping")}
        </Link>
      </div>

      <h1>{t("Giỏ hàng", "Shopping Cart")}</h1>

      {items.length === 0 ? (
        <section className="card">
          <p className="muted">Giỏ hàng của bạn đang trống.</p>
          <p style={{ marginTop: 12 }}>
            <Link to="/" className="btn">
              Khám phá cửa hàng
            </Link>
          </p>
        </section>
      ) : (
        <div className="checkout-layout">
          <div className="checkout-items">
            {items.map((item) => (
              <div className="card cart-item" key={item.productId}>
                {item.image && (
                  <img src={item.image} alt="" className="cart-thumb" loading="lazy" />
                )}
                <div className="cart-info">
                  <Link to={`/products/${item.productId}`}>
                    <strong>{live[item.productId]?.name ?? item.name}</strong>
                  </Link>
                  <div className="muted">
                    {live[item.productId]?.promotion && live[item.productId].promotion!.basePrice > itemPrice(item.productId, item.price) && (
                      <del style={{ marginRight: 6 }}>{vnd(live[item.productId].promotion!.basePrice)}</del>
                    )}
                    {vnd(itemPrice(item.productId, item.price))} / key
                    {live[item.productId] && live[item.productId].price !== item.price && (
                      <span className="muted"> ({t("đã cập nhật từ", "updated from")} {vnd(item.price)})</span>
                    )}
                  </div>
                  {live[item.productId] && !live[item.productId].isActive && (
                    <div className="alert" style={{ marginTop: 6 }}>{t("Sản phẩm hiện ngừng bán.", "Product is no longer available.")}</div>
                  )}
                  {stock !== null && (stock[item.productId] ?? 0) < item.quantity && (
                    <div className="alert" style={{ marginTop: 6 }}>{t(`Chỉ còn ${stock[item.productId] ?? 0} key trong kho.`, `Only ${stock[item.productId] ?? 0} keys in stock.`)}</div>
                  )}
                </div>
                <div className="quantity-stepper">
                  <button
                    type="button"
                    aria-label={`Giảm số lượng ${item.name}`}
                    disabled={item.quantity <= 1}
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={item.quantity}
                    aria-label={`Số lượng ${item.name}`}
                    onChange={(e) =>
                      updateQuantity(item.productId, Number(e.target.value) || 1)
                    }
                  />
                  <button
                    type="button"
                    aria-label={`Tăng số lượng ${item.name}`}
                    disabled={item.quantity >= 10}
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <div className="cart-subtotal">
                  <strong>{vnd(itemPrice(item.productId, item.price) * item.quantity)}</strong>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => removeItem(item.productId)}
                  >
                    {t("Xóa", "Remove")}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <aside className="card checkout-summary">
            <h2>{t("Tóm tắt giỏ hàng", "Cart Summary")}</h2>
            <div className="receipt-lines">
              <div className="receipt-line">
                <span className="muted">{t("Tổng số lượng key", "Total keys")}</span>
                <strong>{totalCount}</strong>
              </div>
              <div className="receipt-line">
                <span className="muted">{t("Tạm tính", "Subtotal")}</span>
                <strong>{vnd(liveTotal)}</strong>
              </div>
            </div>

            {!verified && <div className="alert" role="status" style={{ marginTop: 12 }}>
              {checkError ? t("Không xác minh được giá hoặc tồn kho (có thể game đã ngừng bán). Giá tạm tính chưa được xác nhận.", "Could not verify price or stock (a game may be unavailable). Subtotal is unconfirmed.") : t("Đang xác minh giá và tồn kho...", "Verifying price and stock...")}
              {checkError && <button type="button" className="btn btn-secondary" onClick={() => { setCheckError(false); setVerifiedItems(null); setRevision(n => n + 1); }}>{t("Thử lại", "Retry")}</button>}
            </div>}
            {priceChanged && (
              <div className="alert" style={{ marginTop: 12 }}>
                {t("Giá một số sản phẩm vừa thay đổi theo cửa hàng; thanh toán sẽ dùng giá mới nhất từ hệ thống.", "Some product prices changed; checkout uses the latest server prices.")}
              </div>
            )}

            {overLimit && (
              <div className="alert" style={{ marginTop: 12 }}>
                {t("Mỗi đơn hàng chỉ hỗ trợ tối đa 20 key. Vui lòng giảm bớt số lượng.", "Maximum 20 keys per order. Please reduce quantity.")}
              </div>
            )}

            {!ready ? (
              <p className="muted" style={{ marginTop: 14 }}>{t("Đang kiểm tra tài khoản...", "Checking account...")}</p>
            ) : !authenticated ? (
              <button
                type="button"
                className="btn"
                style={{ width: "100%", marginTop: 16 }}
                disabled={!verified || overLimit || hasUnavailable}
                onClick={() => navigate("/checkout")}
              >
                {t("Đăng nhập để thanh toán", "Sign in to Checkout")}
              </button>
            ) : !isCustomer ? (
              <p className="muted" style={{ marginTop: 14 }}>
                {t("Tài khoản nhân viên không thể thực hiện mua hàng.", "Staff accounts cannot make purchases.")}
              </p>
            ) : (
              <button
                type="button"
                className="btn"
                style={{ width: "100%", marginTop: 16 }}
                disabled={!verified || overLimit || hasUnavailable}
                onClick={() => navigate("/checkout")}
              >
                {t("Tiến hành thanh toán", "Proceed to Checkout")}
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: "100%", marginTop: 10 }}
              onClick={clearCart}
            >
              {t("Xóa toàn bộ giỏ hàng", "Clear cart")}
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
