import { useEffect, useState, type ReactNode } from "react";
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
import CartSummary from "./Summary";
import type { PricingStatus } from "../../types/cart";
import type { PriceBreakdown } from "../../features/engine/pricing";
import { useNavigate } from "react-router-dom";
import {
  useCart,
  type CartItem,
  type CartItemOption,
} from "../../features/cart/CartContext";
import type { Selection } from "../../types/menu";

const MAX_QUANTITY = 10;
const money = (n: number) => n.toFixed(2);

const StatusPill = ({
  status,
  requestId,
}: {
  status: PricingStatus;
  requestId: number;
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

interface CartProps {
  currency: string;
  breakdown: PriceBreakdown | null;
  /** Human-readable violation messages from the validation engine. */
  issues: string[];
  onClear: () => void;
  /** False until the user picks at least one option. */
  hasSelection: boolean;
  /** Item name shown in the cart. */
  itemName: string;
  /** Short summary of picked options, e.g. "Toast · 2× Fried egg". */
  description: string;
  /** Full selection, kept on the cart item so it can be edited later. */
  selection: Selection;
  /** Options shown as chips on the cart page. */
  options: CartItemOption[];
  image?: string;
  /** Cart item being edited (opened from the cart's "Edit"), if any. */
  editing?: CartItem | null;
}

const Cart = ({
  currency,
  breakdown: b,
  issues,
  onClear,
  hasSelection,
  itemName,
  description,
  selection,
  options,
  image,
  editing,
}: CartProps) => {
  const { addItem, replaceItem } = useCart();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  // Mobile bottom sheet: show breakdown + footer. Always visible on desktop.
  const [expanded, setExpanded] = useState(false);
  const [quantity, setQuantity] = useState(editing?.quantity ?? 1);
  const status: PricingStatus = b ? "ready" : "syncing";
  const invalid = issues.length > 0;
  const blocked = invalid || !b || !hasSelection;

  const unitPrice = b?.unitPrice ?? 0;
  const total = unitPrice * quantity;
  const freeCount = b?.extrasFreeUnits.length ?? 0;

  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 1800);
    return () => clearTimeout(t);
  }, [added]);

  const handleAdd = () => {
    if (blocked) return;
    const item = {
      name: itemName,
      description,
      unitPrice,
      quantity,
      currency,
      image,
      options,
      selection,
    };
    if (editing) {
      replaceItem(editing.id, item);
      navigate("/cart");
      return;
    }
    addItem(item);
    setAdded(true);
    setQuantity(1);
  };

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
              ? `${issues.length} issue${issues.length > 1 ? "s" : ""} to fix`
              : "Your breakfast is ready to order"}
        </p>
        {invalid && (
          <ul
            id="summary-issues"
            className="m-0 mt-2 list-disc space-y-1 pl-5 text-[13px]"
          >
            {issues.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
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
        <StatusPill status={status} requestId={1} />
      </div>

      {/* Price breakdown */}
      <div className={sheetOnly}>
        <dl className="mt-4 mb-0 flex flex-col gap-2.5 text-sm">
          <Row label="Base">{money(b?.base ?? 0)}</Row>
          <Row label="Options">{money(b?.options ?? 0)}</Row>
          <Row label="Unit subtotal" strong>
            {money(b?.subtotal ?? 0)}
          </Row>
          <Row
            label="P2 extras deal"
            note={`${b?.extrasCount ?? 0} extras, ${freeCount} free`}
          >
            <Discount value={b?.extrasDiscount ?? 0} />
          </Row>
          <Row label="P1 combo 10%" note={b?.comboMet ? "met" : "bread + eggs + protein"}>
            <Discount value={b?.comboDiscount ?? 0} />
          </Row>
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
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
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
            disabled={quantity >= MAX_QUANTITY}
            onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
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
        onClick={handleAdd}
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
          "Add to cart"
        ) : (
          <span className="tabular-nums">
            {editing ? "Update item" : "Add to cart"} · {money(total)} {currency}
          </span>
        )}
      </button>
      {/* Cart */}
      <CartSummary />

      {/* Footer */}
      <div className={`${sheetOnly} mt-4`}>
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 flex items-center gap-1.5 text-xs text-[#6B6B6B]">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Reserves all ingredients for 5 minutes
          </p>
          <button
            type="button"
            onClick={() => {
              onClear();
              setQuantity(1);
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
