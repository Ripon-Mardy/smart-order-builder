import type { Ingredient } from "../../types/menu";

// Fixture: starting stock per ingredient, shared by every cart line and the
// item being built. Options without ingredients are unlimited.
export const inventory: Ingredient[] = [
  { id: "egg", name: "egg", stock: 10 },
  { id: "cheese", name: "cheese", stock: 4 },
  { id: "croissant", name: "croissant", stock: 2 },
  { id: "paratha", name: "paratha", stock: 10 },
  { id: "toast", name: "toast", stock: 19 },
];
