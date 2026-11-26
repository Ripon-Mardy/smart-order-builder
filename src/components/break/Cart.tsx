import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronUp,
  Clock,
  Info,
  LoaderCircle,
  Minus,
  Plus,
  RotateCw,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import CartSummary from "./Summary";
import type { PricingStatus } from "../../types/cart";
import type { CartLine } from "../../types/cart";
import type { Menu, Selection } from "../../types/menu";
import type { ItemDiscount, Promotions } from "../../types/promotions";
import { useCart } from "../../features/cart/CartContext";
import { usePricePreview, type PreviewStatus } from "../../hooks/usePricePreview";
import { formatBdt } from "../../features/engine/money";
import { groupUnits, freeCheapestUnits } from "../../features/engine/pricing";
import {
  findShortages,
  formatShortages,
  ingredientsFor,
  type IngredientCounts,
} from "../../features/engine/stock";
import { ApiError, newIdempotencyKey } from "../../service/http";

const money = (poisha: number) => formatBdt(poisha);

const StatusPill = ({
  status,
  requestId,
  onRetry,
}: {
  status: PricingStatus;
  requestId: number;
  onRetry: () => void;
}) => {
  const base =
    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap";

  return (
    <div aria-live="polite">
      {status === "syncing" && (
        <span
          className={`${base} border-[#E5E5E5] bg-[#F0F0F0] text-stone-600`}
        >
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          Updating…
        </span>
      )}
      {status === "ready" && (
        <span
          className={`${base} border-[#BFE5CB] bg-[#E7F6EC] text-[#1E7B3C]`}
        >
          <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
          Up to date · request {requestId}
        </span>
      )}
      {status === "error" && (
        <button
          type="button"
          onClick={onRetry}
          className={`${base} cursor-pointer border-[#F5CACA] bg-[#FDECEC] text-[#B42318] hover:bg-[#FBDCDC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B42318]`}
        >
          <RotateCw className="size-3.5" aria-hidden="true" />
          Price check failed · Retry
        </button>
      )}
    </div>
  );
};

const Row = ({
  label,
  note,
  strong = false,
  children,
}: {
  label: string;
  note?: string;
  strong?: boolean;
  children: ReactNode;
}) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className={strong ? "font-semibold text-[#1F1F1F]" : "text-[#3F3F3F]"}>
      {label}
      {note && <span className="ml-1 text-xs text-stone-400">({note})</span>}
    </dt>
    <dd
      className={`m-0 text-right tabular-nums ${
        strong ? "font-semibold text-[#1F1F1F]" : "text-[#3F3F3F]"
      }`}
    >
      {children}
    </dd>
  </div>
);

const Discount = ({ value }: { value: number }) => (
  <span className={value > 0 ? "text-[#1E7B3C]" : "text-stone-400"}>
    {value > 0 ? `−${money(value)}` : money(0)}
  </span>
);

/** Short note next to an item discount row, built from the promotion's own config. */
const discountNote = (d: ItemDiscount, selection: Selection, menu: Menu): string => {
  const groupName = (id: string) => menu.groups.find((g) => g.id === id)?.name.toLowerCase() ?? id;
  const unitsIn = (id: string) => {
    const group = menu.groups.find((g) => g.id === id);
    return group ? groupUnits(group, selection) : 0;
  };
  if (d.type === "freeCheapest") {
    const free = Object.values(freeCheapestUnits(d, selection, menu)).reduce((a, b) => a + b, 0);
    return `${unitsIn(d.groupId)} ${groupName(d.groupId)}, ${free} free`;
  }
  const met = d.conditions.every((c) => unitsIn(c.groupId) >= c.minUnits);
  return met ? "met" : d.conditions.map((c) => `${c.minUnits}+ ${groupName(c.groupId)}`).join(" + ");
};

/** The preview hook's "idle" shows no pill; the rest map one to one. */
const pillStatus = (status: PreviewStatus): PricingStatus | null =>
  status === "idle" ? null : status;

/** A message the customer can act on, for a failed add or save. */
const saveErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiError)) return "Couldn't reach the server. Please retry.";
  if (error.status === 410) return "Your reservation expired. Your changes are kept.";
  return error.message;
};

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "error"; message: string };

interface CartProps {
  menu: Menu | null;
  promotions: Promotions | null;
  /** Human-readable violation messages from the validation engine. */
  issues: string[];
  onClear: () => void;
  /** False until the user picks at least one option. */
  hasSelection: boolean;
  selection: Selection;
  quantity: number;
  onQuantityChange: (qty: number) => void;
  /** Stock this build may use (shared with the cart, plus the edited line's own hold). */
  available: IngredientCounts;
  /** Cart line being edited (opened from the cart's "Edit"), if any. */
  editing: CartLine | null;
  /** The edited line's hold ran out while editing (D3). */
  editExpired: boolean;
}

