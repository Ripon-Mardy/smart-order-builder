import type { Ingredient, Menu, MenuOption, Selection } from "../../types/menu";

/**
 * Ingredient stock. Options consume ingredients; stock is per ingredient and
 * shared by every cart line and the item being built. Pure functions only.
 */

/** Ingredient id → units. */
export type IngredientCounts = Record<string, number>;

export interface Shortage {
  ingredientId: string;
  name: string;
  /** How many units are missing. */
  short: number;
}

/** All options of the menu, for id lookups. */
const allOptions = (menu: Menu): MenuOption[] => menu.groups.flatMap((g) => g.options);

/** Ingredients one item needs: Σ option ingredients × option qty × item qty. */
export const ingredientsFor = (options: Selection, qty: number, menu: Menu): IngredientCounts => {
  const needed: IngredientCounts = {};
  for (const option of allOptions(menu)) {
    const optionQty = options[option.id] ?? 0;
    if (optionQty <= 0 || !option.ingredients) continue;
    for (const [ingredientId, perUnit] of Object.entries(option.ingredients)) {
      needed[ingredientId] = (needed[ingredientId] ?? 0) + perUnit * optionQty * qty;
    }
  }
  return needed;
};

/** a + b per ingredient — e.g. summing what every cart line holds. */
export const addCounts = (a: IngredientCounts, b: IngredientCounts): IngredientCounts => {
  const sum: IngredientCounts = { ...a };
  for (const [id, units] of Object.entries(b)) sum[id] = (sum[id] ?? 0) + units;
  return sum;
};

/** a − b per ingredient — e.g. stock minus what is held. */
export const subtractCounts = (a: IngredientCounts, b: IngredientCounts): IngredientCounts => {
  const rest: IngredientCounts = { ...a };
  for (const [id, units] of Object.entries(b)) rest[id] = (rest[id] ?? 0) - units;
  return rest;
};

/** Ingredient list → { id: stock } map. */
export const stockCounts = (ingredients: Ingredient[]): IngredientCounts =>
  Object.fromEntries(ingredients.map((i) => [i.id, i.stock]));

/**
 * Every ingredient where `needed` is more than `available`, with the exact
 * shortfall. Edits pass `available` that already includes the line's own
 * allocation, so the line never competes with itself.
 */
export const findShortages = (
  needed: IngredientCounts,
  available: IngredientCounts,
  ingredients: Pick<Ingredient, "id" | "name">[],
): Shortage[] =>
  ingredients
    .map((ing) => ({
      ingredientId: ing.id,
      name: ing.name,
      short: (needed[ing.id] ?? 0) - (available[ing.id] ?? 0),
    }))
    .filter((s) => s.short > 0);

/** "Short: 2 egg, 2 cheese" — the message shown when stock blocks an item. */
export const formatShortages = (shortages: Shortage[]): string =>
  `Short: ${shortages.map((s) => `${s.short} ${s.name}`).join(", ")}`;

/**
 * How many more units of `option` fit right now, given what the item being
 * built already needs. `available` is stock minus every other hold (plus the
 * line's own allocation while editing). Infinity = no ingredients, unlimited.
 */
export const remainingUnits = (
  option: MenuOption,
  current: Selection,
  qty: number,
  available: IngredientCounts,
  menu: Menu,
): number => {
  if (!option.ingredients || Object.keys(option.ingredients).length === 0) return Infinity;
  const usedByBuild = ingredientsFor(current, qty, menu);
  let fits = Infinity;
  for (const [ingredientId, perUnit] of Object.entries(option.ingredients)) {
    const free = (available[ingredientId] ?? 0) - (usedByBuild[ingredientId] ?? 0);
    fits = Math.min(fits, Math.floor(free / (perUnit * qty)));
  }
  return Math.max(0, fits);
};

/** Most copies of one item that the available stock allows, and which ingredient limits it. */
export const maxCopies = (
  options: Selection,
  available: IngredientCounts,
  menu: Menu,
): { copies: number; limitedBy: string | null } => {
  const perItem = ingredientsFor(options, 1, menu);
  let copies = Infinity;
  let limitedBy: string | null = null;
  for (const [ingredientId, units] of Object.entries(perItem)) {
    const fits = Math.floor((available[ingredientId] ?? 0) / units);
    if (fits < copies) {
      copies = fits;
      limitedBy = ingredientId;
    }
  }
  return { copies, limitedBy };
};
