export type AddState = "idle" | "loading" | "success";
export type PricingStatus = "syncing" | "ready" | "error";
export type HoldTone = "empty" | "normal" | "lastMinute" | "expired";

export type IngredientCounts = Record<string, number>;

export interface CartLine {
  id: string;
  options: Record<string, number>;
  qty: number;

  allocation: IngredientCounts;

  reservedAt: number;

  expiresAt: number;
  status: "active" | "expired";
}

export interface StockLevel {
  id: string;
  name: string;
  available: number;
}

export type PaymentMethod = "card" | "bkash" | "cash";