const Cart = ({
  menu,
  promotions,
  issues,
  onClear,
  hasSelection,
  selection,
  quantity,
  onQuantityChange,
  available,
  editing,
  editExpired,
}: CartProps) => {
  const { addLine, editLine, removeLine, stock } = useCart();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  // Mobile bottom sheet: show breakdown + footer. Always visible on desktop.
  const [expanded, setExpanded] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const currency = menu?.currency ?? "";
  const maxQuantity = menu?.maxItemQuantity ?? 1;

  // Live price from POST /api/price (debounced, stale-safe, retryable).
  const preview = usePricePreview(
    hasSelection ? { lines: [{ qty: quantity, options: selection }], couponCode: null } : null,
  );
  const line = preview.price?.lines[0] ?? null;
  const status = pillStatus(preview.status);

  // Shared stock check before sending (the server checks again): "Short: 2 egg".
  const shortages =
    menu && hasSelection ? findShortages(ingredientsFor(selection, quantity, menu), available, stock) : [];
  const stockMessage = shortages.length > 0 ? formatShortages(shortages) : null;
  const problems = stockMessage ? [...issues, stockMessage] : issues;
  const invalid = problems.length > 0;
  const blocked = invalid || !hasSelection;

  const unitPrice = line?.unitPrice ?? 0;
  const total = line?.lineTotal ?? 0;
  const base = menu?.basePrice ?? 0;

  // One idempotency key per add intent: repeated clicks on the same configuration
  // reuse it (one item); any change to the configuration starts a new intent.
  const intentKey = useRef<string | null>(null);
  const configKey = JSON.stringify([selection, quantity]);
  useEffect(() => {
    intentKey.current = null;
  }, [configKey]);
  const keyForThisIntent = () => {
    intentKey.current ??= newIdempotencyKey();
    return intentKey.current;
  };

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 1800);
    return () => clearTimeout(t);
  }, [added]);

  /** Add, save an edit, or (after the edit's hold expired) re-reserve as a new item. */
  const handleAdd = async () => {
    if (blocked) return;
    const item = { options: selection, qty: quantity };
    setSave({ kind: "saving" });
    try {
      if (editing && !editExpired) {
        await editLine(editing.id, item); // one atomic swap on the server
        navigate("/cart");
        return;
      }
      await addLine(keyForThisIntent(), item);
      if (editing) {
        // D3: the old line expired; the new reservation replaces it.
        await removeLine(editing.id).catch(() => undefined);
        navigate("/cart");
        return;
      }
      intentKey.current = null;
      setSave({ kind: "idle" });
      setAdded(true);
      onQuantityChange(1);
    } catch (error) {
      // The configuration stays as it is; the message says what to do next.
      setSave({ kind: "error", message: saveErrorMessage(error) });
    }
  };

  const actionLabel = editing ? (editExpired ? "Add as new item" : "Save changes") : "Add to cart";

  // Below lg the card is a bottom sheet; the breakdown and footer show when expanded.
  const sheetOnly = expanded ? "" : "hidden lg:block";

  return (
    <aside
      aria-labelledby="your-item-title"
      className="fixed inset-x-0 bottom-0 z-40 max-h-[85vh] overflow-y-auto rounded-t-[14px] border-t border-[#E8E6E1] bg-white p-4 shadow-[0_-8px_24px_rgba(31,31,31,0.08)] lg:sticky lg:inset-auto lg:top-6 lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-[14px] lg:border lg:p-5 lg:shadow-none"
    >
      {/* order check — validation engine */}
      <div
        role="status"
        className={`mb-5 rounded-xl border p-3 text-sm ${
          !hasSelection
            ? "border-[#E5E5E5] bg-[#F7F6F3] text-[#6B6B6B]"
            : invalid
              ? "border-[#F5CACA] bg-[#FDECEC] text-[#B42318]"
              : "border-[#BFE5CB] bg-[#E7F6EC] text-[#1E7B3C]"
        }`}
      >
        <p className="m-0 flex items-center gap-2 font-semibold">
          {!hasSelection ? (
            <Info className="size-4 shrink-0" aria-hidden="true" />
          ) : invalid ? (
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />
          )}
          {!hasSelection
            ? "Pick your options to see the price"
            : invalid
              ? `${problems.length} issue${problems.length > 1 ? "s" : ""} to fix`
              : "Your breakfast is ready to order"}
        </p>
        {invalid && (
          <ul
            id="summary-issues"
            className="m-0 mt-2 list-disc space-y-1 pl-5 text-[13px]"
          >
            {problems.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}
        {editExpired && (
          <p className="m-0 mt-2 text-[13px] font-medium text-[#B42318]">
            Your reservation expired. Your changes are kept.
          </p>
        )}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2
            id="your-item-title"
            className="m-0 text-[17px] font-bold text-[#1F1F1F]"
          >
            Your item
          </h2>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "Hide price details" : "Show price details"}
            onClick={() => setExpanded((v) => !v)}
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#B5461B] lg:hidden"
          >
            <ChevronUp
              className={`size-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
        {status && (
          <StatusPill status={status} requestId={preview.requestId} onRetry={preview.retry} />
        )}
      </div>

      {/* Price breakdown */}
      <div className={sheetOnly}>
        <dl className="mt-4 mb-0 flex flex-col gap-2.5 text-sm">
          <Row label="Base">{money(base)}</Row>
          <Row label="Options">{money(line ? line.unitSubtotal - base : 0)}</Row>
          <Row label="Unit subtotal" strong>
            {money(line?.unitSubtotal ?? 0)}
          </Row>
          {menu &&
            promotions?.itemDiscounts.map((d) => (
              <Row key={d.id} label={`${d.id} ${d.label}`} note={discountNote(d, selection, menu)}>
                <Discount value={line?.itemDiscounts.find((a) => a.id === d.id)?.amount ?? 0} />
              </Row>
            ))}
        </dl>
        <hr className="my-3.5 border-0 border-t border-dashed border-[#E5E5E5]" />
      </div>

      {/* Unit price + quantity */}
      <div className="mt-3 mb-4.5 flex items-center justify-between gap-4 lg:mt-0">
        <div className="min-w-0">
          <p className="m-0 text-[11px] font-semibold tracking-[0.5px] text-[#6B6B6B] uppercase">
            Unit price
          </p>
          <p className="m-0 flex items-baseline gap-1.5">
            <span className="text-[32px] leading-tight font-bold text-[#1F1F1F] tabular-nums">
              {money(unitPrice)}
            </span>
            <span className="text-sm font-medium text-[#6B6B6B]">
              {currency}
            </span>
          </p>
          {quantity > 1 && (
            <p className="m-0 text-[13px] text-[#6B6B6B] tabular-nums">
              Total {money(total)} {currency}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={quantity <= 1}
            onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
            className="flex size-11 cursor-pointer items-center justify-center rounded-[10px] bg-[#F0EFEC] text-stone-600 transition duration-150 hover:bg-[#E7E5E1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B] active:scale-95 disabled:cursor-not-allowed disabled:text-stone-300 disabled:hover:bg-[#F0EFEC] disabled:active:scale-100"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span
            aria-label={`Quantity ${quantity}`}
            className="w-7 overflow-hidden text-center text-base font-semibold text-[#1F1F1F] tabular-nums"
          >
            {quantity}
          </span>
          <button
            type="button"
            aria-label="Increase quantity"
            disabled={quantity >= maxQuantity}
            onClick={() => onQuantityChange(Math.min(maxQuantity, quantity + 1))}
            className="flex size-11 cursor-pointer items-center justify-center rounded-[10px] border border-[#E5E5E5] bg-white text-[#1F1F1F] transition duration-150 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B] active:scale-95 disabled:cursor-not-allowed disabled:text-stone-300 disabled:active:scale-100"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Add to cart */}
      <button
        type="button"
        disabled={blocked}
        onClick={() => void handleAdd()}
        aria-describedby={invalid ? "summary-issues" : undefined}
        className={`flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-xl ${added ? "bg-[#1E7B3C]" : "bg-amber-600 hover:bg-amber-700"} text-base font-semibold text-white transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B] disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {added ? (
          <>
            <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
            Added to cart
          </>
        ) : !hasSelection ? (
          "Pick your options to see the price"
        ) : blocked ? (
          actionLabel
        ) : (
          <span className="inline-flex items-center gap-2 tabular-nums">
            {save.kind === "saving" && (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            )}
            {actionLabel} · {money(total)} {currency}
          </span>
        )}
      </button>
      {save.kind === "error" && (
        <p role="alert" className="m-0 mt-2 flex flex-wrap items-center gap-x-2 text-[13px] text-[#B42318]">
          {save.message}
          <button
            type="button"
            onClick={() => void handleAdd()}
            className="cursor-pointer rounded font-semibold text-[#1F1F1F] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#B5461B]"
          >
            Retry
          </button>
        </p>
      )}
      {/* Cart */}
      <CartSummary menu={menu} promotions={promotions} />

      {/* Footer */}
      <div className={`${sheetOnly} mt-4`}>
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 flex items-center gap-1.5 text-xs text-[#6B6B6B]">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Reserves all ingredients for {menu?.reservationMinutes ?? 0} minutes
          </p>
          <button
            type="button"
            onClick={() => {
              onClear();
            }}
            className="shrink-0 cursor-pointer text-[13px] font-semibold text-[#1F1F1F] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B]"
          >
            Clear selection
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Cart;
