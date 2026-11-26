import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  Download,
  LoaderCircle,
  X,
} from "lucide-react";
import type { StoredOrder } from "../types/orders";
import type { CouponDiscount } from "../types/promotions";
import {
  bdt,
  bdtWhole,
  couponNotAppliedReason,
  dateTimeIn,
  itemCount,
  METHOD_LABEL,
} from "../features/orders/format";
import { getOrders } from "../service/orders.service";
import {
  averageOrderValue,
  bestSellingOption,
  countOrders,
  couponUsage,
  revenueByPaymentMethod,
  totalRevenue,
} from "../features/orders/stats";
import { formatBdt } from "../features/engine/money";
import { useMenu } from "../hooks/useMenu";
import { FOCUS, NewBadge, OrderDetail } from "../components/orders/OrderDetail";

/* ---------------- filters, sorting ---------------- */

const FILTERS = [
  { id: "all", label: "All" },
  { id: "seed", label: "Seed" },
  { id: "new", label: "New" },
  { id: "coupon", label: "Coupon applied" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

const matches = (o: StoredOrder, f: FilterId) =>
  f === "all" ||
  (f === "seed" && o.source === "seed") ||
  (f === "new" && o.source === "checkout") ||
  (f === "coupon" && !!o.coupon?.applied);

type SortKey = "date" | "payable";
interface Sort {
  key: SortKey;
  dir: "asc" | "desc";
}

/* ---------------- hooks ---------------- */

const DESKTOP = "(min-width: 1024px)";
const useIsDesktop = () =>
  useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP).matches,
  );

type Load =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; orders: StoredOrder[] };

const useOrders = () => {
  const [state, setState] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getOrders()
      .then((orders) => alive && setState({ status: "ready", orders }))
      .catch(
        (e: unknown) =>
          alive &&
          setState({
            status: "error",
            error: e instanceof Error ? e.message : "Failed to load orders",
          }),
      );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { state, retry };
};

/* ---------------- small pieces ---------------- */

const StatCard = ({
  label,
  value,
  suffix,
  sub,
}: {
  label: string;
  value: string;
  suffix?: string;
  sub?: string;
}) => (
  <div className="rounded-[14px] border border-[#E8E6E1] bg-white p-4">
    <p className="m-0 text-[11px] font-semibold tracking-[0.4px] text-[#6B6B6B] uppercase">
      {label}
    </p>
    <p className="m-0 mt-1.5 text-[24px] leading-tight font-bold text-[#1F1F1F] tabular-nums">
      {value}
      {suffix && (
        <span className="ml-1 text-[12px] font-medium text-[#6B6B6B]">
          {suffix}
        </span>
      )}
    </p>
    {sub && (
      <p
        className="m-0 mt-1 truncate text-[12px] text-[#6B6B6B] tabular-nums"
        title={sub}
      >
        {sub}
      </p>
    )}
  </div>
);

const CouponBadge = ({ order }: { order: StoredOrder }) => {
  const c = order.coupon;
  if (!c)
    return (
      <span className="text-[#C9C6BF]" aria-label="No coupon">
        —
      </span>
    );
  if (c.applied)
    return (
      <span className="inline-block rounded-full border border-[#BFE5CB] bg-[#E7F6EC] px-2 py-px text-[11px] font-semibold whitespace-nowrap text-[#1E7B3C]">
        Applied
      </span>
    );
  const reason = couponNotAppliedReason(order);
  return (
    <span className="group/tip relative inline-block">
      <span className="inline-block cursor-help rounded-full border border-[#E0DED9] bg-[#F0EFEC] px-2 py-px text-[11px] font-semibold whitespace-nowrap text-[#6B6B6B]">
        Not applied
        <span className="sr-only">: {reason}</span>
      </span>
      <span
        role="tooltip"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 w-max max-w-55 whitespace-normal -translate-x-1/2 rounded-md bg-[#24201D] px-2.5 py-1.5 text-[11px] leading-snug font-medium text-white opacity-0 shadow-lg transition-opacity group-hover/tip:opacity-100"
      >
        {reason}
      </span>
    </span>
  );
};

const SortHeader = ({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
}) => {
  const active = sort.key === sortKey;
  const Icon = active && sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th
      scope="col"
      aria-sort={
        active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"
      }
      className={`px-4 font-semibold ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex cursor-pointer items-center gap-0.5 rounded tracking-[0.3px] uppercase hover:text-[#1F1F1F] ${active ? "text-[#1F1F1F]" : ""} ${FOCUS}`}
      >
        {label}
        <Icon
          className={`size-3 ${active ? "" : "opacity-40"}`}
          aria-hidden="true"
        />
      </button>
    </th>
  );
};

