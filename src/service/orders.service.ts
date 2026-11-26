import type { StoredOrder } from "../features/orders/engine";

export async function getOrders(): Promise<StoredOrder[]> {
  const res = await fetch("/api/orders");
  if (!res.ok) throw new Error("Failed to load orders");
  return res.json() as Promise<StoredOrder[]>;
}
