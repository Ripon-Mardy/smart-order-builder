import type { StoredOrder } from "../types/orders";
import { apiRequest } from "./http";

export const getOrders = () =>
  apiRequest<{ orders: StoredOrder[] }>("/api/orders").then(
    (response) => response.orders,
  );
