import type { CartLine, StockLevel } from "../types/cart";
import type { Selection } from "../types/menu";
import { apiRequest } from "./http";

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

export const getCart = () => apiRequest<CartResponse>("/api/cart");

export const getStock = () =>
  apiRequest<{ ingredients: StockLevel[] }>("/api/stock");

export const addToCart = (idempotencyKey: string, item: CartItemInput) =>
  apiRequest<LineResponse>("/api/cart", {
    method: "POST",
    body: item,
    idempotencyKey,
  });

export const updateCartLine = (id: string, item: CartItemInput) =>
  apiRequest<LineResponse>(`/api/cart/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: item,
  });

export const removeCartLine = (id: string) =>
  apiRequest<{ removed: string; stock: StockLevel[] }>(
    `/api/cart/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
