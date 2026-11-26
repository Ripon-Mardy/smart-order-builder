import type { Menu, MenuGroup, Selection } from "../../types/menu";
import type { CartLine, StockLevel } from "../../types/cart";
import type { IngredientCounts } from "../engine/stock";

export interface ItemDescription {
  name: string;
  image: string | null;
  chips: { id: string; name: string; qty: number }[];
}

export const isSingleChoice = (group: MenuGroup) =>
  group.min === 1 && group.max === 1;

export const isToggleGroup = (group: MenuGroup) => group.maxPerOption === 1;

export const describeItem = (
  options: Selection,
  menu: Menu,
): ItemDescription => {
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

export const availableForBuilder = (
  stock: StockLevel[],
  editing: CartLine | null,
  editingIsActive: boolean,
): IngredientCounts => {
  const available: IngredientCounts = Object.fromEntries(
    stock.map((s) => [s.id, s.available]),
  );
  if (!editing || !editingIsActive) return available;
  for (const [id, units] of Object.entries(editing.allocation)) {
    available[id] = (available[id] ?? 0) + units;
  }
  return available;
};
