import type { ReactNode } from "react";
import { Copy } from "lucide-react";
import type { StoredOrder } from "../../types/orders";
import type { Promotions } from "../../types/promotions";
import {
  bdt,
  bdtWhole,
  dateTimeIn,
  explainOrder,
  itemCount,
  METHOD_LABEL,
} from "../../features/orders/format";

export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B]/30";

export const NewBadge = () => (
  <span className="inline-block rounded-full border border-[#F5C9B3] bg-[#FFF1EA] px-2 py-px text-[11px] font-semibold text-[#B5461B]">
    New
  </span>
);

/* ---------------- JSON block ---------------- */

const TOKEN =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

const highlight = (json: string) => {
  const out: ReactNode[] = [];
  const punct = (from: number, to?: number) => (
    <span key={`p${from}`} className="text-white/60">
      {json.slice(from, to)}
    </span>
  );
  let last = 0;
  for (const m of json.matchAll(TOKEN)) {
    if (m.index > last) out.push(punct(last, m.index));
    if (m[1]) {
      out.push(
        <span key={`s${m.index}`} className="text-[#F3E9DC]">
          {m[1]}
        </span>,
      );
      if (m[2]) out.push(punct(m.index + m[1].length, m.index + m[0].length));
    } else {
      out.push(
        <span key={`n${m.index}`} className="text-[#E8B77A]">
          {m[0]}
        </span>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < json.length) out.push(punct(last));
  return out;
};

export const JsonCode = ({
  json,
  label,
  onCopy,
  maxHeight = 220,
}: {
  json: string;
  label: string;
  onCopy?: (text: string) => void;
  maxHeight?: number;
}) => (
  <div className="group relative">
    <pre
      role="region"
      aria-label={label}
      tabIndex={0}
      style={{ maxHeight }}
      className={`code-scroll m-0 overflow-auto rounded-[10px] bg-[#1F1B18] px-3.5 py-3 font-mono text-[11.5px] leading-[1.6] ${FOCUS}`}
    >
      <code>{highlight(json)}</code>
    </pre>
    {onCopy && (
      <button
        type="button"
        onClick={() => onCopy(json)}
        aria-label="Copy JSON"
        className={`absolute top-2 right-2 flex size-7 cursor-pointer items-center justify-center rounded-md bg-white/10 text-white/80 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-white/20 hover:text-white focus-visible:opacity-100 ${FOCUS}`}
      >
        <Copy className="size-3.5" aria-hidden="true" />
      </button>
    )}
  </div>
);

/* ---------------- detail ---------------- */

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-[#3F3F3F]">{label}</dt>
    <dd className="m-0 text-right text-[#1F1F1F] tabular-nums">{children}</dd>
  </div>
);

export const OrderDetail = ({
  order,
  promotions,
  timeZone,
  onCopy,
}: {
  order: StoredOrder | null;
  promotions: Promotions | null;
  /** The menu's zone; every time is shown in it, whatever the browser's zone is. */
  timeZone: string;
  onCopy: (text: string) => void;
}) => {
  if (!order)
    return (
      <p
        aria-live="polite"
        className="m-0 px-4 py-10 text-center text-[13px] leading-normal text-[#6B6B6B]"
      >
        Select an order to see its breakdown and stored JSON
      </p>
    );

  const t = order.totals;
  const n = itemCount(order);
  const explanation = promotions
    ? explainOrder(order, promotions, timeZone)
    : null;
  const place = timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;

  return (
    <div>
      <div aria-live="polite" aria-atomic="true">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-[16px] font-bold text-[#1F1F1F]">
            {order.id}
          </h2>
          {order.source === "checkout" && <NewBadge />}
        </div>
        <p className="m-0 mt-1 text-[12px] text-[#6B6B6B] tabular-nums">
          {dateTimeIn(order.createdAt, timeZone)} {place} ·{" "}
          {METHOD_LABEL[order.paymentMethod]} · {n} item
          {n === 1 ? "" : "s"}
        </p>
        <p className="sr-only">
          Payable {bdtWhole(t.payable)} {order.currency}
        </p>
      </div>

      {explanation && (
        <p className="m-0 mt-3 rounded-[10px] bg-[#F0EFEC] px-3 py-2.5 text-[12px] leading-normal text-[#3F3F3F]">
          {explanation}
        </p>
      )}

      <dl className="m-0 mt-3.5 flex flex-col gap-2 text-[13px]">
        <Row label="Subtotal">{bdt(t.subtotal)}</Row>
        <Row
          label={
            t.cartDiscount ? `Discount (${t.cartDiscount.id})` : "Discount"
          }
        >
          {t.cartDiscount ? (
            <span className="text-[#1E7B3C]">
              −{bdt(t.cartDiscount.amount)}
            </span>
          ) : (
            <span className="text-[#A3A19C]">—</span>
          )}
        </Row>
        <Row label="VAT">{bdt(t.vat)}</Row>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-[#EEECE8] pt-3">
          <dt className="text-[13px] font-semibold text-[#1F1F1F]">Payable</dt>
          <dd className="m-0 text-[18px] font-bold text-[#1F1F1F] tabular-nums">
            {bdtWhole(t.payable)}{" "}
            <span className="text-[12px] font-medium text-[#6B6B6B]">
              {order.currency}
            </span>
          </dd>
        </div>
      </dl>

      <p className="m-0 mt-4 mb-2 text-[11px] font-semibold tracking-[0.4px] text-[#6B6B6B] uppercase">
        Stored JSON (money in poisha)
      </p>
      <JsonCode
        json={JSON.stringify(order, null, 2)}
        label={`Stored JSON for ${order.id}`}
        onCopy={onCopy}
      />
    </div>
  );
};
