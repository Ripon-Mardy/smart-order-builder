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
import type { CartLine, StockLevel } from "../../types/cart";
import {
  addToCart,
  getCart,
  removeCartLine,
  updateCartLine,
  type CartItemInput,
} from "../../service/cart.service";
import { ApiError } from "../../service/http";
import { msUntil } from "./serverClock";

/**
 * The cart as the server sees it. Lines are reservations; the server owns
 * stock, holds and expiry. This context only mirrors the latest server
 * answer and exposes the calls that change it.
 */

interface CartContextValue {
  status: "loading" | "ready" | "error";
  lines: CartLine[];
  /** Lines still holding stock (by the server clock). */
  activeLines: CartLine[];
  stock: StockLevel[];
  /** Units across active lines, for the header badge. */
  count: number;
  /** Earliest hold deadline among active lines (server time), or null. */
  holdExpiresAt: number | null;
  refresh: () => Promise<void>;
  addLine: (idempotencyKey: string, item: CartItemInput) => Promise<CartLine>;
  editLine: (id: string, item: CartItemInput) => Promise<CartLine>;
  removeLine: (id: string) => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

/** A line counts as expired as soon as the server clock passes its deadline, even before the server says so. */
export const isLineActive = (line: CartLine) =>
  line.status === "active" && msUntil(line.expiresAt) > 0;

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<CartContextValue["status"]>("loading");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [stock, setStock] = useState<StockLevel[]>([]);
  // Bumped when a hold runs out, so derived "active" lists recompute.
  const [expiryTick, setExpiryTick] = useState(0);

  /** Reload lines and stock from the server. */
  const refresh = useCallback(
    () =>
      getCart().then(
        (cart) => {
          setLines(cart.lines);
          setStock(cart.stock);
          setStatus("ready");
        },
        () => setStatus("error"),
      ),
    [],
  );

  // First load; state is only set in the request's callbacks.
  useEffect(() => {
    let alive = true;
    getCart().then(
      (cart) => {
        if (!alive) return;
        setLines(cart.lines);
        setStock(cart.stock);
        setStatus("ready");
      },
      () => alive && setStatus("error"),
    );
    return () => {
      alive = false;
    };
  }, []);

  /** Keep the stock numbers from a refused call (409 carries fresh stock). */
  const keepStockFrom = (error: unknown) => {
    if (error instanceof ApiError && Array.isArray(error.body.stock)) {
      setStock(error.body.stock as StockLevel[]);
    }
  };

  /** Reserve a new line; the same key always maps to the same line on the server. */
  const addLine = useCallback(async (key: string, item: CartItemInput) => {
    try {
      const result = await addToCart(key, item);
      setLines((prev) => (prev.some((l) => l.id === result.line.id) ? prev : [...prev, result.line]));
      setStock(result.stock);
      return result.line;
    } catch (error) {
      keepStockFrom(error);
      throw error;
    }
  }, []);

  /** Swap a line for its edited version (one server call, net difference). */
  const editLine = useCallback(async (id: string, item: CartItemInput) => {
    try {
      const result = await updateCartLine(id, item);
      setLines((prev) => prev.map((l) => (l.id === id ? result.line : l)));
      setStock(result.stock);
      return result.line;
    } catch (error) {
      keepStockFrom(error);
      if (error instanceof ApiError && error.status === 410) void refresh(); // it expired: show that
      throw error;
    }
  }, [refresh]);

  /** Remove a line; its stock is freed on the server. */
  const removeLine = useCallback(async (id: string) => {
    const result = await removeCartLine(id);
    setLines((prev) => prev.filter((l) => l.id !== id));
    setStock(result.stock);
  }, []);

  // When the next hold runs out (server clock), reload so released stock shows up.
  useEffect(() => {
    const deadlines = lines.filter((l) => l.status === "active").map((l) => l.expiresAt);
    if (deadlines.length === 0) return;
    const timer = setTimeout(() => {
      setExpiryTick((n) => n + 1);
      void refresh();
    }, msUntil(Math.min(...deadlines)) + 50);
    return () => clearTimeout(timer);
  }, [lines, refresh]);

  const value = useMemo<CartContextValue>(() => {
    // expiryTick is read so this recomputes when a hold runs out.
    void expiryTick;
    const activeLines = lines.filter(isLineActive);
    return {
      status,
      lines,
      activeLines,
      stock,
      count: activeLines.reduce((sum, l) => sum + l.qty, 0),
      holdExpiresAt: activeLines.length ? Math.min(...activeLines.map((l) => l.expiresAt)) : null,
      refresh,
      addLine,
      editLine,
      removeLine,
    };
  }, [status, lines, stock, expiryTick, refresh, addLine, editLine, removeLine]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
};
