/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Selection } from "../../types/menu";
import { serverNow } from "./serverClock";

export const HOLD_MS = 5 * 60 * 1000;
export const MAX_ITEM_QUANTITY = 10;
const STORAGE_KEY = "byb.cart.v1";

export interface CartItemOption {
  id: string;
  name: string;
  qty: number;
}

export interface CartItem {
  id: string;
  name: string;
  /** Short summary of the picked options. */
  description: string;
  unitPrice: number;
  quantity: number;
  currency: string;
  addedAt: number;
  image?: string;
  options?: CartItemOption[];
  selection?: Selection;
}

export type NewCartItem = Omit<CartItem, "id" | "addedAt">;

interface CartContextValue {
  items: CartItem[];
  count: number;
  subtotal: number;
  currency: string;
  /** When the oldest item's ingredient hold runs out, or null if empty. */
  holdExpiresAt: number | null;
  addItem: (item: NewCartItem) => void;
  /** Swap an item for its edited version; the new ingredients get a fresh hold. */
  replaceItem: (id: string, item: NewCartItem) => void;
  /** Put a removed item back where it was (undo). */
  restoreItem: (item: CartItem, index: number) => void;
  /** Start a new hold on an expired item. */
  rehold: (id: string) => void;
  setQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

const load = (): CartItem[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CartItem[]) : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* storage unavailable — cart stays in memory */
    }
  }, [items]);

  const addItem = useCallback<CartContextValue["addItem"]>((item) => {
    setItems((prev) => {
      // Same build again → bump quantity instead of a duplicate line.
      const match = prev.find(
        (i) =>
          i.description === item.description && i.unitPrice === item.unitPrice,
      );
      if (match) {
        return prev.map((i) =>
          i === match
            ? {
                ...i,
                quantity: Math.min(
                  MAX_ITEM_QUANTITY,
                  i.quantity + item.quantity,
                ),
              }
            : i,
        );
      }
      return [
        ...prev,
        { ...item, id: crypto.randomUUID(), addedAt: serverNow() },
      ];
    });
  }, []);

  const replaceItem = useCallback((id: string, item: NewCartItem) => {
    setItems((prev) =>
      prev.map((i) =>
        i.id === id ? { ...item, id, addedAt: serverNow() } : i,
      ),
    );
  }, []);

  const restoreItem = useCallback((item: CartItem, index: number) => {
    setItems((prev) =>
      prev.some((i) => i.id === item.id)
        ? prev
        : [...prev.slice(0, index), item, ...prev.slice(index)],
    );
  }, []);

  const rehold = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, addedAt: serverNow() } : i)),
    );
  }, []);

  const setQuantity = useCallback((id: string, quantity: number) => {
    setItems((prev) =>
      prev.map((i) =>
        i.id === id
          ? {
              ...i,
              quantity: Math.max(1, Math.min(MAX_ITEM_QUANTITY, quantity)),
            }
          : i,
      ),
    );
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(() => {
    const subtotal =
      Math.round(
        items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0) * 100,
      ) / 100;
    return {
      items,
      count: items.reduce((sum, i) => sum + i.quantity, 0),
      subtotal,
      currency: items[0]?.currency ?? "BDT",
      holdExpiresAt: items.length
        ? Math.min(...items.map((i) => i.addedAt)) + HOLD_MS
        : null,
      addItem,
      replaceItem,
      restoreItem,
      rehold,
      setQuantity,
      removeItem,
      clear,
    };
  }, [
    items,
    addItem,
    replaceItem,
    restoreItem,
    rehold,
    setQuantity,
    removeItem,
    clear,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
};

/** Live "m:ss" countdown to `until`; null when there is nothing to count. */
export const useCountdown = (until: number | null) => {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (until === null) return;
    const t = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(t);
  }, [until]);
  if (until === null) return null;
  const ms = Math.max(0, until - now);
  const s = Math.ceil(ms / 1000);
  return {
    ms,
    label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
  };
};
