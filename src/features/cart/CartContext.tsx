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

interface CartContextValue {
  status: "loading" | "ready" | "error";
  lines: CartLine[];

  activeLines: CartLine[];
  stock: StockLevel[];

  count: number;

  holdExpiresAt: number | null;
  refresh: () => Promise<void>;
  addLine: (idempotencyKey: string, item: CartItemInput) => Promise<CartLine>;
  editLine: (id: string, item: CartItemInput) => Promise<CartLine>;
  removeLine: (id: string) => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export const isLineActive = (line: CartLine) =>
  line.status === "active" && msUntil(line.expiresAt) > 0;

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<CartContextValue["status"]>("loading");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [stock, setStock] = useState<StockLevel[]>([]);

  const [expiryTick, setExpiryTick] = useState(0);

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

  const keepStockFrom = (error: unknown) => {
    if (error instanceof ApiError && Array.isArray(error.body.stock)) {
      setStock(error.body.stock as StockLevel[]);
    }
  };

  const addLine = useCallback(async (key: string, item: CartItemInput) => {
    try {
      const result = await addToCart(key, item);
      setLines((prev) =>
        prev.some((l) => l.id === result.line.id)
          ? prev
          : [...prev, result.line],
      );
      setStock(result.stock);
      return result.line;
    } catch (error) {
      keepStockFrom(error);
      throw error;
    }
  }, []);

  const editLine = useCallback(
    async (id: string, item: CartItemInput) => {
      try {
        const result = await updateCartLine(id, item);
        setLines((prev) => prev.map((l) => (l.id === id ? result.line : l)));
        setStock(result.stock);
        return result.line;
      } catch (error) {
        keepStockFrom(error);
        if (error instanceof ApiError && error.status === 410) void refresh();
        throw error;
      }
    },
    [refresh],
  );

  const removeLine = useCallback(async (id: string) => {
    const result = await removeCartLine(id);
    setLines((prev) => prev.filter((l) => l.id !== id));
    setStock(result.stock);
  }, []);

  useEffect(() => {
    const deadlines = lines
      .filter((l) => l.status === "active")
      .map((l) => l.expiresAt);
    if (deadlines.length === 0) return;
    const timer = setTimeout(
      () => {
        setExpiryTick((n) => n + 1);
        void refresh();
      },
      msUntil(Math.min(...deadlines)) + 50,
    );
    return () => clearTimeout(timer);
  }, [lines, refresh]);

  const value = useMemo<CartContextValue>(() => {
    void expiryTick;
    const activeLines = lines.filter(isLineActive);
    return {
      status,
      lines,
      activeLines,
      stock,
      count: activeLines.reduce((sum, l) => sum + l.qty, 0),
      holdExpiresAt: activeLines.length
        ? Math.min(...activeLines.map((l) => l.expiresAt))
        : null,
      refresh,
      addLine,
      editLine,
      removeLine,
    };
  }, [
    status,
    lines,
    stock,
    expiryTick,
    refresh,
    addLine,
    editLine,
    removeLine,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
};
