import { useCallback, useEffect, useRef, useState } from "react";
import type { CartInput, CartPrice } from "../features/engine/pricing";
import { fetchPrice } from "../service/price.service";

/**
 * Live price preview from POST /api/price.
 * - waits `debounceMs` after the last change before asking the server
 * - each request gets an id and an AbortController; a response is shown only
 *   if it belongs to the newest request, so slow old answers never win
 * - on failure the last good price stays visible and `retry()` asks again
 */

export type PreviewStatus = "idle" | "syncing" | "ready" | "error";

export interface PricePreview {
  status: PreviewStatus;
  /** Last price that arrived for the newest request (kept while re-syncing or after an error). */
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

export function usePricePreview(cart: CartInput | null, options: Options = {}): PricePreview {
  const { debounceMs = 300, fetcher = fetchPrice } = options;
  const [status, setStatus] = useState<PreviewStatus>("idle");
  const [price, setPrice] = useState<CartPrice | null>(null);
  const [requestId, setRequestId] = useState(0);

  const latestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // A stable string for the cart, so a new object with the same content doesn't refetch.
  const cartKey = cart ? JSON.stringify(cart) : null;

  /** Send one request now; only its own response may update the state, and only if it's still the newest. */
  const send = useCallback((key: string) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const id = latestId.current + 1;
    latestId.current = id;
    setRequestId(id);
    setStatus("syncing");

    fetcherRef.current(JSON.parse(key) as CartInput, abort.signal).then(
      (result) => {
        if (id !== latestId.current) return; // a newer request exists: drop this answer
        setPrice(result);
        setStatus("ready");
      },
      () => {
        if (id !== latestId.current || abort.signal.aborted) return;
        setStatus("error"); // keep the last price and the configuration; Retry asks again
      },
    );
  }, []);

  // Debounce: every change restarts the timer; nothing is sent until it settles.
  useEffect(() => {
    if (cartKey === null) {
      controller.current?.abort();
      latestId.current += 1; // anything still in flight is now stale
      setStatus("idle");
      setPrice(null);
      return;
    }
    setStatus("syncing");
    const timer = setTimeout(() => send(cartKey), debounceMs);
    return () => clearTimeout(timer);
  }, [cartKey, debounceMs, send]);

  // Abort whatever is in flight when the component goes away.
  useEffect(() => () => controller.current?.abort(), []);

  /** Ask again right away with the current configuration. */
  const retry = useCallback(() => {
    if (cartKey !== null) send(cartKey);
  }, [cartKey, send]);

  return { status, price, requestId, retry };
}
