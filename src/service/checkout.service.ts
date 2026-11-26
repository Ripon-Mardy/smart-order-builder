import type { CouponStatus } from "../features/engine/pricing";
import type { PaymentMethod } from "../types/cart";
import type { StoredOrder } from "../types/orders";
import { apiRequest } from "./http";

export const checkCoupon = (code: string) =>
  apiRequest<{ coupon: CouponStatus | null }>("/api/coupons/validate", {
    method: "POST",
    body: { code },
  }).then((response) => response.coupon);

export interface PayRequest {
  paymentMethod: PaymentMethod;
  couponCode: string | null;

  expectedPayable: number;
}

export const payForCart = (idempotencyKey: string, request: PayRequest) =>
  apiRequest<{ order: StoredOrder }>("/api/checkout", {
    method: "POST",
    body: request,
    idempotencyKey,
  }).then((response) => response.order);