/* ---------------- page ---------------- */

const OrdersPage = () => {
  const { state, retry } = useOrders();
  const { menu, promotions } = useMenu();
  const timeZone = menu?.timeZone ?? "UTC";
  const isDesktop = useIsDesktop();
  const [params, setParams] = useSearchParams();

  const rawFilter = params.get("filter");
  const filter: FilterId = FILTERS.some((f) => f.id === rawFilter)
    ? (rawFilter as FilterId)
    : "all";
  const selectedId = params.get("order");

  const [sort, setSort] = useState<Sort>({ key: "date", dir: "desc" });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const filterRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const orders = useMemo(
    () => (state.status === "ready" ? state.orders : []),
    [state],
  );

  const filtered = useMemo(() => {
    const list = orders.filter((o) => matches(o, filter));
    const val = (o: StoredOrder) =>
      sort.key === "date" ? Date.parse(o.createdAt) : o.totals.payable;
    return list.sort(
      (a, b) => (sort.dir === "asc" ? 1 : -1) * (val(a) - val(b)),
    );
  }, [orders, filter, sort]);

  const selected = filtered.find((o) => o.id === selectedId) ?? null;

  /* ---------- stats (from the filtered orders) ---------- */
  // The coupon the stats card tracks comes from the promotions config.
  const couponCode =
    promotions?.cartDiscounts.find(
      (d): d is CouponDiscount => d.type === "coupon",
    )?.code ?? null;

  const stats = useMemo(() => {
    const usage = couponCode ? couponUsage(filtered, couponCode) : null;
    return {
      count: countOrders(filtered),
      seedCount: filtered.filter((o) => o.source === "seed").length,
      revenue: totalRevenue(filtered),
      average: averageOrderValue(filtered),
      code: couponCode ?? "Coupon",
      entered: usage?.entered ?? 0,
      applied: usage?.applied ?? 0,
      missed: usage?.notAppliedIds ?? [],
      byMethod: revenueByPaymentMethod(filtered),
      best: bestSellingOption(filtered),
    };
  }, [filtered, couponCode]);

  const optionName = (id: string) =>
    menu?.groups.flatMap((g) => g.options).find((o) => o.id === id)?.name ?? id;

  /* ---------- actions ---------- */

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const setFilter = (f: FilterId) => setParam("filter", f === "all" ? null : f);

  const select = (id: string, open = false) => {
    setParam("order", id);
    if (open && !isDesktop) setDrawerOpen(true);
  };

  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "desc" },
    );

  const onRowKey = (e: KeyboardEvent, index: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next =
        filtered[
          Math.max(
            0,
            Math.min(
              filtered.length - 1,
              index + (e.key === "ArrowDown" ? 1 : -1),
            ),
          )
        ];
      select(next.id);
      rowRefs.current.get(next.id)?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(filtered[index].id, true);
    }
  };

  const onFilterKey = (e: KeyboardEvent, index: number) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + FILTERS.length) % FILTERS.length;
    setFilter(FILTERS[next].id);
    filterRefs.current[next]?.focus();
  };

  const download = () => {
    // Every order (seed + new), in the stored shape, as one JSON document.
    const blob = new Blob([JSON.stringify(orders, null, 2) + "\n"], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: "orders.json",
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = (text: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => setToast("Copied"))
      .catch(() => setToast("Couldn't copy — select the text instead"));

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const drawerVisible = drawerOpen && !isDesktop && !!selected;

  /* ---------- render ---------- */

  const revenueStr = bdtWhole(stats.revenue);
  const tableMessage = (children: ReactNode) => (
    <tr>
      <td
        colSpan={8}
        className="px-4 py-12 text-center text-[13px] text-[#6B6B6B]"
      >
        {children}
      </td>
    </tr>
  );

  return (
    <main className="min-h-screen bg-[#F7F6F4]">
      <div className="mx-auto max-w-275 p-4 sm:p-6">
        {/* header */}
        <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="m-0 text-[28px] leading-tight font-bold text-[#1F1F1F]">
              Orders
            </h1>
            <p className="m-0 mt-1 max-w-130 text-[13px] leading-normal text-[#6B6B6B]">
              Seed orders are priced by the engine at their createdAt time (
              {timeZone}). Every order is stored as JSON with money in poisha.
            </p>
          </div>
          <button
            type="button"
            onClick={download}
            disabled={state.status !== "ready"}
            className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[10px] bg-[#24201D] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#3A3430] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download orders.json
          </button>
        </header>

        {/* stats */}
        <section
          aria-label="Order stats"
          className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <StatCard
            label="Orders"
            value={String(stats.count)}
            sub={`${stats.seedCount} seed · ${stats.count - stats.seedCount} new`}
          />
          <StatCard label="Total revenue" value={revenueStr} suffix="BDT" />
          <StatCard
            label="Average order"
            value={stats.count ? formatBdt(stats.average) : "—"}
            suffix={stats.count ? "BDT" : undefined}
            sub={stats.count ? `${revenueStr} ÷ ${stats.count}` : "No orders"}
          />
          <StatCard
            label={`${stats.code} applied`}
            value={stats.entered ? `${stats.applied} of ${stats.entered}` : "—"}
            sub={
              !stats.entered
                ? "Not entered on any order"
                : stats.missed.length
                  ? `${stats.missed.join(", ")} not applied`
                  : "Applied on every entry"
            }
          />
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
          {/* table card */}
          <section
            aria-labelledby="all-orders"
            className="min-w-0 overflow-hidden rounded-[14px] border border-[#E8E6E1] bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <h2
                id="all-orders"
                className="m-0 text-[15px] font-bold text-[#1F1F1F]"
              >
                All orders
              </h2>
              <div
                role="radiogroup"
                aria-label="Filter orders"
                className="flex flex-wrap gap-1.5"
              >
                {FILTERS.map((f, i) => {
                  const on = filter === f.id;
                  return (
                    <button
                      key={f.id}
                      ref={(el) => {
                        filterRefs.current[i] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      onClick={() => setFilter(f.id)}
                      onKeyDown={(e) => onFilterKey(e, i)}
                      className={`h-7.5 cursor-pointer rounded-full px-3 text-[12px] font-semibold transition-colors ${FOCUS} ${
                        on
                          ? "bg-[#24201D] text-white"
                          : "border border-[#E0DED9] bg-white text-[#1F1F1F] hover:bg-[#F7F6F4]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-175 border-collapse text-[13px] whitespace-nowrap">
                <thead>
                  <tr className="h-9 border-y border-[#EEECE8] bg-[#F5F3EF] text-[11px] tracking-[0.3px] text-[#6B6B6B] uppercase">
                    <th scope="col" className="px-4 text-left font-semibold">
                      Order
                    </th>
                    <SortHeader
                      label="Date · Dhaka"
                      sortKey="date"
                      sort={sort}
                      onSort={onSort}
                    />
                    <th scope="col" className="px-4 text-right font-semibold">
                      Items
                    </th>
                    <th scope="col" className="px-4 text-left font-semibold">
                      Payment
                    </th>
                    <th scope="col" className="px-4 text-left font-semibold">
                      Coupon
                    </th>
                    <th scope="col" className="px-4 text-right font-semibold">
                      Discount
                    </th>
                    <th scope="col" className="px-4 text-right font-semibold">
                      VAT
                    </th>
                    <SortHeader
                      label="Payable"
                      sortKey="payable"
                      sort={sort}
                      onSort={onSort}
                      align="right"
                    />
                  </tr>
                </thead>
                <tbody>
                  {state.status === "loading" &&
                    tableMessage(
                      <span className="inline-flex items-center gap-2">
                        <LoaderCircle
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Loading orders…
                      </span>,
                    )}
                  {state.status === "error" &&
                    tableMessage(
                      <>
                        {state.error}.{" "}
                        <button
                          type="button"
                          onClick={retry}
                          className={`cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 ${FOCUS}`}
                        >
                          Retry
                        </button>
                      </>,
                    )}
                  {state.status === "ready" &&
                    filtered.length === 0 &&
                    tableMessage(
                      <>
                        No orders match this filter.{" "}
                        <button
                          type="button"
                          onClick={() => setFilter("all")}
                          className={`cursor-pointer rounded font-semibold text-[#B5461B] underline underline-offset-2 ${FOCUS}`}
                        >
                          Show all
                        </button>
                      </>,
                    )}
                  {filtered.map((o, i) => {
                    const isSel = o.id === selected?.id;
                    const focusable = selected ? isSel : i === 0;
                    return (
                      <tr
                        key={o.id}
                        ref={(el) => {
                          if (el) rowRefs.current.set(o.id, el);
                          else rowRefs.current.delete(o.id);
                        }}
                        tabIndex={focusable ? 0 : -1}
                        aria-selected={isSel}
                        onClick={() => select(o.id, true)}
                        onKeyDown={(e) => onRowKey(e, i)}
                        className={`h-13 cursor-pointer border-b border-[#F0EEEA] transition-colors last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#B5461B]/30 ${
                          isSel ? "bg-[#FFF5F0]" : "hover:bg-[#FAF9F7]"
                        }`}
                      >
                        <td
                          className={`border-l-[3px] py-2 pr-4 pl-3.25 ${isSel ? "border-[#B5461B]" : "border-transparent"}`}
                        >
                          <span className="block font-semibold text-[#1F1F1F]">
                            {o.id}
                          </span>
                          {o.source === "checkout" && (
                            <span className="mt-0.5 block">
                              <NewBadge />
                            </span>
                          )}
                        </td>
                        <td className="px-4 whitespace-nowrap text-[#3F3F3F] tabular-nums">
                          {dateTimeIn(o.createdAt, timeZone)}
                        </td>
                        <td className="px-4 text-right tabular-nums">
                          {itemCount(o)}
                        </td>
                        <td className="px-4">
                          {METHOD_LABEL[o.paymentMethod]}
                        </td>
                        <td className="px-4">
                          <CouponBadge order={o} />
                        </td>
                        <td className="px-4 text-right tabular-nums">
                          {o.totals.cartDiscount ? (
                            <span className="text-[#1E7B3C]">
                              −{bdt(o.totals.cartDiscount.amount)}
                            </span>
                          ) : (
                            <span className="text-[#C9C6BF]">—</span>
                          )}
                        </td>
                        <td className="px-4 text-right text-[#3F3F3F] tabular-nums">
                          {bdt(o.totals.vat)}
                        </td>
                        <td className="px-4 text-right font-bold text-[#1F1F1F] tabular-nums">
                          {bdtWhole(o.totals.payable)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* footer */}
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[#EEECE8] px-4 py-3.5 text-[12px] text-[#6B6B6B] tabular-nums">
              <span>
                Revenue by method:{" "}
                <b className="font-semibold text-[#1F1F1F]">
                  {Object.entries(METHOD_LABEL)
                    .map(
                      ([id, label]) =>
                        `${label} ${bdtWhole(stats.byMethod[id] ?? 0)}`,
                    )
                    .join(" · ")}
                </b>
              </span>
              <span>
                Best seller:{" "}
                <b className="font-semibold text-[#1F1F1F]">
                  {stats.best
                    ? `${optionName(stats.best.optionId)} (${stats.best.units} units)`
                    : "—"}
                </b>
              </span>
            </div>
          </section>

          {/* detail panel (desktop) */}
          <aside
            aria-label="Order detail"
            className="hidden rounded-[14px] border border-[#E8E6E1] bg-white p-4 lg:sticky lg:top-6 lg:block"
          >
            <OrderDetail
              order={selected}
              promotions={promotions}
              timeZone={timeZone}
              onCopy={copy}
            />
          </aside>
        </div>
      </div>

      {drawerVisible && (
        <Drawer onClose={() => setDrawerOpen(false)}>
          <OrderDetail
            order={selected}
            promotions={promotions}
            timeZone={timeZone}
            onCopy={copy}
          />
        </Drawer>
      )}

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-60 flex justify-center px-4"
      >
        {toast && (
          <p className="qty-pop m-0 rounded-lg bg-[#1F1F1F] px-4 py-2.5 text-[13px] font-medium text-white shadow-lg">
            {toast}
          </p>
        )}
      </div>
    </main>
  );
};

/* ---------------- mobile drawer ---------------- */

const Drawer = ({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const returnFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnFocus?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Order detail"
        className="drawer-in h-full w-full max-w-95 overflow-y-auto bg-white p-4 shadow-xl"
      >
        <div className="mb-3 flex justify-end">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close order detail"
            className={`flex size-8 cursor-pointer items-center justify-center rounded-lg text-[#6B6B6B] hover:bg-[#F0EFEC] ${FOCUS}`}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export default OrdersPage;
