import type { PaymentMethod } from "../features/cart/coupons";
import type { Selection } from "../types/menu";

export interface OrderRequest {
  items: {
    id: string;
    selection?: Selection;
    unitPrice: number;
    quantity: number;
    addedAt: number;
  }[];
  coupon: string | null;
  method: PaymentMethod;
  /** The payable the customer saw; the order fails with 409 if it differs. */
  expectedPayable: number;
}


export type CouponResponse = { ok: true; code: string } | { ok: false; error: string };

export async function validateCoupon(
  code: string,
  subtotal: number,
): Promise<CouponResponse> {
  try {
    const res = await fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, subtotal }),
    });
    const data = (await res.json()) as { code?: string; error?: string };
    return res.ok && data.code
      ? { ok: true, code: data.code }
      : { ok: false, error: data.error ?? "Coupon not found" };
  } catch {
    return { ok: false, error: "Couldn't check the coupon. Try again." };
  }
}

export interface PlacedOrder {
  orderId: string;
  payable: number;
  unrounded: number;
  method: PaymentMethod;
  itemCount: number;
}

export type OrderResponse =
  | { status: "placed"; order: PlacedOrder }
  | { status: "price_changed"; payable: number }
  | { status: "error"; error: string };

export async function placeOrder(body: OrderRequest): Promise<OrderResponse> {
  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) return { status: "placed", order: data as PlacedOrder };
    if (data?.code === "price_changed")
      return { status: "price_changed", payable: data.payable as number };
    return { status: "error", error: data?.error ?? "Payment failed. Try again." };
  } catch {
    return { status: "error", error: "Couldn't reach the server. Try again." };
  }
}
