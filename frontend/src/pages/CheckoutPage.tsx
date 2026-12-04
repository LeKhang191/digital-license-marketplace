import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createOrder, createMultiOrder, payOrder, type PaymentMethod } from "../api/orders";
import { getProduct } from "../api/products";
import { getMyWallet, type WalletBalance } from "../api/wallet";
import { useAuth } from "../auth/AuthProvider";
import { useCart, type CartItem } from "../cart/CartContext";
import { COUNTRY_CODES, countryName } from "./regionPolicy";
import { isPreorderOpen } from "./preorder";
import { vnd } from "../components/format";

export function CheckoutPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { ready, authenticated, isCustomer, login } = useAuth();
  const { items: cartItems, clearCart } = useCart();

  const buyNowId = params.get("productId") || "";
  const buyNowQty = Math.min(10, Math.max(1, Math.trunc(Number(params.get("qty")) || 1)));
  const isBuyNow = Boolean(buyNowId);
  const isPreorder = isBuyNow && params.get("preorder") === "1";
  const [deliveryAt, setDeliveryAt] = useState<string | null>(null);

  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [quotedCart, setQuotedCart] = useState<CartItem[] | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(isBuyNow);
  const [wallet, setWallet] = useState<WalletBalance | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [activationCountry, setActivationCountry] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("WALLET");
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherCode, setVoucherCode] = useState<string | undefined>();
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherItems, setVoucherItems] = useState<CartItem[] | null>(null);
  const [voucherBase, setVoucherBase] = useState(0);
  const [limited, setLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!buyNowId) {
      setLoadingProduct(false);
      setBuyNowItem(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setLoadingProduct(true);
    setBuyNowItem(null);
    setDeliveryAt(null);
    setError("");
    getProduct(buyNowId, undefined, controller.signal)
      .then((p) => {
        if (!cancelled) {
          if (isPreorder && !isPreorderOpen(p.preorderPlan)) {
            setError("Kế hoạch đặt trước không còn khả dụng.");
            return;
          }
          setLimited(!isPreorder && p.promotion?.quantityLimit != null);
          setDeliveryAt(isPreorder ? p.preorderPlan!.deliveryAtUtc : null);
          setBuyNowItem({
            productId: p.id,
            name: p.name,
            price: isPreorder ? p.preorderPlan!.price : p.price,
            image: p.steam?.posterImage || p.steam?.headerImage || undefined,
            quantity: buyNowQty,
          });
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || "Không tải được thông tin sản phẩm.");
      })
      .finally(() => {
        if (!cancelled) setLoadingProduct(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [buyNowId, buyNowQty, isPreorder]);

  useEffect(() => {
    if (isBuyNow) return;
    let cancelled = false;
    const controller = new AbortController();
    setQuotedCart(null);
    Promise.all(cartItems.map(async item => {
      const product = await getProduct(item.productId, undefined, controller.signal);
      return { item: { ...item, price: product.price }, limited: product.promotion?.quantityLimit != null };
    })).then(rows => { if (!cancelled) { setQuotedCart(rows.map(r => r.item)); setLimited(rows.some(r => r.limited)); } })
      .catch(() => { if (!cancelled) setError("Không thể cập nhật giá giỏ hàng. Vui lòng tải lại trang."); });
    return () => { cancelled = true; controller.abort(); };
  }, [isBuyNow, cartItems]);

  useEffect(() => {
    if (!ready || !authenticated || !isCustomer) {
      setWalletLoading(false);
      return;
    }
    let cancelled = false;
    setWalletLoading(true);
    setWallet(null);
    getMyWallet()
      .then((w) => {
        if (!cancelled) setWallet(w);
      })
      .catch(() => {
        if (!cancelled) setWallet(null);
      })
      .finally(() => {
        if (!cancelled) setWalletLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, authenticated, isCustomer]);

  const publicItems: CartItem[] = isBuyNow ? (buyNowItem ? [buyNowItem] : []) : (quotedCart ?? []);
  const items = voucherItems ?? publicItems;
  useEffect(() => {
    setVoucherCode(undefined); setVoucherItems(null); setVoucherInput("");
  }, [buyNowId, buyNowQty, isPreorder, cartItems]);
  useEffect(() => { if (limited || voucherCode) setMethod("WALLET"); }, [limited, voucherCode]);
  async function applyVoucher() {
    if (voucherBusy || busy || createdOrderId || isPreorder) return;
    const code = voucherInput.trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(code)) { setError("Mã giảm giá không hợp lệ."); return; }
    setVoucherBusy(true); setError("");
    try {
      const rows = await Promise.all(publicItems.map(async item => {
        const product = await getProduct(item.productId, code);
        return { item: { ...item, price: product.price }, applied: product.promotion?.isVoucher === true };
      }));
      if (!rows.some(row => row.applied)) throw new Error("Mã không áp dụng hoặc giá hiện tại tốt hơn.");
      setVoucherBase(publicItems.reduce((sum, item) => sum + item.price * item.quantity, 0));
      setVoucherItems(rows.map(row => row.item)); setVoucherCode(code); setMethod("WALLET");
    } catch (e) { setVoucherItems(null); setVoucherCode(undefined); setError(e instanceof Error ? e.message : "Không thể áp dụng mã."); }
    finally { setVoucherBusy(false); }
  }
  const totalCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalAmount = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const insufficientWallet = method === "WALLET" && wallet !== null && wallet.balance < totalAmount;

  const walletUnavailable = method === "WALLET" && (walletLoading || wallet === null);

  async function submitCheckout() {
    if (!activationCountry || busy || voucherBusy || submittingRef.current || createdOrderId || (!isPreorder && (walletUnavailable || insufficientWallet)) || !ready || !authenticated || !isCustomer || items.length === 0) return;
    if (totalCount > 20) {
      setError("Mỗi đơn hàng tối đa 20 key.");
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setError("");

    try {
      if (isPreorder) {
        const order = await createOrder(buyNowId, buyNowQty, "WALLET", activationCountry, true);
        setCreatedOrderId(order.id);
        navigate("/orders");
        return;
      }
      const payload = items.map((i) => ({ productId: i.productId, quantity: i.quantity }));
      const order = await createMultiOrder(payload, method, activationCountry || undefined, Math.round(totalAmount * 100) / 100, voucherCode);
      setCreatedOrderId(order.id);

      if (method === "WALLET") {
        const paid = await payOrder(order.id);
        if (!isBuyNow) clearCart();
        navigate(`/payment/result?orderId=${encodeURIComponent(paid.id)}`);
        return;
      }

      if (order.paymentUrl) {
        if (!isBuyNow) clearCart();
        window.location.href = order.paymentUrl;
        return;
      }
      setError("Không nhận được liên kết thanh toán VNPay.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể hoàn tất thanh toán.");
    }
    submittingRef.current = false;
    setBusy(false);
  }

  if (!ready || loadingProduct) {
    return (
      <div className="container">
        <p className="muted">Đang tải thông tin thanh toán...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="container">
        <div className="card">
          <h1>Thanh toán đơn hàng</h1>
          <p>Vui lòng đăng nhập bằng tài khoản khách hàng để tiếp tục thanh toán.</p>
          <button type="button" className="btn" style={{ marginTop: 12 }} onClick={login}>
            Đăng nhập
          </button>
        </div>
      </div>
    );
  }

  if (!isCustomer) {
    return (
      <div className="container">
        <div className="alert">Tài khoản nhân viên không thể mua hàng.</div>
        <Link to="/" className="btn btn-secondary" style={{ marginTop: 12 }}>
          ← Quay về cửa hàng
        </Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="product-back">
        <Link to={isBuyNow ? `/products/${buyNowId}` : "/cart"} className="btn btn-secondary">
          ← {isBuyNow ? "Quay lại sản phẩm" : "Quay lại giỏ hàng"}
        </Link>
      </div>

      <h1>{isPreorder ? "Xác nhận giữ chỗ" : "Xác nhận & Thanh toán"}</h1>

      {error && (
        <div className="alert" style={{ marginBottom: 16 }}>
          {error}
          {createdOrderId && (
            <p>Đơn hàng đã được tạo. <Link to="/orders">Mở lịch sử mua hàng để kiểm tra hoặc thanh toán lại</Link>, không tạo thêm đơn.</p>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <section className="card">
          <p className="muted">Không có sản phẩm nào để thanh toán.</p>
          <Link to="/" className="btn" style={{ marginTop: 12 }}>
            Về cửa hàng
          </Link>
        </section>
      ) : (
        <div className="checkout-layout">
          <div className="checkout-items">
            <section className="card">
              <h2>Thông tin đơn hàng</h2>{isPreorder && deliveryAt && <p>Giao key dự kiến: {new Date(deliveryAt).toLocaleString()}. Chưa trừ tiền khi giữ chỗ.</p>}
              <div className="receipt-lines" style={{ marginTop: 12 }}>
                {items.map((item) => (
                  <div className="receipt-line" key={item.productId}>
                    <div>
                      <strong>{item.name}</strong>
                      <div className="muted">
                        {item.quantity} × {vnd(item.price)}
                      </div>
                    </div>
                    <strong>{vnd(item.price * item.quantity)}</strong>
                  </div>
                ))}
              </div>
            </section>

            {!isPreorder && <section className="card" style={{ marginTop: 16 }}>
              <h2>Chọn phương thức thanh toán</h2>
              <div className="payment-methods">
                <label className={`payment-option${method === "WALLET" ? " selected" : ""}`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="WALLET"
                    checked={method === "WALLET"}
                    disabled={busy}
                    onChange={() => setMethod("WALLET")}
                  />
                  <div>
                    <strong>Ví DLM (Marketplace Balance)</strong>
                    <div className="muted">
                      Số dư khả dụng:{" "}
                      {walletLoading
                        ? "Đang tải..."
                        : wallet
                          ? vnd(wallet.balance)
                          : "Không tải được"}
                    </div>
                    {insufficientWallet && (
                      <div className="license-disabled">
                        Số dư ví không đủ.{" "}
                        <Link to="/account">Kiểm tra Ví &amp; Cài đặt</Link>
                      </div>
                    )}
                  </div>
                </label>

                <label className={`payment-option${method === "VNPAY" ? " selected" : ""}`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="VNPAY"
                    checked={method === "VNPAY"}
                    disabled={busy || limited || Boolean(voucherCode)}
                    onChange={() => setMethod("VNPAY")}
                  />
                  <div>
                    <strong>VNPay Sandbox</strong>
                    <div className="muted">
                      Chuyển sang cổng thanh toán VNPay để xác nhận giao dịch.
                    </div>
                  </div>
                </label>
              </div>
            </section>}
          </div>

          <aside className="card checkout-summary">
            <h2>Tổng kết thanh toán</h2>
            {!isPreorder && <div>
              <label>Mã giảm giá<input maxLength={32} value={voucherInput} disabled={busy || voucherBusy || !!createdOrderId || !!voucherCode} onChange={e => setVoucherInput(e.target.value)} /></label>
              {voucherCode ? <button type="button" className="btn btn-secondary" disabled={busy || !!createdOrderId} onClick={() => { setVoucherCode(undefined); setVoucherItems(null); setVoucherInput(""); }}>Bỏ mã</button> : <button type="button" className="btn btn-secondary" disabled={busy || voucherBusy || !!createdOrderId || !voucherInput.trim()} onClick={() => void applyVoucher()}>Áp dụng</button>}
              {voucherCode && <p>Đã áp dụng mã · Giảm thêm {vnd(Math.max(0, voucherBase - totalAmount))}</p>}
              {(limited || voucherCode) && <p className="muted">Ưu đãi có hạn mức chỉ hỗ trợ Ví DLM. Lượt mua được xác nhận khi tạo đơn.</p>}
            </div>}
            <label>Quốc gia kích hoạt<select value={activationCountry} disabled={busy || !!createdOrderId} onChange={e=>setActivationCountry(e.target.value)}><option value="">Chọn quốc gia</option>{COUNTRY_CODES.map(c=><option key={c} value={c}>{countryName(c)} ({c})</option>)}</select></label>
            <p className="muted">Chọn nơi bạn sẽ kích hoạt game. Chính sách chưa xác minh không bảo đảm key dùng được ở mọi quốc gia.</p>
            <div className="receipt-lines" style={{ marginTop: 10 }}>
              <div className="receipt-line">
                <span className="muted">Số lượng key</span>
                <strong>{totalCount}</strong>
              </div>
              <div className="receipt-line">
                <span className="muted">Phương thức</span>
                <strong>{isPreorder || method === "WALLET" ? "Ví DLM" : "VNPay Sandbox"}</strong>
              </div>
              {!isPreorder && method === "WALLET" && wallet && (
                <div className="receipt-line">
                  <span className="muted">Số dư sau thanh toán</span>
                  <strong>{vnd(wallet.balance - totalAmount)}</strong>
                </div>
              )}
            </div>

            <div className="receipt-total">
              <span>{isPreorder ? "Giá đặt trước" : "Tổng thanh toán"}</span>
              <strong className="price">{vnd(totalAmount)}</strong>
            </div>

            <button
              type="button"
              className="btn"
              style={{ width: "100%", marginTop: 16 }}
              disabled={!activationCountry || busy || voucherBusy || !!createdOrderId || totalCount > 20 || (!isPreorder && (insufficientWallet || walletUnavailable))}
              onClick={() => void submitCheckout()}
            >
              {isPreorder ? (busy ? "Đang giữ chỗ..." : "Xác nhận giữ chỗ") : busy
                ? "Đang xử lý thanh toán..."
                : method === "WALLET"
                  ? "Thanh toán bằng Ví DLM"
                  : "Tiếp tục tới VNPay"}
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
