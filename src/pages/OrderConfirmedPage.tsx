import { Link, useLocation, useParams } from "react-router-dom";
import { Check } from "lucide-react";
import type { StoredOrder } from "../types/orders";
import { formatWholeBdt } from "../features/engine/money";

const METHOD_LABEL = { card: "Card", bkash: "bKash", cash: "Cash at pickup" };

const OrderConfirmedPage = () => {
  const { orderId } = useParams();
  const order = (useLocation().state as { order?: StoredOrder } | null)?.order;
  const cash = order?.paymentMethod === "cash";
  const itemCount = order ? order.lines.reduce((sum, l) => sum + l.qty, 0) : 0;

  return (
    <main className="min-h-screen bg-[#F7F6F4]">
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-[#E7F6EC] text-[#1E7B3C]">
          <Check className="size-7" strokeWidth={2.5} aria-hidden="true" />
        </span>
        <h1 className="m-0 text-[28px] font-bold text-[#1F1F1F]">
          {cash ? "Order placed" : "Payment received"}
        </h1>
        <p className="m-0 mt-2 text-[13px] text-[#6B6B6B]">
          Order <span className="font-semibold text-[#1F1F1F]">{orderId}</span>
          {order && ` · ${itemCount} item${itemCount === 1 ? "" : "s"}`}
        </p>

        {order && (
          <dl className="m-0 mt-6 flex flex-col gap-2 rounded-[14px] border border-[#E8E6E1] bg-white p-5 text-left text-[13px]">
            <div className="flex justify-between">
              <dt className="text-[#6B6B6B]">Payment</dt>
              <dd className="m-0 font-medium text-[#1F1F1F]">{METHOD_LABEL[order.paymentMethod]}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-[#6B6B6B]">{cash ? "Due at pickup" : "Paid"}</dt>
              <dd className="m-0 text-[17px] font-bold text-[#1F1F1F] tabular-nums">
                {formatWholeBdt(order.totals.payable)}{" "}
                <span className="text-[12px] font-medium text-[#6B6B6B]">{order.currency}</span>
              </dd>
            </div>
          </dl>
        )}

        <Link
          to="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#B5461B] px-5 text-[14px] font-semibold text-white no-underline transition hover:bg-[#9C3A15] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5461B]/30 active:scale-[0.98]"
        >
          Build another breakfast
        </Link>
      </div>
    </main>
  );
};

export default OrderConfirmedPage;
