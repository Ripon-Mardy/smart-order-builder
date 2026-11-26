import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Check,
  Clock,
  LoaderCircle,
  Minus,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useCart } from "../features/cart/CartContext";
import { describeItem, type ItemDescription } from "../features/cart/describeItem";
import { useServerNow } from "../features/cart/serverClock";
import { priceCart, priceUnit } from "../features/engine/pricing";
import { formatBdt, formatWholeBdt } from "../features/engine/money";
import { parseHourMinute, zonedMinutes } from "../features/engine/time";
import { useMenu } from "../hooks/useMenu";
import type { CartLine, PaymentMethod } from "../types/cart";
import type { CouponDiscount } from "../types/promotions";
import { checkCoupon, payForCart } from "../service/checkout.service";
import { ApiError, newIdempotencyKey } from "../service/http";

const money = (poisha: number) => formatBdt(poisha);
const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B]/30";
const REMOVE_MS = 220;
const LAST_MINUTE_MS = 60_000;

type HoldTone = "normal" | "lastMinute" | "expired";

/** Hold state of a line by the server clock: ms left, colour tone, "04:29" label. */
const holdOf = (line: CartLine, now: number) => {
  const ms = line.status === "expired" ? 0 : Math.max(0, line.expiresAt - now);
  const tone: HoldTone =
    ms === 0 ? "expired" : ms <= LAST_MINUTE_MS ? "lastMinute" : "normal";
  const s = Math.ceil(ms / 1000);
  const label = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return { ms, tone, label, total: line.expiresAt - line.reservedAt };
};

/** A message the customer can act on, for a failed cart or checkout call. */
const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : "Couldn't reach the server. Please retry.";

/* ---------------- animated number ---------------- */

