import type { Menu } from "../types/menu";
import type { Promotions } from "../types/promotions";
import { apiRequest } from "./http";

/** Menu and promotions: everything the engines need comes from the API. */
export interface Catalog {
  menu: Menu;
  promotions: Promotions;
}

/** GET /api/menu */
export const getCatalog = () => apiRequest<Catalog>("/api/menu");
