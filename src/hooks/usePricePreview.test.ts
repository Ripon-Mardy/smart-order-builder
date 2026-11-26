import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePricePreview, type PriceFetcher } from "./usePricePreview";
import {
  priceCart,
  type CartInput,
  type CartPrice,
} from "../features/engine/pricing";
import { menu } from "../mocks/data/menu";
import { promotions } from "../mocks/data/promotions";
import { itemA, itemB } from "../mocks/data/acceptanceItems";

const cartOf = (options: Record<string, number>): CartInput => ({
  lines: [{ qty: 1, options }],
  couponCode: null,
});
const priceOf = (cart: CartInput) =>
  priceCart(cart, menu, promotions, Date.parse("2026-11-26T12:00:00+06:00"));

const controllableFetcher = () => {
  const calls: {
    cart: CartInput;
    signal: AbortSignal;
    resolve: (p: CartPrice) => void;
    reject: (e: Error) => void;
  }[] = [];
  const fetcher: PriceFetcher = (cart, signal) =>
    new Promise<CartPrice>((resolve, reject) =>
      calls.push({ cart, signal, resolve, reject }),
    );
  return { fetcher, calls };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("usePricePreview", () => {
  it("debounces: rapid changes send one request, 300 ms after the last change", () => {
    const { fetcher, calls } = controllableFetcher();
    const { rerender } = renderHook(
      ({ cart }) => usePricePreview(cart, { fetcher }),
      {
        initialProps: { cart: cartOf(itemA) },
      },
    );
    act(() => void vi.advanceTimersByTime(200));
    rerender({ cart: cartOf(itemB) });
    act(() => void vi.advanceTimersByTime(299));
    expect(calls).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(1));
    expect(calls).toHaveLength(1);
    expect(calls[0].cart).toEqual(cartOf(itemB));
  });

  it("TC-12 responses resolve out of order → only the latest config's price is shown", async () => {
    const { fetcher, calls } = controllableFetcher();
    const { result, rerender } = renderHook(
      ({ cart }) => usePricePreview(cart, { fetcher }),
      {
        initialProps: { cart: cartOf(itemA) },
      },
    );
    act(() => void vi.advanceTimersByTime(300)); // request 1 (A) in flight
    rerender({ cart: cartOf(itemB) });
    act(() => void vi.advanceTimersByTime(300)); // request 2 (B) in flight
    expect(calls).toHaveLength(2);
    expect(calls[0].signal.aborted).toBe(true); // the older request was aborted

    await act(async () => calls[1].resolve(priceOf(cartOf(itemB)))); // newest answers first
    await act(async () => calls[0].resolve(priceOf(cartOf(itemA)))); // stale answer arrives late

    expect(result.current.status).toBe("ready");
    expect(result.current.requestId).toBe(2);
    expect(result.current.price?.totals.subtotal).toBe(67950); // B, not A's 38000
  });

  it("on failure keeps the last price, shows error, and Retry asks again", async () => {
    const { fetcher, calls } = controllableFetcher();
    const { result, rerender } = renderHook(
      ({ cart }) => usePricePreview(cart, { fetcher }),
      {
        initialProps: { cart: cartOf(itemA) },
      },
    );
    act(() => void vi.advanceTimersByTime(300));
    await act(async () => calls[0].resolve(priceOf(cartOf(itemA))));

    rerender({ cart: cartOf(itemB) });
    act(() => void vi.advanceTimersByTime(300));
    await act(async () => calls[1].reject(new Error("503")));
    expect(result.current.status).toBe("error");
    expect(result.current.price?.totals.subtotal).toBe(38000);

    act(() => result.current.retry());
    expect(calls).toHaveLength(3);
    expect(calls[2].cart).toEqual(cartOf(itemB)); // same configuration, kept
    await act(async () => calls[2].resolve(priceOf(cartOf(itemB))));
    expect(result.current.status).toBe("ready");
    expect(result.current.price?.totals.subtotal).toBe(67950);
  });
});
