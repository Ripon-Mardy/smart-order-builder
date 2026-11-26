import type { Menu, MenuGroup, Selection } from "../../types/menu";
import type { CartLine, StockLevel } from "../../types/cart";
import type { IngredientCounts } from "../engine/stock";

/** How a cart line is shown: a name, an illustration and option chips. */
export interface ItemDescription {
  name: string;
  image: string | null;
  chips: { id: string; name: string; qty: number }[];
}

/** A single-choice group (pick exactly one), e.g. the bread. Decided by shape, not by id. */
export const isSingleChoice = (group: MenuGroup) => group.min === 1 && group.max === 1;

/** A group of on/off toggles (at most one of each), e.g. sauces. */
export const isToggleGroup = (group: MenuGroup) => group.maxPerOption === 1;

/**
 * Name the item after its single-choice pick ("Toast breakfast"), use that
 * pick's image, and show every other option as a chip.
 */
export const describeItem = (options: Selection, menu: Menu): ItemDescription => {
  const picked = (id: string) => (options[id] ?? 0) > 0;
  const headline = menu.groups
    .filter(isSingleChoice)
    .flatMap((g) => g.options)
    .find((o) => picked(o.id));
  const chips = menu.groups
    .flatMap((g) => g.options)
    .filter((o) => picked(o.id) && o.id !== headline?.id)
    .map((o) => ({ id: o.id, name: o.name, qty: options[o.id] }));
  return {
    name: headline ? `${headline.name} breakfast` : menu.name,
    image: headline?.image ?? null,
    chips,
  };
};

/**
 * Stock the builder may use: what's available now plus, while editing an
 * active line, that line's own allocation (it never competes with itself).
 */
export const availableForBuilder = (
  stock: StockLevel[],
  editing: CartLine | null,
  editingIsActive: boolean,
): IngredientCounts => {
  const available: IngredientCounts = Object.fromEntries(stock.map((s) => [s.id, s.available]));
  if (!editing || !editingIsActive) return available;
  for (const [id, units] of Object.entries(editing.allocation)) {
    available[id] = (available[id] ?? 0) + units;
  }
  return available;
};
