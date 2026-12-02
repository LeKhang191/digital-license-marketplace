import { api } from "./client";
import type { Order } from "./types";

export type PaymentMethod = "VNPAY" | "WALLET";

export interface CreateOrderItem {
  productId: string;
  quantity: number;
}

export const createOrder = (
  productId: string,
  quantity: number,
  paymentMethod: PaymentMethod = "VNPAY",
  activationCountry?: string,
  isPreorder = false,
) =>
  api<Order>("/orders", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ productId, quantity, paymentMethod, activationCountry, isPreorder }),
  });

export const createMultiOrder = (
  items: CreateOrderItem[],
  paymentMethod: PaymentMethod = "VNPAY",
  activationCountry?: string,
  expectedTotal?: number,
  voucherCode?: string,
) =>
  api<Order>("/orders", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ items, paymentMethod, activationCountry, expectedTotal, voucherCode }),
  });

export const listOrders = () => api<Order[]>("/orders", { auth: true });
export const getOrder = (id: string) => api<Order>(`/orders/${id}`, { auth: true });
export const payOrder = (id: string) =>
  api<Order>(`/orders/${id}/pay`, { method: "POST", auth: true });

export const cancelReservation = (id: string) =>
  api<Order>(`/orders/${id}/cancel-reservation`, { method: "POST", auth: true });

export const cancelPaidPreorder = (id: string) =>
  api<{status: string}>(`/orders/${id}/cancel-preorder`, { method: "POST", auth: true });