const useAnimatedNumber = (target: number, duration = 450) => {
  const [value, setValue] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const d = reduce ? 0 : duration;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = d === 0 ? 1 : Math.min(1, (t - t0) / d);
      const eased = 1 - (1 - p) ** 3;
      const v = start + (target - start) * eased;
      from.current = v;
      setValue(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
};

/* ---------------- cart item card ---------------- */

const TONE_TEXT: Record<HoldTone, string> = {
  normal: "text-[#1E7B3C]",
  lastMinute: "text-[#C2410C]",
  expired: "text-[#B42318]",
};
const TONE_FILL: Record<HoldTone, string> = {
  normal: "bg-[#1E7B3C]",
  lastMinute: "bg-[#C2410C]",
  expired: "bg-[#B42318]",
};

interface ItemCardProps {
  line: CartLine;
  description: ItemDescription;
  /** Unit price in poisha after item discounts. */
  unitPrice: number;
  maxQuantity: number;
  /** Last problem with this line (e.g. "Short: 2 egg"), if any. */
  message: string | null;
  now: number;
  removing: boolean;
  onQuantity: (qty: number) => void;
  onEdit: () => void;
  onRemove: () => void;
  onRehold: () => void;
}

const ItemCard = ({
  line,
  description,
  unitPrice,
  maxQuantity,
  message,
  now,
  removing,
  onQuantity,
  onEdit,
  onRemove,
  onRehold,
}: ItemCardProps) => {
  const hold = holdOf(line, now);
  const expired = hold.tone === "expired";
  const options = description.chips;
  const item = { name: description.name, image: description.image, quantity: line.qty };
  const lineTotal = unitPrice * line.qty;

  return (
    // Collapses via grid rows so the cards below slide up on remove.
    <li
      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
        removing ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"
      }`}
      aria-hidden={removing || undefined}
    >
      <div className="min-h-0 overflow-hidden">
        <article
          aria-label={item.name}
          className="mb-3 rounded-[14px] border border-[#E8E6E1] bg-white p-4 sm:p-[18px]"
        >
          <div className={expired ? "opacity-60" : undefined}>
            {/* top row */}
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-[#F5F3EF]">
                <img
                  src={item.image ?? undefined}
                  alt=""
                  className="size-8 object-contain"
                />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="m-0 text-[15px] leading-snug font-semibold text-[#1F1F1F]">
                  {item.name}
                </h2>
                {options.length > 0 ? (
                  <ul
                    aria-label="Options"
                    className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0"
                  >
                    {options.map((o) => (
                      <li
                        key={o.id}
                        className="rounded-full border border-[#E5E3DE] bg-[#F0EFEC] px-2.5 py-[3px] text-[12px] font-medium text-[#3F3F3F]"
                      >
                        {o.name}
                        {o.qty > 1 && <span className="tabular-nums"> ×{o.qty}</span>}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="m-0 text-[16px] font-bold text-[#1F1F1F] tabular-nums">
                  {money(lineTotal)}
                </p>
                <p className="m-0 mt-0.5 text-[12px] text-[#6B6B6B] tabular-nums">
                  {money(unitPrice)} × {item.quantity}
                </p>
              </div>
            </div>

            <hr className="my-3 border-0 border-t border-[#EEECE8]" />

            {/* bottom row */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              {/* hold timer */}
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1 text-[13px] font-bold tabular-nums ${TONE_TEXT[hold.tone]}`}
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  {expired ? "Expired" : hold.label}
                  <span className="sr-only"> left on ingredient hold</span>
                </span>
                {!expired && (
                  <span
                    className="h-1 w-[130px] overflow-hidden rounded-full bg-[#E8E6E1]"
                    aria-hidden="true"
                  >
                    <span
                      className={`block h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none ${TONE_FILL[hold.tone]}`}
                      style={{ width: `${(hold.ms / hold.total) * 100}%` }}
                    />
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {/* stepper */}
                <div className="flex items-center">
                  <button
                    type="button"
                    aria-label={`Decrease quantity of ${item.name}`}
                    disabled={item.quantity <= 1 || expired}
                    onClick={() => onQuantity(item.quantity - 1)}
                    className={`flex size-[34px] cursor-pointer items-center justify-center rounded-lg bg-[#F0EFEC] text-[#6B6B6B] transition hover:bg-[#E7E5E1] active:scale-95 disabled:cursor-not-allowed disabled:text-stone-300 disabled:hover:bg-[#F0EFEC] disabled:active:scale-100 ${FOCUS}`}
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span
                    aria-label={`Quantity ${item.quantity}`}
                    aria-live="polite"
                    className="w-6 text-center text-[14px] font-semibold text-[#1F1F1F] tabular-nums"
                  >
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase quantity of ${item.name}`}
                    disabled={item.quantity >= maxQuantity || expired}
                    onClick={() => onQuantity(item.quantity + 1)}
                    className={`flex size-[34px] cursor-pointer items-center justify-center rounded-lg border border-[#E5E3DE] bg-white text-[#1F1F1F] transition hover:bg-[#F7F6F4] active:scale-95 disabled:cursor-not-allowed disabled:text-stone-300 disabled:active:scale-100 ${FOCUS}`}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>

                {!expired && (
                  <button
                    type="button"
                    onClick={onEdit}
                    aria-label={`Edit ${item.name}`}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded text-[13px] font-medium text-[#3F3F3F] underline-offset-2 hover:underline ${FOCUS}`}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRemove}
                  aria-label={`Remove ${item.name}`}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded text-[13px] font-medium text-[#B42318] underline-offset-2 hover:underline ${FOCUS}`}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>

          {message && (
            <p role="alert" className="m-0 mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-[#FDECEC] px-3 py-2 text-[12px] text-[#B42318]">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              {message}
            </p>
          )}
          {expired && (
            <p className="m-0 mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-[#FDECEC] px-3 py-2 text-[12px] text-[#B42318]">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              Ingredients released — this item will be skipped
              <button
                type="button"
                onClick={onRehold}
                className={`cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 ${FOCUS}`}
              >
                Re-add
              </button>
            </p>
          )}
        </article>
      </div>
    </li>
  );
};

/* ---------------- payment method ---------------- */

const METHODS: { id: PaymentMethod; title: string; sub: string }[] = [
  { id: "card", title: "Card", sub: "Visa / Mastercard" },
  { id: "bkash", title: "bKash", sub: "Mobile wallet" },
  { id: "cash", title: "Cash", sub: "Pay at pickup" },
];

const MethodPicker = ({
  value,
  onChange,
}: {
  value: PaymentMethod;
  onChange: (m: PaymentMethod) => void;
}) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + METHODS.length) % METHODS.length;
    onChange(METHODS[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-labelledby="pay-method-label"
      className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5E3DE] bg-[#F0EFEC] p-1"
    >
      {METHODS.map((m, i) => {
        const checked = value === m.id;
        return (
          <button
            key={m.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(m.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`min-w-0 cursor-pointer rounded-[9px] border-[1.5px] px-1.5 py-2 text-center transition-colors duration-150 ${FOCUS} ${
              checked
                ? "border-[#B5461B] bg-white shadow-[0_1px_2px_rgba(31,31,31,0.08)]"
                : "border-transparent hover:bg-white/50"
            }`}
          >
            <span
              className={`block text-[13px] font-semibold ${checked ? "text-[#B5461B]" : "text-[#1F1F1F]"}`}
            >
              {m.title}
            </span>
            <span className="block text-[11px] leading-tight text-[#7A7A7A]">{m.sub}</span>
          </button>
        );
      })}
    </div>
  );
};

/* ---------------- page ---------------- */

const SummaryRow = ({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className={strong ? "font-semibold text-[#1F1F1F]" : "text-[#3F3F3F]"}>
      {label}
    </dt>
    <dd
      className={`m-0 text-right tabular-nums ${strong ? "font-semibold text-[#1F1F1F]" : "text-[#3F3F3F]"}`}
    >
      {children}
    </dd>
  </div>
);

type CouponStatus = "idle" | "applying" | "error";

const CartPage = () => {
  const navigate = useNavigate();
  const { status: cartStatus, lines, addLine, editLine, removeLine, refresh } = useCart();
  const { menu, promotions } = useMenu();
  const now = useServerNow(1000);

  // remove + undo
  const [removing, setRemoving] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<CartLine | null>(null);
  // last problem per line (shortage on qty change, failed re-add)
  const [lineMessages, setLineMessages] = useState<Record<string, string>>({});

  // coupon: the code the customer applied; whether it still applies is re-checked live
  const [couponInput, setCouponInput] = useState("");
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [couponStatus, setCouponStatus] = useState<CouponStatus>("idle");
  const [couponError, setCouponError] = useState<string | null>(null);

  // payment
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [priceChange, setPriceChange] = useState<number | null>(null);
  // One key per pay intent: a double click or a retry can't create a second order.
  const payKey = useRef<string | null>(null);

  // screen-reader announcements for holds (1 minute left, expired)
  const [announcement, setAnnouncement] = useState("");
  const lastTones = useRef(new Map<string, HoldTone>());

  const visible = lines.filter((l) => !removing.has(l.id));
  const active = visible.filter((l) => holdOf(l, now).tone !== "expired");
  const expiredCount = visible.length - active.length;

  /** Unit price (poisha) of a line after item discounts, from the shared engine. */
  const unitPriceOf = (line: CartLine) =>
    menu && promotions ? priceUnit(line.options, menu, promotions).unitPrice : 0;
  /** Name, image and chips of a line, from the menu. */
  const describe = (line: CartLine): ItemDescription =>
    menu ? describeItem(line.options, menu) : { name: "", image: null, chips: [] };

  // Live price until checkout (the server locks the real price at payment time).
  const price =
    menu && promotions
      ? priceCart({ lines: active, couponCode }, menu, promotions, now)
      : null;
  const totals = price?.totals ?? null;
  const payable = totals?.payable ?? 0;
  const shownPayable = Math.round(useAnimatedNumber(payable / 100));
  const couponDeal = promotions?.cartDiscounts.find(
    (d): d is CouponDiscount => d.type === "coupon",
  );
  const activeCouponError = couponCode && price?.coupon && !price.coupon.applied ? price.coupon.reason : null;

  useEffect(() => {
    const messages: string[] = [];
    for (const line of lines) {
      const tone = holdOf(line, now).tone;
      const prev = lastTones.current.get(line.id);
      const name = menu ? describeItem(line.options, menu).name : "Item";
      if (prev && prev !== tone) {
        if (tone === "lastMinute") messages.push(`${name}: 1 minute left on hold.`);
        if (tone === "expired") messages.push(`${name}: hold expired, ingredients released.`);
      }
      lastTones.current.set(line.id, tone);
    }
    // Announcements are deliberately rare, so a short delay is fine.
    if (messages.length) queueMicrotask(() => setAnnouncement(messages.join(" ")));
  }, [lines, now, menu]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  /** Show (or clear) the message on one line. */
  const setLineMessage = (id: string, message: string | null) =>
    setLineMessages((prev) => {
      const next = { ...prev };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });

  /** Change a line's quantity: one server swap; a shortage keeps the old qty and says why. */
  const changeQuantity = async (line: CartLine, qty: number) => {
    try {
      await editLine(line.id, { options: line.options, qty });
      setLineMessage(line.id, null);
    } catch (error) {
      setLineMessage(line.id, errorMessage(error));
    }
  };

  /** Fade the card out, then remove the line on the server and offer Undo. */
  const remove = (line: CartLine) => {
    setRemoving((s) => new Set(s).add(line.id));
    setTimeout(async () => {
      try {
        await removeLine(line.id);
        setUndo(line);
      } catch (error) {
        setLineMessage(line.id, errorMessage(error));
      }
      setRemoving((s) => {
        const next = new Set(s);
        next.delete(line.id);
        return next;
      });
    }, REMOVE_MS);
  };

  /** Undo a remove: reserve the same item again from current stock. */
  const undoRemove = async (line: CartLine) => {
    setUndo(null);
    try {
      await addLine(newIdempotencyKey(), { options: line.options, qty: line.qty });
    } catch (error) {
      setAnnouncement(errorMessage(error));
    }
  };

  /** Re-add an expired line: a new reservation from current stock, then drop the expired one. */
  const reAdd = async (line: CartLine) => {
    try {
      await addLine(newIdempotencyKey(), { options: line.options, qty: line.qty });
      await removeLine(line.id);
    } catch (error) {
      setLineMessage(line.id, errorMessage(error));
    }
  };

  /** Ask the server whether the code applies to this cart right now. */
  const applyCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim();
    if (!code || couponStatus === "applying") return;
    setCouponStatus("applying");
    setCouponError(null);
    try {
      const result = await checkCoupon(code);
      if (result?.applied) {
        setCouponCode(result.code);
        setCouponInput(result.code);
        setCouponStatus("idle");
      } else {
        setCouponError(result?.reason ?? "Coupon not found");
        setCouponStatus("error");
      }
    } catch (error) {
      setCouponError(errorMessage(error));
      setCouponStatus("error");
    }
  };

  const removeCoupon = () => {
    setCouponCode(null);
    setCouponInput("");
    setCouponStatus("idle");
    setCouponError(null);
  };

  /** Pay: one order from the active lines. The server locks the price at its own time. */
  const pay = async (expectedPayable: number) => {
    if (paying || active.length === 0) return;
    payKey.current ??= newIdempotencyKey();
    setPaying(true);
    setPayError(null);
    setPriceChange(null);
    try {
      const order = await payForCart(payKey.current, {
        paymentMethod: method,
        couponCode: activeCouponError ? null : couponCode,
        expectedPayable,
      });
      payKey.current = null;
      navigate(`/order/${order.id}`, { state: { order } });
      void refresh(); // the server emptied the cart
    } catch (error) {
      if (error instanceof ApiError && error.body.code === "price_changed") {
        setPriceChange(Number(error.body.payable));
      } else {
        setPayError(errorMessage(error));
      }
    } finally {
      setPaying(false);
    }
  };

  // Fine print: minutes left in the coupon's window, by the server clock in the menu's zone.
  const minsLeft =
    couponDeal && menu
      ? Math.max(0, parseHourMinute(couponDeal.validBefore) - zonedMinutes(now, menu.timeZone))
      : null;
  const windowText =
    minsLeft === null
      ? ""
      : minsLeft > 0
        ? ` (${Math.floor(minsLeft / 60)} h ${minsLeft % 60} min left)`
        : " (ended for today)";

  const currency = menu?.currency ?? "";
  const payableText = `${formatWholeBdt(payable)} ${currency}`;
  const payLabel =
    method === "bkash"
      ? `Pay with bKash · ${payableText}`
      : method === "cash"
        ? `Place order · ${payableText}`
        : `Pay ${payableText}`;
  const payDisabled = active.length === 0 || !price;

  const couponInvalid = couponStatus === "error" || !!activeCouponError;
  const couponMessageId = couponInvalid ? "coupon-error" : couponCode ? "coupon-ok" : undefined;
  const coupon = couponCode;

  return (
    <main className="min-h-screen bg-[#F7F6F4]">
      <div className="mx-auto max-w-[1100px] p-4 sm:p-6">
        {/* header */}
        <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="m-0 text-[28px] leading-tight font-bold text-[#1F1F1F]">
              Cart &amp; checkout
            </h1>
            <p className="m-0 mt-1 max-w-[540px] text-[13px] leading-normal text-[#6B6B6B]">
              Each item holds its ingredients for {menu?.reservationMinutes ?? 0} minutes (server time). Apply a
              coupon and pay; the server prices the order at payment.
            </p>
          </div>
          <Link
            to="/"
            className={`inline-flex h-10 shrink-0 items-center rounded-[10px] border border-[#E0DED9] bg-white px-4 text-[13px] font-semibold text-[#1F1F1F] no-underline transition-colors hover:bg-[#F7F6F4] ${FOCUS}`}
          >
            Keep building
          </Link>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-start">
          {/* items */}
          <section aria-label="Cart items" className="min-w-0">
            {cartStatus !== "ready" ? (
              <div className="flex flex-col items-center rounded-[14px] border border-[#E8E6E1] bg-white px-6 py-14 text-center">
                {cartStatus === "loading" ? (
                  <p className="m-0 flex items-center gap-2 text-[13px] text-[#6B6B6B]">
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Loading your cart…
                  </p>
                ) : (
                  <p role="alert" className="m-0 text-[13px] text-[#B42318]">
                    Couldn't load your cart.{" "}
                    <button
                      type="button"
                      onClick={() => void refresh()}
                      className={`cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 ${FOCUS}`}
                    >
                      Retry
                    </button>
                  </p>
                )}
              </div>
            ) : lines.length === 0 ? (
              <div className="flex flex-col items-center rounded-[14px] border border-[#E8E6E1] bg-white px-6 py-14 text-center">
                <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-[#F5F3EF]">
                  <ShoppingCart className="size-6 text-[#3F3F3F]" aria-hidden="true" />
                </span>
                <h2 className="m-0 text-[17px] font-bold text-[#1F1F1F]">
                  Your cart is empty
                </h2>
                <p className="m-0 mt-1.5 max-w-xs text-[13px] text-[#6B6B6B]">
                  Build a breakfast and it'll show up here with its ingredients on hold.
                </p>
                <Link
                  to="/"
                  className={`mt-5 inline-flex h-11 items-center rounded-xl bg-[#B5461B] px-5 text-[14px] font-semibold text-white no-underline transition hover:bg-[#9C3A15] active:scale-[0.98] ${FOCUS}`}
                >
                  Start building
                </Link>
              </div>
            ) : (
              <ul className="m-0 list-none p-0">
                {lines.map((line) => (
                  <ItemCard
                    key={line.id}
                    line={line}
                    description={describe(line)}
                    unitPrice={unitPriceOf(line)}
                    maxQuantity={menu?.maxItemQuantity ?? 1}
                    message={lineMessages[line.id] ?? null}
                    now={now}
                    removing={removing.has(line.id)}
                    onQuantity={(n) => void changeQuantity(line, n)}
                    onEdit={() => navigate(`/?edit=${line.id}`)}
                    onRemove={() => remove(line)}
                    onRehold={() => void reAdd(line)}
                  />
                ))}
              </ul>
            )}
          </section>

          {/* checkout */}
          <aside
            aria-labelledby="checkout-title"
            className="rounded-[14px] border border-[#E8E6E1] bg-white p-5 lg:sticky lg:top-6"
          >
            <h2 id="checkout-title" className="m-0 mb-4 text-[17px] font-bold text-[#1F1F1F]">
              Checkout
            </h2>

            {/* coupon */}
            <form onSubmit={applyCoupon} noValidate>
              <label
                htmlFor="coupon"
                className="mb-1.5 block text-[13px] font-semibold text-[#1F1F1F]"
              >
                Coupon code
              </label>
              <div className="flex gap-2">
                <input
                  id="coupon"
                  value={couponInput}
                  readOnly={!!coupon}
                  placeholder={couponDeal ? `e.g. ${couponDeal.code}` : "Coupon code"}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setCouponInput(e.target.value.toUpperCase());
                    if (couponStatus === "error") {
                      setCouponStatus("idle");
                      setCouponError(null);
                    }
                  }}
                  aria-invalid={couponInvalid || undefined}
                  aria-describedby={couponMessageId}
                  className={`h-10 min-w-0 flex-1 rounded-[10px] border bg-white px-3 text-[14px] text-[#1F1F1F] uppercase placeholder:text-[#A3A19C] placeholder:normal-case focus:ring-2 focus:outline-none ${
                    couponInvalid
                      ? "border-[#B42318] focus:ring-[#B42318]/15"
                      : coupon
                        ? "border-[#1E7B3C] bg-[#F6FBF7] focus:ring-[#1E7B3C]/15"
                        : "border-[#E0DED9] focus:border-[#B5461B] focus:ring-[#B5461B]/15"
                  }`}
                />
                {!coupon && (
                  <button
                    type="submit"
                    disabled={!couponInput.trim() || couponStatus === "applying"}
                    className={`inline-flex h-10 min-w-[72px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[#E0DED9] bg-white px-4 text-[13px] font-semibold text-[#1F1F1F] transition-colors hover:bg-[#F7F6F4] disabled:cursor-not-allowed disabled:text-[#A3A19C] disabled:hover:bg-white ${FOCUS}`}
                  >
                    {couponStatus === "applying" ? (
                      <LoaderCircle className="size-4 animate-spin" aria-label="Applying" />
                    ) : (
                      "Apply"
                    )}
                  </button>
                )}
              </div>
              <div aria-live="polite">
                {couponInvalid ? (
                  <p id="coupon-error" className="m-0 mt-1.5 flex items-center gap-2 text-[12px] text-[#B42318]">
                    {couponError ?? activeCouponError}
                    {coupon && (
                      <button
                        type="button"
                        onClick={removeCoupon}
                        className={`cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 ${FOCUS}`}
                      >
                        Remove
                      </button>
                    )}
                  </p>
                ) : coupon ? (
                  <p id="coupon-ok" className="m-0 mt-1.5 flex items-center gap-1.5 text-[12px] text-[#1E7B3C]">
                    <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                    {coupon} applied — {couponDeal ? `${couponDeal.percent}% off (max ${formatWholeBdt(couponDeal.cap)})` : ""}
                    <button
                      type="button"
                      onClick={removeCoupon}
                      className={`ml-1 cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 ${FOCUS}`}
                    >
                      Remove
                    </button>
                  </p>
                ) : null}
              </div>
            </form>

            {/* summary */}
            <div className="mt-3.5 text-[13px]">
              {active.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[#3F3F3F]">
                  {active.map((line) => (
                    <li key={line.id} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {describe(line).name} × {line.qty}
                      </span>
                      <span className="tabular-nums">
                        {money(unitPriceOf(line) * line.qty)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {expiredCount > 0 && (
                <p className="m-0 mt-2 flex items-center gap-1.5 text-[12px] text-[#B42318]">
                  <TriangleAlert className="size-3.5" aria-hidden="true" />
                  {expiredCount} expired item{expiredCount === 1 ? "" : "s"} skipped
                </p>
              )}
              <hr className="my-3 border-0 border-t border-[#EEECE8]" />
              <dl className="m-0 flex flex-col gap-2">
                <SummaryRow label="Subtotal" strong>
                  {money(totals?.subtotal ?? 0)}
                </SummaryRow>
                <SummaryRow
                  label={
                    totals?.cartDiscount
                      ? `Cart discount (${totals.cartDiscount.id})`
                      : "Cart discount"
                  }
                >
                  {totals?.cartDiscount ? (
                    <span className="text-[#1E7B3C]">−{money(totals.cartDiscount.amount)}</span>
                  ) : (
                    <span className="text-[#7A7A7A]">none</span>
                  )}
                </SummaryRow>
                <SummaryRow label="Discounted subtotal">{money(totals?.discountedSubtotal ?? 0)}</SummaryRow>
                <SummaryRow label={`VAT ${promotions?.vatPercent ?? 0}%`}>{money(totals?.vat ?? 0)}</SummaryRow>
              </dl>
            </div>

            {/* payable */}
            <div className="mt-3.5 flex items-start justify-between gap-3 rounded-xl bg-[#24201D] p-[18px] text-white">
              <span className="pt-2 text-[13px] font-semibold text-white/90">Payable</span>
              <div className="text-right">
                <p className="m-0 leading-none" aria-live="polite" aria-atomic="true">
                  <span className="sr-only">Payable </span>
                  <span className="text-[30px] font-bold tabular-nums" aria-hidden="true">
                    {shownPayable}
                  </span>
                  <span className="sr-only">{formatWholeBdt(payable)}</span>
                  <span className="ml-1 text-[13px] text-white/70">BDT</span>
                </p>
                <p className="m-0 mt-1.5 text-[11px] text-white/60 tabular-nums">
                  {money(totals ? totals.discountedSubtotal + totals.vat : 0)} rounded half-up
                </p>
              </div>
            </div>

            {/* payment method */}
            <p
              id="pay-method-label"
              className="m-0 mt-4 mb-2 text-[13px] font-semibold text-[#1F1F1F]"
            >
              Payment method
            </p>
            <MethodPicker value={method} onChange={setMethod} />

            {/* pay */}
            <button
              type="button"
              onClick={() => void pay(payable)}
              disabled={payDisabled || paying}
              aria-busy={paying || undefined}
              className={`mt-4 flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-white transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 ${FOCUS} ${
                payDisabled
                  ? "bg-[#C9C6BF]"
                  : "bg-[#B5461B] hover:bg-[#9C3A15] disabled:hover:bg-[#B5461B]"
              }`}
            >
              {paying ? (
                <>
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  Processing…
                </>
              ) : (
                <span className="tabular-nums">{payLabel}</span>
              )}
            </button>
            {payError && (
              <p role="alert" className="m-0 mt-2 text-[12px] text-[#B42318]">
                {payError}
              </p>
            )}

            <p className="m-0 mt-3 text-[11.5px] leading-[1.55] text-[#7A7A7A]">
              The price is locked at payment using server time.{" "}
              {couponDeal && menu && (
                <>
                  {couponDeal.code} is valid before {couponDeal.validBefore} ({menu.timeZone}){windowText}.{" "}
                </>
              )}
              Expired items are skipped.
            </p>
          </aside>
        </div>
      </div>

      {/* hold announcements */}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {/* undo toast */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4"
      >
        {undo && (
          <p className="qty-pop pointer-events-auto m-0 flex items-center gap-3 rounded-lg bg-[#1F1F1F] py-2.5 pr-2.5 pl-4 text-[13px] font-medium text-white shadow-lg">
            Item removed
            <span aria-hidden="true" className="text-white/40">·</span>
            <button
              type="button"
              onClick={() => void undoRemove(undo)}
              className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-[#F5B38F] hover:underline focus-visible:outline-2 focus-visible:outline-[#F5B38F]"
            >
              Undo
            </button>
          </p>
        )}
      </div>

      {priceChange !== null && (
        <PriceChangeDialog
          payable={priceChange}
          onCancel={() => setPriceChange(null)}
          onContinue={() => pay(priceChange)}
        />
      )}
    </main>
  );
};

/* ---------------- price-changed dialog ---------------- */

const PriceChangeDialog = ({
  payable,
  onCancel,
  onContinue,
}: {
  payable: number;
  onCancel: () => void;
  onContinue: () => void;
}) => {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  // Runs once per open: focus Continue, Esc cancels, focus returns on close.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    confirmRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="price-change-title"
        aria-describedby="price-change-body"
        className="w-full max-w-sm rounded-t-[18px] bg-white p-5 shadow-xl sm:rounded-[14px]"
      >
        <h2 id="price-change-title" className="m-0 text-[17px] font-bold text-[#1F1F1F]">
          Price updated to <span className="tabular-nums">{payable}</span> BDT — Continue?
        </h2>
        <p id="price-change-body" className="m-0 mt-2 text-[13px] leading-normal text-[#6B6B6B]">
          The server re-priced your order at payment (menu prices, item holds or coupon
          window changed). You'll be charged the new amount.
        </p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`h-11 flex-1 cursor-pointer rounded-xl border border-[#E0DED9] bg-white text-[14px] font-semibold text-[#1F1F1F] hover:bg-[#F7F6F4] ${FOCUS}`}
          >
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onContinue}
            className={`h-11 flex-1 cursor-pointer rounded-xl bg-[#B5461B] text-[14px] font-semibold text-white hover:bg-[#9C3A15] active:scale-[0.98] ${FOCUS}`}
          >
            Continue · <span className="tabular-nums">{payable}</span> BDT
          </button>
        </div>
      </div>
    </div>
  );
};

export default CartPage;
