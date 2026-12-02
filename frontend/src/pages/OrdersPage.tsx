import { countryName } from "./regionPolicy";

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { cancelPaidPreorder, cancelReservation, getOrder, listOrders, payOrder } from "../api/orders";
import { listProducts } from "../api/products";
import type { Order, Product } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { ReceiptDialog, buildOrderReceipt, type ReceiptData } from "../components/ReceiptDialog";
import { StatusBadge } from "../components/StatusBadge";
import { vnd } from "../components/format";
import { useLanguage } from "../i18n/LanguageContext";

export function OrdersPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const {
    ready,
    authenticated,
    isCustomer,
    login,
  } = useAuth();

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const payingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    setOrders(null);
    setError(null);

    if (!ready || !authenticated || !isCustomer)
      return;

    Promise.all([listOrders(), listProducts({ page: 1 }).catch(() => null)])
      .then(([data, prods]) => {
        if (!cancelled) {
          setOrders(data);
          if (prods) setProducts(prods.items);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });

    return () => {
      cancelled = true;
    };
  }, [ready, authenticated, isCustomer]);

  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? `Sản phẩm ${id.slice(0, 8)}`;

  async function repay(id: string) {
    if (!ready || !authenticated || !isCustomer || payingId || payingRef.current)
      return;

    payingRef.current = true;
    setPayingId(id);
    setError(null);

    try {
      const order = await payOrder(id);

      if (order.paymentMethod === "WALLET") {
        navigate(`/payment/result?orderId=${encodeURIComponent(order.id)}`);
        return;
      }

      if (!order.paymentUrl) {
        throw new Error(
          "Không nhận được liên kết thanh toán"
        );
      }

      window.location.href = order.paymentUrl;
      return;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể thanh toán đơn hàng."
      );
    }
    payingRef.current = false;
    setPayingId(null);
  }

  async function cancelPreorder(id: string, paid = false) {
    if (!ready || !authenticated || !isCustomer || payingRef.current) return;
    if (!window.confirm(paid ? t("Hủy đơn đặt trước và hoàn tiền về ví?", "Cancel preorder and refund to wallet?") : t("Hủy giữ chỗ đơn đặt trước này?", "Cancel this preorder reservation?"))) return;
    payingRef.current = true;
    setPayingId(id);
    setError(null);
    try {
      const updated = paid ? (await cancelPaidPreorder(id), await getOrder(id)) : await cancelReservation(id);
      setOrders(current => current?.map(order => order.id === id ? updated : order) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Không thể hủy giữ chỗ.", "Unable to cancel reservation."));
    } finally {
      payingRef.current = false;
      setPayingId(null);
    }
  }

  if (!ready) {
    return (
      <div className="container">
        <p className="muted">Đang tải...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="container">
        <p>
          Vui lòng đăng nhập để xem đơn hàng.
        </p>

        <button className="btn" onClick={login}>
          Đăng nhập
        </button>
      </div>
    );
  }

  if (!isCustomer) {
    return (
      <div className="container">
        <div className="alert">
          Bạn không có quyền truy cập trang này.
        </div>

        <Link
          to="/"
          className="btn btn-secondary"
          style={{ marginTop: 16 }}
        >
          ← Quay về cửa hàng
        </Link>
      </div>
    );
  }

  return (
    <div className="purchase-tab-content">
      <div className="product-back">
        <Link to="/" className="btn btn-secondary">
          {t("← Quay về cửa hàng", "← Back to Store")}
        </Link>
      </div>



      {error && (
        <div className="alert">{error}</div>
      )}

      {!orders && !error && (
        <p className="muted">Đang tải...</p>
      )}

      {orders && orders.length === 0 && (
        <p className="muted">
          Bạn chưa có đơn hàng nào.
        </p>
      )}

      <div
        className="grid"
        style={{ gridTemplateColumns: "1fr" }}
      >
        {orders?.map((o) => (
          <div className="card" key={o.id}>
            <div className="row">
              <strong>
                Đơn {o.id.slice(0, 8)}
              </strong>

              <StatusBadge status={o.status} />

              <span className="spacer" />

              <span className="price">
                {vnd(o.totalAmount)}
              </span>
            </div>

            <div className="muted">
              {o.items.length} sản phẩm ·{" "}
              {new Date(o.createdAtUtc)
                .toLocaleString("vi-VN")}
            </div>

            {o.items[0]?.activationCountry && <p className="muted">{t("Quốc gia kích hoạt", "Activation country")}: {countryName(o.items[0].activationCountry, t("vi", "en"))}</p>}

            {o.preorderDeliveryAtUtc && <p className="muted">{t("Ngày giao dự kiến", "Expected delivery")}: {new Date(o.preorderDeliveryAtUtc).toLocaleString()}</p>}
            {o.status === "PREORDER_RESERVED" && o.reservationExpiresAtUtc && <p className="muted">{t("Chưa thanh toán. Hết hạn giữ chỗ", "Unpaid. Reservation expires")}: {new Date(o.reservationExpiresAtUtc).toLocaleString()}</p>}
            {o.status === "PREORDER_PAYING" && <p className="muted">{t("Đang xác minh thanh toán. Nếu đã trừ tiền, không cần tạo đơn mới.", "Confirming payment. If debited, do not create a new order.")}</p>}
            {o.status === "PREORDER_PAID" && <p className="muted">{t("Đã thanh toán. Key sẽ được giao khi đến hạn; bảo hành bắt đầu khi giao key.", "Paid. Delivery is scheduled; warranty starts on delivery.")}</p>}
            {(o.status === "PENDING" || ((o.status === "PREORDER_RESERVED" || o.status === "PREORDER_PAYING") && o.preorderPaymentEnabled)) && (
              <button
                className="btn"
                style={{ marginTop: 12 }}
                disabled={payingId !== null}
                onClick={() => repay(o.id)}
              >
                {payingId === o.id
                  ? "Đang xử lý thanh toán..."
                  : o.status === "PREORDER_RESERVED" ? t("Thanh toán đặt trước", "Pay preorder") : "Thanh toán lại"}
              </button>
            )}

            {o.status === "PREORDER_PAID" && (
              <button type="button" className="btn btn-secondary" disabled={payingId !== null} onClick={() => cancelPreorder(o.id, true)}>
                {t("Hủy đặt trước và hoàn tiền", "Cancel preorder and refund")}
              </button>
            )}
            {o.status === "PREORDER_RESERVED" && (
              <button type="button" className="btn btn-secondary" style={{ marginTop: 12 }}
                disabled={payingId !== null} onClick={() => cancelPreorder(o.id)}>
                {t("Hủy giữ chỗ", "Cancel reservation")}
              </button>
            )}

            {o.status === "COMPLETED" && (
              <div className="supplier-actions" style={{ marginTop: 12 }}>
                <Link
                  className="btn"
                  to={`/my-licenses?orderId=${o.id}`}
                >
                  Xem License Key
                </Link>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReceipt(buildOrderReceipt(o, productName))}
                >
                  {t("Xem chi tiết thanh toán", "View payment details")}
                </button>
              </div>
            )}

            {(o.status === "PAID" || o.status === "PREORDER_PAID") && (
              <div style={{ marginTop: 12 }}>
                <p className="muted">
                  {o.status === "PREORDER_PAID" ? t("Đang chờ đến ngày giao key. Không cần thanh toán lại.", "Awaiting delivery. Do not pay again.") : t("Đã thanh toán. Đơn hàng đang được xử lý. Vui lòng không thanh toán lại.", "Paid. Your order is being processed. Do not pay again.")}
                </p>
                <div className="supplier-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setReceipt(buildOrderReceipt(o, productName))}
                  >
                    {t("Xem chi tiết thanh toán", "View payment details")}
                  </button>
                  {o.status === "PAID" && <Link
                    className="btn btn-secondary"
                    to={`/support?category=KEY_NOT_RECEIVED&orderId=${encodeURIComponent(o.id)}`}
                  >
                    Gửi phiếu hỗ trợ
                  </Link>}
                </div>
              </div>
            )}

            {(o.status === "REFUNDING" || o.status === "REFUNDED") && (
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReceipt(buildOrderReceipt(o, productName))}
                >
                  {t("Xem chi tiết thanh toán", "View payment details")}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
