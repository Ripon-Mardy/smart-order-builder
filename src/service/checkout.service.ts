import type { CouponStatus } from "../features/engine/pricing";
import type { PaymentMethod } from "../types/cart";
import type { StoredOrder } from "../types/orders";
import { apiRequest } from "./http";

/** POST /api/coupons/validate — is this code usable on the current cart right now (server time)? */
export const checkCoupon = (code: string) =>
  apiRequest<{ coupon: CouponStatus | null }>("/api/coupons/validate", {
    method: "POST",
    body: { code },
  }).then((response) => response.coupon);

export interface PayRequest {
  paymentMethod: PaymentMethod;
  couponCode: string | null;
  /** Payable (poisha) the customer saw; the server answers 409 price_changed if it differs. */
  expectedPayable: number;
}

/** POST /api/checkout — one order from the active lines. The key makes a double click one order. */
export const payForCart = (idempotencyKey: string, request: PayRequest) =>
  apiRequest<{ order: StoredOrder }>("/api/checkout", {
    method: "POST",
    body: request,
    idempotencyKey,
  }).then((response) => response.order);
