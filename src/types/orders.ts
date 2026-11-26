import type { CartPrice, PricedLine } from "../features/engine/pricing";
import type { PaymentMethod } from "./cart";

export interface StoredOrder {
  id: string;

  createdAt: string;
  source: "seed" | "checkout";
  paymentMethod: PaymentMethod;
  currency: string;
  moneyUnit: "poisha";
  lines: PricedLine[];

  coupon: CartPrice["coupon"];
  totals: CartPrice["totals"];
  payableBDT: number;
}
