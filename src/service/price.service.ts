import type { CartInput, CartPrice } from "../features/engine/pricing";
import { apiRequest } from "./http";

/** POST /api/price — the server prices a cart (used by the live price preview). */
export const fetchPrice = (cart: CartInput, signal?: AbortSignal) =>
  apiRequest<{ price: CartPrice }>("/api/price", { method: "POST", body: cart, signal }).then(
    (response) => response.price,
  );
