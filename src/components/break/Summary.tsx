import { ArrowRight, Clock, ShoppingCart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { HoldTone } from "../../types/cart";
import { useCart, useCountdown } from "../../features/cart/CartContext";

const CartSummary = () => {
  const navigate = useNavigate();
  const { count, subtotal, currency, holdExpiresAt } = useCart();
  const countdown = useCountdown(holdExpiresAt);
  const hasItems = count > 0;

  const tone: HoldTone = !hasItems
    ? "empty"
    : countdown && countdown.ms === 0
      ? "expired"
      : countdown && countdown.ms <= 60_000
        ? "lastMinute"
        : "normal";

  const label = hasItems
    ? `Cart · ${count} item${count === 1 ? "" : "s"} · ${subtotal.toFixed(2)} ${currency}`
    : "Your cart is empty";

  const buttonTone = hasItems
    ? "cursor-pointer border-[#E0DED9] bg-white text-[#1F1F1F] hover:border-[#C9C6BF] hover:bg-[#F7F6F4] active:scale-[0.98]"
    : "cursor-not-allowed border-[#E0DED9] bg-white text-[#8A8A8A]";

  return (
    <section
      aria-label="Cart"
      className="mt-3 flex items-center gap-3 rounded-xl border border-[#E8E6E1] bg-white p-3"
    >
      {/* Icon tile */}
      <div className="relative flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-[#F5F3EF]">
        <ShoppingCart
          className="size-5 text-[#3F3F3F]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {hasItems && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#B5461B] px-1 text-[11px] leading-none font-bold text-white tabular-nums ring-2 ring-white"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </div>

      {/* Text block */}
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate text-[15px] font-semibold text-[#1F1F1F] tabular-nums">
          {label}
        </p>
        <p className="m-0 line-clamp-2 text-[13px] leading-[1.4] text-[#6B6B6B] max-[380px]:hidden">
          {tone === "empty" && "Items you add are held for 5 minutes"}
          {tone === "expired" && (
            <span className="text-[#B42318]">
              Hold expired — items may be unavailable
            </span>
          )}
          {(tone === "normal" || tone === "lastMinute") && countdown && (
            <span
              className={`inline-flex items-center gap-1 tabular-nums ${
                tone === "lastMinute" ? "font-medium text-[#C2410C]" : ""
              }`}
            >
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              Held for {countdown.label}
            </span>
          )}
        </p>
      </div>

      {/* View cart */}
      <button
        type="button"
        aria-label={`View cart, ${count} item${count === 1 ? "" : "s"}`}
        aria-disabled={!hasItems}
        onClick={() => hasItems && navigate("/cart")}
        className={`group flex h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B] ${buttonTone}`}
      >
        View cart
        <ArrowRight
          className={`size-4 transition-transform duration-150 ${
            hasItems ? "group-hover:translate-x-0.5" : ""
          }`}
          aria-hidden="true"
        />
      </button>
    </section>
  );
};

export default CartSummary;
