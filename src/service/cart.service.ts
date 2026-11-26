import type { CartLine, StockLevel } from "../types/cart";
import type { Selection } from "../types/menu";
import { apiRequest } from "./http";

/** What the builder sends for one cart line. */
export interface CartItemInput {
  options: Selection;
  qty: number;
}

interface CartResponse {
  lines: CartLine[];
  stock: StockLevel[];
}

interface LineResponse {
  line: CartLine;
  stock: StockLevel[];
}

/** GET /api/cart — lines (active and expired) plus current stock. */
export const getCart = () => apiRequest<CartResponse>("/api/cart");

/** GET /api/stock — availability per ingredient. */
export const getStock = () => apiRequest<{ ingredients: StockLevel[] }>("/api/stock");

/** POST /api/cart — reserve a new line. The key makes repeated clicks one item. */
export const addToCart = (idempotencyKey: string, item: CartItemInput) =>
  apiRequest<LineResponse>("/api/cart", { method: "POST", body: item, idempotencyKey });

/** PUT /api/cart/:id — swap the line's allocation for the edited one (refused if expired). */
export const updateCartLine = (id: string, item: CartItemInput) =>
  apiRequest<LineResponse>(`/api/cart/${encodeURIComponent(id)}`, { method: "PUT", body: item });

/** DELETE /api/cart/:id — remove a line and free what it held. */
export const removeCartLine = (id: string) =>
  apiRequest<{ removed: string; stock: StockLevel[] }>(`/api/cart/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
