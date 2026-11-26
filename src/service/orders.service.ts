import type { StoredOrder } from "../types/orders";
import { apiRequest } from "./http";

/** GET /api/orders — every stored order (seed + checkout), read fresh each time. */
export const getOrders = () =>
  apiRequest<{ orders: StoredOrder[] }>("/api/orders").then((response) => response.orders);
