import { useCallback, useEffect, useRef, useState } from "react";
import type { CartInput, CartPrice } from "../features/engine/pricing";
import { fetchPrice } from "../service/price.service";

/**
 * Live price preview from POST /api/price.
 * - waits `debounceMs` after the last change before asking the server
 * - each request gets an id and an AbortController; an answer is used only if
 *   it belongs to the newest request, so slow old answers never win
 * - on failure the last good price stays visible and `retry()` asks again
 */

export type PreviewStatus = "idle" | "syncing" | "ready" | "error";

export interface PricePreview {
  status: PreviewStatus;
  /** Last price that arrived (kept while re-syncing or after an error). */
  price: CartPrice | null;
  /** Id of the newest request (shown in the status pill). */
  requestId: number;
  retry: () => void;
}

export type PriceFetcher = (cart: CartInput, signal: AbortSignal) => Promise<CartPrice>;

interface Options {
  debounceMs?: number;
  fetcher?: PriceFetcher;
}

/** The newest answer, tagged with the configuration it was for. */
interface Answer {
  cartKey: string;
  price: CartPrice;
}

export function usePricePreview(cart: CartInput | null, options: Options = {}): PricePreview {
  const { debounceMs = 300, fetcher = fetchPrice } = options;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(0);

  const latestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // A stable string for the cart, so a new object with the same content doesn't refetch.
  const cartKey = cart ? JSON.stringify(cart) : null;

  /** Send one request now; its answer is used only if it is still the newest request. */
  const send = useCallback((key: string) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const id = latestId.current + 1;
    latestId.current = id;
    setRequestId(id);
    setFailedKey(null);

    fetcherRef.current(JSON.parse(key) as CartInput, abort.signal).then(
      (price) => {
        if (id !== latestId.current) return; // a newer request exists: drop this answer
        setAnswer({ cartKey: key, price });
      },
      () => {
        if (id !== latestId.current || abort.signal.aborted) return;
        setFailedKey(key); // keep the last price and the configuration; Retry asks again
      },
    );
  }, []);

  // Debounce: every change restarts the timer; nothing is sent until it settles.
  useEffect(() => {
    if (cartKey === null) {
      controller.current?.abort();
      latestId.current += 1; // anything still in flight is now stale
      return;
    }
    const timer = setTimeout(() => send(cartKey), debounceMs);
    return () => clearTimeout(timer);
  }, [cartKey, debounceMs, send]);

  // Abort whatever is in flight when the component goes away.
  useEffect(() => () => controller.current?.abort(), []);

  /** Ask again right away with the current configuration. */
  const retry = useCallback(() => {
    if (cartKey !== null) send(cartKey);
  }, [cartKey, send]);

  const status: PreviewStatus =
    cartKey === null
      ? "idle"
      : failedKey === cartKey
        ? "error"
        : answer?.cartKey === cartKey
          ? "ready"
          : "syncing";

  return { status, price: cartKey === null ? null : (answer?.price ?? null), requestId, retry };
}
