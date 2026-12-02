import type { PreorderPlan } from "../api/types";

export function isPreorderOpen(plan: PreorderPlan | null | undefined, now = Date.now()): boolean {
  if (!plan?.reservationEnabled) return false;
  const opens = Date.parse(plan.opensAtUtc);
  const delivery = Date.parse(plan.deliveryAtUtc);
  return Number.isFinite(opens) && Number.isFinite(delivery) && opens <= now && now < delivery;
}
