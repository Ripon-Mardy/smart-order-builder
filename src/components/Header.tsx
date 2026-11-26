import { NavLink } from "react-router-dom";
import { Clock } from "lucide-react";
import { useLiveClock } from "../hooks/useLiveClock";
import { useCart } from "../features/cart/CartContext";
import { serverOffsetMs } from "../features/cart/serverClock";
import { useMenu } from "../hooks/useMenu";

const NAV_ITEMS = [
  { to: "/", label: "Build", end: true },
  { to: "/cart", label: "Cart" },
  { to: "/orders", label: "Orders" },
  { to: "/assistant", label: "Sales assistant" },
] as const;

/** "Server is 90 s ahead of your clock" — the offset the client measured from API responses. */
const offsetText = (offsetMs: number) => {
  const seconds = Math.round(offsetMs / 1000);
  if (seconds === 0) return "In sync with your clock";
  return `Server is ${Math.abs(seconds)} s ${seconds > 0 ? "ahead of" : "behind"} your clock`;
};

const TAB_BASE =
  "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm no-underline transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700";
const TAB_IDLE = "font-medium text-stone-700 hover:bg-stone-100";
const TAB_ACTIVE = "bg-orange-50 font-semibold text-orange-700";

export default function Header() {
  const { menu } = useMenu();
  const timeZone = menu?.timeZone ?? "UTC";
  const locationLabel = timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
  const { count: cartCount } = useCart();
  const serverTime = useLiveClock(timeZone);
  const offsetLabel = offsetText(serverOffsetMs());

  return (
    <header className="border-b border-stone-200 bg-white text-stone-900">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-8 lg:flex-nowrap lg:gap-x-7">
        <div className="order-1 flex min-w-0 shrink-0 items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-[10px] bg-orange-700 text-white">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold sm:text-[17px]">
              Smart Order Builder
            </div>
            <div className="hidden text-xs text-stone-500 sm:block">
              Breakfast counter
            </div>
          </div>
        </div>

        <nav
          aria-label="Main"
          className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:w-full sm:px-0 lg:order-2 lg:w-auto [&::-webkit-scrollbar]:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : false}
              className={({ isActive }) =>
                `${TAB_BASE} shrink-0 whitespace-nowrap ${isActive ? TAB_ACTIVE : TAB_IDLE}`
              }
            >
              {item.label}
              {item.to === "/cart" && cartCount > 0 && (
                <span
                  className="inline-flex items-center rounded-full bg-orange-700 px-2 py-0.5 text-xs leading-tight font-semibold text-white tabular-nums"
                  aria-label={`${cartCount} items`}
                >
                  {cartCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="order-2 ml-auto flex shrink-0 items-center gap-2.5 lg:order-3">
          <div
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1.5 text-xs leading-tight font-semibold whitespace-nowrap text-stone-700 tabular-nums sm:px-3 sm:py-2 sm:text-[13px]"
            title={`Server time · ${locationLabel}`}
          >
            <Clock size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Server</span>
            <time dateTime={serverTime}>{serverTime}</time>
            <span className="hidden sm:inline">· {locationLabel}</span>
          </div>
          <span className="hidden text-xs whitespace-nowrap text-stone-500 xl:inline">
            {offsetLabel}
          </span>
        </div>
      </div>
    </header>
  );
}
