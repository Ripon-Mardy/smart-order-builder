import type { Menu } from "../types/menu";
import type { Promotions } from "../types/promotions";
import { apiRequest } from "./http";

export interface Catalog {
  menu: Menu;
  promotions: Promotions;
}

export const getCatalog = () => apiRequest<Catalog>("/api/menu");
