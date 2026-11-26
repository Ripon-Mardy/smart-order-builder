import { useCallback, useEffect, useRef, useState } from "react";
import type { CartInput, CartPrice } from "../features/engine/pricing";
import { fetchPrice } from "../service/price.service";

export type PreviewStatus = "idle" | "syncing" | "ready" | "error";

export interface PricePreview {
  status: PreviewStatus;

  price: CartPrice | null;
  requestId: number;
  retry: () => void;
}

export type PriceFetcher = (
  cart: CartInput,
  signal: AbortSignal,
) => Promise<CartPrice>;

interface Options {
  debounceMs?: number;
  fetcher?: PriceFetcher;
}

interface Answer {
  cartKey: string;
  price: CartPrice;
}

export function usePricePreview(
  cart: CartInput | null,
  options: Options = {},
): PricePreview {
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

  const cartKey = cart ? JSON.stringify(cart) : null;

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

  useEffect(() => {
    if (cartKey === null) {
      controller.current?.abort();
      latestId.current += 1; // anything still in flight is now stale
      return;
    }
    const timer = setTimeout(() => send(cartKey), debounceMs);
    return () => clearTimeout(timer);
  }, [cartKey, debounceMs, send]);

  useEffect(() => () => controller.current?.abort(), []);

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

  return {
    status,
    price: cartKey === null ? null : (answer?.price ?? null),
    requestId,
    retry,
  };
}
