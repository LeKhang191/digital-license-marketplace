import { useEffect, useRef } from "react";
import type { Order } from "../api/types";
import { vnd } from "./format";

export interface ReceiptLine {
  label: string;
  value: string;
}

export interface ReceiptData {
  title: string;
  subtitle?: string;
  code: string;
  dateText: string;
  statusText: string;
  lines: ReceiptLine[];
  totalLabel: string;
  totalValue: string;
  note: string;
}

export function ReceiptDialog({
  receipt,
  onClose,
}: {
  receipt: ReceiptData | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (receipt && !dialog.open) dialog.showModal();
    else if (!receipt && dialog.open) dialog.close();
  }, [receipt]);

  return (
    <dialog
      ref={dialogRef}
      className="help-dialog receipt-dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {receipt && (
        <div className="dialog-content receipt-content">
          <button
            type="button"
            className="dialog-close no-print"
            aria-label="Đóng"
            onClick={onClose}
          >
            ×
          </button>

          <div className="receipt-header">
            <span className="receipt-brand">Digital License Marketplace</span>
            <h2>{receipt.title}</h2>
            {receipt.subtitle && <p className="muted">{receipt.subtitle}</p>}
          </div>

          <div className="receipt-meta">
            <div>
              <span className="muted">Mã tham chiếu</span>
              <code>{receipt.code}</code>
            </div>
            <div>
              <span className="muted">Thời gian</span>
              <strong>{receipt.dateText}</strong>
            </div>
            <div>
              <span className="muted">Trạng thái</span>
              <strong>{receipt.statusText}</strong>
            </div>
          </div>

          <dl className="receipt-lines">
            {receipt.lines.map((line) => (
              <div key={line.label} className="receipt-line">
                <dt className="muted">{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>

          <div className="receipt-total">
            <span>{receipt.totalLabel}</span>
            <strong>{receipt.totalValue}</strong>
          </div>

          <p className="muted receipt-note">{receipt.note}</p>

          <div className="receipt-actions no-print">
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>In chứng từ</button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

const ORDER_STATUS_TEXT: Record<Order["status"], string> = {
  PREORDER_PAYING: "Chờ xác nhận thanh toán",
  PREORDER_PAID: "Đã thanh toán, chờ giao key",
  PREORDER_RESERVED: "Đang giữ chỗ",
  PREORDER_EXPIRED: "Đã hết hạn giữ chỗ",
  PENDING: "Chờ thanh toán",
  PAID: "Đã thanh toán (đang cấp key)",
  COMPLETED: "Hoàn thành",
  REFUNDING: "Đang hoàn tiền",
  REFUNDED: "Đã hoàn tiền",
  CANCELED: "Đã hủy",
};

export function buildOrderReceipt(
  order: Order,
  productName: (id: string) => string,
): ReceiptData {
  const counts = new Map<string, { qty: number; subtotal: number }>();
  for (const item of order.items) {
    const cur = counts.get(item.productId) ?? { qty: 0, subtotal: 0 };
    cur.qty += 1;
    cur.subtotal += item.price;
    counts.set(item.productId, cur);
  }
  const lines: ReceiptLine[] = [
    { label: "Mã đơn hàng", value: order.id },
    ...Array.from(counts.entries()).map(([productId, info]) => ({
      label: `${productName(productId)} × ${info.qty}`,
      value: vnd(info.subtotal),
    })),
  ];
  const originalTotal = order.items.reduce((sum, item) => sum + (item.promotion?.basePrice ?? item.price), 0);
  if (originalTotal > order.totalAmount) lines.push({ label: "Tổng giá gốc", value: vnd(originalTotal) }, { label: "Chiết khấu", value: vnd(originalTotal - order.totalAmount) });
  if (order.taxRatePercent != null && order.taxAmount != null) {
    lines.push({ label: "Giá chưa thuế (mô phỏng)", value: vnd(order.totalAmount - order.taxAmount) }, { label: `Thuế đã gồm (${order.taxRatePercent}% · mô phỏng)`, value: vnd(order.taxAmount) });
  } else lines.push({ label: "Thuế", value: "Chưa cấu hình" });
  if (order.paidAtUtc) lines.push({ label: "Thời điểm thanh toán", value: new Date(order.paidAtUtc).toLocaleString("vi-VN") });
  if (order.refundedAmount != null) lines.push({ label: "Đã hoàn tiền", value: vnd(order.refundedAmount) });
  return {
    title: order.paidAtUtc ? "Chứng từ thanh toán" : "Chi tiết đơn hàng",
    code: order.id.slice(0, 8).toUpperCase(),
    dateText: new Date(order.createdAtUtc).toLocaleString("vi-VN"),
    statusText: ORDER_STATUS_TEXT[order.status] ?? order.status,
    lines,
    totalLabel: order.paidAtUtc ? "Tổng đã thanh toán ban đầu" : "Tổng đơn hàng",
    totalValue: vnd(order.totalAmount),
    note: "Chứng từ nội bộ, không phải hóa đơn điện tử hoặc hóa đơn thuế GTGT. Thuế nếu có chỉ là cấu hình mô phỏng.",
  };
}
