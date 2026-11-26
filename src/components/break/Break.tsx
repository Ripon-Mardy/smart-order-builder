import { useEffect, useState, type ReactNode } from "react";
import { Check, Lock, Minus, Plus } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import type {
  Menu,
  MenuGroup,
  RequiresRule,
  Selection,
  Violation,
} from "../../types/menu";
import { getCatalog } from "../../service/menu.service";
import Cart from "./Cart";
import { useCart, type CartItemOption } from "../../features/cart/CartContext";
import { validate } from "../../features/engine/validate";
import {
  EXTRAS_GROUP_ID,
  freeExtras,
  price,
} from "../../features/engine/pricing";

const OptionImage = ({ src }: { src: string }) => (
  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#F5F3EF]">
    <img src={src} alt="" className="size-8 object-contain" />
  </span>
);

const StepButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="flex size-9.5 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white text-[#1F1F1F] transition-[background-color,transform,opacity] duration-150 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-[#B5461B]/40 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white disabled:active:scale-100"
  >
    {children}
  </button>
);

const Break = () => {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedBread, setSelectedBread] = useState<string | null>(null);
  const [qty, setQty] = useState<Selection>({});
  const [sauceSel, setSauceSel] = useState<Selection>({});
  const [toast, setToast] = useState<string | null>(null);

  // "Edit" from the cart opens /?edit=<itemId>: prefill that item's selection once.
  const [params] = useSearchParams();
  const { items: cartItems } = useCart();
  const editing = cartItems.find((i) => i.id === params.get("edit")) ?? null;
  const [prefilledFor, setPrefilledFor] = useState<string | null>(null);
  if (menu && editing?.selection && prefilledFor !== editing.id) {
    setPrefilledFor(editing.id);
    const groupOf = (id: string) =>
      menu.groups.find((g) => g.options.some((o) => o.id === id))?.id;
    const nextQty: Selection = {};
    const nextSauce: Selection = {};
    let nextBread: string | null = null;
    for (const [id, n] of Object.entries(editing.selection)) {
      if (n <= 0) continue;
      const gid = groupOf(id);
      if (gid === "bread") nextBread = id;
      else if (gid === "sauce") nextSauce[id] = n;
      else if (gid) nextQty[id] = n;
    }
    setSelectedBread(nextBread);
    setQty(nextQty);
    setSauceSel(nextSauce);
  }

  const selection: Selection = {
    ...qty,
    ...sauceSel,
    ...(selectedBread ? { [selectedBread]: 1 } : {}),
  };

  // hide violations until the user starts picking something
  const hasSelection = Object.values(selection).some((q) => q > 0);
  const violations = hasSelection
    ? validate(selection, menu?.groups ?? [], menu?.rules ?? [])
    : [];

  const breakdown = menu ? price(selection, menu) : null;

  const clearSelection = () => {
    setSelectedBread(null);
    setQty({});
    setSauceSel({});
  };

  // fetch menu
  useEffect(() => {
    getCatalog()
      .then((catalog) => setMenu(catalog.menu))
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Something went wrong"),
      );
  }, []);

  // auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const pickedIds = new Set(
    Object.keys(selection).filter((id) => selection[id] > 0),
  );

  // --- rule helpers ---
  const optionName = (id: string) =>
    menu?.groups.flatMap((g) => g.options).find((o) => o.id === id)?.name ?? id;

  const breadOption = menu?.groups
    .find((g) => g.id === "bread")
    ?.options.find((o) => o.id === selectedBread);
  // Chips in the cart: everything except the bread, which names the item.
  const cartOptions: CartItemOption[] = Object.keys(selection)
    .filter((id) => selection[id] > 0 && id !== selectedBread)
    .map((id) => ({ id, name: optionName(id), qty: selection[id] }));

  const requiresRuleFor = (optionId: string) =>
    menu?.rules.find(
      (r): r is RequiresRule =>
        r.type === "requires" && r.triggerOptionId === optionId,
    );

  const unmetRequires = (optionId: string) => {
    const rule = requiresRuleFor(optionId);
    return rule && !rule.requiredOptionIds.some((id) => pickedIds.has(id))
      ? rule
      : undefined;
  };

  // drop sauces whose requirement is no longer met
  const orphanedSauces = Object.keys(sauceSel).filter(
    (id) => sauceSel[id] > 0 && unmetRequires(id),
  );
  if (orphanedSauces.length > 0) {
    setSauceSel((prev) => {
      const next = { ...prev };
      orphanedSauces.forEach((id) => delete next[id]);
      return next;
    });
    const id = orphanedSauces[0];
    const required = unmetRequires(id)!.requiredOptionIds.map(optionName);
    setToast(`${optionName(id)} removed — requires ${required.join(" or ")}`);
  }

  if (error) {
    return (
      <div>
        <h2>{error}</h2>
      </div>
    );
  }

  // --- validation (engine) ---

  const ruleById = (id?: string) => menu?.rules.find((r) => r.id === id);

  // rule violations carry a ruleId only — attach them to the trigger's group
  const violationGroupId = (v: Violation) => {
    if (v.groupId) return v.groupId;
    const rule = ruleById(v.ruleId);
    return menu?.groups.find((g) =>
      g.options.some((o) => o.id === rule?.triggerOptionId),
    )?.id;
  };

  // engine messages use raw ids for rules — turn them into readable text
  const violationText = (v: Violation) => {
    const rule = ruleById(v.ruleId);
    if (!rule) return v.message;
    const trigger = optionName(rule.triggerOptionId);
    if (rule.type === "requires") {
      return `${trigger} requires ${rule.requiredOptionIds.map(optionName).join(" or ")}`;
    }
    if (rule.type === "excludes") {
      const conflicts = rule.excludedOptionIds
        .filter((id) => pickedIds.has(id))
        .map(optionName);
      return `${trigger} can't be combined with ${conflicts.join(" or ")}`;
    }
    return v.message;
  };

  // --- shared section shell: header, body, error footer ---
  const renderSection = (
    group: MenuGroup,
    {
      badges,
      counter,
      children,
    }: { badges: ReactNode; counter: ReactNode; children: ReactNode },
  ) => {
    const errors = violations
      .filter((v) => violationGroupId(v) === group.id)
      .map(violationText);
    const valid = errors.length === 0;
    const errorId = `${group.id}-error`;

    return (
      <section
        key={group.id}
        aria-labelledby={`${group.id}-title`}
        aria-describedby={valid ? undefined : errorId}
        aria-invalid={!valid}
        // no overflow-hidden here: it would clip the sauce lock tooltips
        className={`rounded-[14px] border bg-white transition-colors duration-150 ${
          valid ? "border-[#E5E5E5]" : "border-[#F1C4C4]"
        }`}
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={`${group.id}-title`}
                className="text-base font-bold text-[#1F1F1F]"
              >
                {group.name}
              </h2>
              {badges}
            </div>
            <span
              aria-live="polite"
              className={`shrink-0 text-[13px] font-semibold tabular-nums transition-colors duration-150 ${
                valid ? "text-neutral-700" : "text-[#B42318]"
              }`}
            >
              {counter}
            </span>
          </div>
          {children}
        </div>

        {/* error footer — validation engine */}
        <div className="overflow-hidden rounded-b-[14px]">
          <div
            className={`grid transition-[grid-template-rows] duration-150 ease-out ${
              valid ? "grid-rows-[0fr]" : "grid-rows-[1fr]"
            }`}
          >
            <div className="overflow-hidden" aria-hidden={valid}>
              <div
                id={errorId}
                role="alert"
                className="space-y-1 border-t border-[#F5CACA] bg-[#FDECEC] px-4 py-3 text-[13px] text-[#B42318] sm:px-5"
              >
                {errors.map((msg) => (
                  <p key={msg}>{msg}</p>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  };

  const badge = (text: ReactNode) => (
    <span className="rounded-full border border-[#E5E5E5] bg-[#F0F0F0] px-2 py-0.5 text-xs text-neutral-600">
      {text}
    </span>
  );

  const priceLabel = (price: number) =>
    price === 0 ? "Included" : `+${price}`;

  const checkMark = (checked: boolean, shape: string) => (
    <span
      aria-hidden="true"
      className={`flex size-4.5 items-center justify-center transition-colors duration-150 ${shape} ${
        checked
          ? "bg-[#B5461B] text-white"
          : "border-[1.5px] border-neutral-300 bg-white"
      }`}
    >
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );

  // --- bread: single choice ---
  const renderBread = (group: MenuGroup) => {
    const max = group.max ?? 1;

    return renderSection(group, {
      badges: badge(`Pick ${max}`),
      counter: `${selectedBread ? 1 : 0} / ${max}`,
      children: (
        <div
          role="radiogroup"
          aria-labelledby={`${group.id}-title`}
          className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {group.options.map((option) => {
            const soldOut = option.stock === 0;
            const lowStock = option.stock !== undefined && option.stock <= 3;
            const checked = selectedBread === option.id;

            return (
              <label
                key={option.id}
                className={`relative flex h-17.5 items-center gap-3 rounded-[10px] border bg-white p-3 transition-[border-color,background-color,box-shadow] duration-150 has-focus-visible:ring-2 has-focus-visible:ring-[#B5461B]/40 has-focus-visible:ring-offset-2 ${
                  soldOut
                    ? "cursor-not-allowed border-[#E5E5E5] opacity-50"
                    : checked
                      ? "cursor-pointer border-2 border-[#B5461B] bg-[#FFF5F0] p-2.75"
                      : "cursor-pointer border-[#E5E5E5] hover:border-neutral-400 hover:shadow-sm"
                }`}
              >
                <input
                  type="radio"
                  name={group.id}
                  value={option.id}
                  checked={checked}
                  disabled={soldOut}
                  onChange={() => setSelectedBread(option.id)}
                  className="sr-only"
                />
                <OptionImage src={option.image} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-[#1F1F1F]">
                    {option.name}
                  </span>
                  {option.stock !== undefined && (
                    <span
                      className={`block text-xs ${
                        lowStock && !soldOut
                          ? "font-medium text-[#C2410C]"
                          : "text-neutral-500"
                      }`}
                    >
                      {soldOut ? "Sold out" : `${option.stock} left`}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 self-start">
                  <span className="text-[13px] font-medium text-neutral-700 tabular-nums">
                    {priceLabel(option.price)}
                  </span>
                  {checkMark(checked, "rounded-full")}
                </span>
              </label>
            );
          })}
        </div>
      ),
    });
  };

  // --- eggs / protein / extras: quantity steppers ---
  const renderQuantity = (group: MenuGroup) => {
    const override = menu?.rules.find(
      (r) =>
        r.type === "overrideLimit" &&
        r.targetGroupId === group.id &&
        pickedIds.has(r.triggerOptionId),
    );
    const max =
      override?.type === "overrideLimit"
        ? override.max
        : (group.max ?? Infinity);
    const step = group.step ?? 1;
    const total = group.options.reduce((sum, o) => sum + (qty[o.id] ?? 0), 0);

    // Promo (extras only): every 3rd unit — the cheapest units are free.
    const promo = group.id === EXTRAS_GROUP_ID;
    const freeUnits = promo ? freeExtras(qty, group.options) : [];
    const saved = freeUnits.reduce((sum, o) => sum + o.price, 0);

    const changeQty = (id: string, delta: number) =>
      setQty((prev) => ({
        ...prev,
        [id]: Math.max(0, (prev[id] ?? 0) + delta),
      }));

    return renderSection(group, {
      badges: (
        <>
          {badge(
            <>
              {group.min}–{max}
              {step > 1 && ` · steps of ${step}`}
            </>,
          )}
          {promo && (
            <span className="rounded-full border border-[#BFE5CB] bg-[#E7F6EC] px-2 py-0.5 text-xs font-semibold text-[#1E7B3C]">
              Every 3rd cheapest free
            </span>
          )}
        </>
      ),
      counter: `${total} / ${max}`,
      children: (
        <>
          {saved > 0 && (
            <p
              aria-live="polite"
              className="mt-1.5 text-[13px] font-medium text-[#1E7B3C]"
            >
              You saved +{saved}
            </p>
          )}

          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {group.options.map((option) => {
              const q = qty[option.id] ?? 0;
              const remaining =
                option.stock !== undefined ? option.stock - q : undefined;
              const free = freeUnits.filter((o) => o.id === option.id).length;
              const canIncrease =
                total < max && (remaining === undefined || remaining > 0);

              return (
                <div
                  key={option.id}
                  role="group"
                  aria-label={option.name}
                  className={`rounded-[10px] border p-3.5 transition-[border-color,background-color,box-shadow] duration-150 ${
                    q > 0
                      ? "border-[#B5461B] bg-[#FFF5F0]"
                      : "border-[#E5E5E5] bg-white hover:border-neutral-400 hover:shadow-sm"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <OptionImage src={option.image} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] leading-snug font-bold wrap-break-word text-[#1F1F1F]">
                        {option.name}
                      </span>
                      {remaining !== undefined && (
                        <span className="block text-xs text-neutral-500">
                          {remaining > 0 ? `${remaining} more` : "None left"}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[13px] font-medium text-neutral-500 tabular-nums">
                        +{option.price}
                      </span>
                      {free > 0 && (
                        <span className="rounded-full border border-[#BFE5CB] bg-[#E7F6EC] px-1.5 py-px text-[11px] font-semibold text-[#1E7B3C]">
                          {free} free
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <StepButton
                      label={`Decrease ${option.name}`}
                      disabled={q === 0}
                      onClick={() => changeQty(option.id, -1)}
                    >
                      <Minus className="size-4" strokeWidth={2.5} />
                    </StepButton>
                    <span
                      aria-live="polite"
                      aria-label={`${option.name} quantity`}
                      className="w-6 overflow-hidden text-center text-[15px] font-semibold text-[#1F1F1F] tabular-nums"
                    >
                      <span key={q} className="qty-pop inline-block">
                        {q}
                      </span>
                    </span>
                    <StepButton
                      label={`Increase ${option.name}`}
                      disabled={!canIncrease}
                      onClick={() => changeQty(option.id, 1)}
                    >
                      <Plus className="size-4" strokeWidth={2.5} />
                    </StepButton>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ),
    });
  };

  // --- sauce: toggles with distinct-kind cap and requires-rule locks ---
  const renderSauce = (group: MenuGroup) => {
    const maxKinds = group.maxDistinct ?? 2;
    const perOption = group.maxPerOption ?? 1;
    const kinds = group.options.filter((o) => (sauceSel[o.id] ?? 0) > 0).length;
    const full = kinds >= maxKinds;

    const toggle = (id: string) =>
      setSauceSel((prev) => {
        const next = { ...prev };
        if (next[id]) delete next[id];
        else next[id] = perOption;
        return next;
      });

    return renderSection(group, {
      badges: badge(`Up to ${maxKinds} kinds · ${perOption} each`),
      counter: `${kinds} / ${maxKinds} kinds`,
      children: (
        <div
          role="group"
          aria-labelledby={`${group.id}-title`}
          className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {group.options.map((option) => {
            const checked = (sauceSel[option.id] ?? 0) > 0;
            const rule = requiresRuleFor(option.id);
            const locked = !checked && !!unmetRequires(option.id);
            const capped = !checked && full;
            const disabled = locked || capped;
            const reasonId = `${option.id}-lock-reason`;

            const requiredNames = rule?.requiredOptionIds.map(optionName) ?? [];
            const requiredGroup = rule
              ? menu?.groups.find((g) =>
                  g.options.some((o) => rule.requiredOptionIds.includes(o.id)),
                )
              : undefined;
            const subText = rule
              ? `Needs ${requiredNames.join(" or ")}`
              : option.stock === undefined
                ? "Unlimited"
                : `${option.stock} left`;

            return (
              <label
                key={option.id}
                className={`group/sauce relative flex min-h-20 items-start gap-3 rounded-[10px] border p-3.5 transition-[border-color,background-color,box-shadow,transform,opacity] duration-150 has-focus-visible:ring-2 has-focus-visible:ring-[#B5461B]/40 has-focus-visible:ring-offset-2 ${
                  disabled
                    ? "cursor-not-allowed border-[#E5E5E5] bg-white opacity-50"
                    : checked
                      ? "cursor-pointer border-[#B5461B] bg-[#FFF5F0] active:scale-[0.98]"
                      : "cursor-pointer border-[#E5E5E5] bg-white hover:border-neutral-400 hover:shadow-sm active:scale-[0.98]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  // capped: truly disabled. locked: stays focusable so
                  // screen readers can announce the reason.
                  disabled={capped}
                  aria-disabled={disabled || undefined}
                  aria-describedby={locked ? reasonId : undefined}
                  onChange={() => {
                    if (!disabled) toggle(option.id);
                  }}
                  className="sr-only"
                />
                <OptionImage src={option.image} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[15px] font-bold text-[#1F1F1F]">
                    <span className="truncate">{option.name}</span>
                    {locked && (
                      <Lock
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-neutral-500"
                      />
                    )}
                  </span>
                  <span className="block text-xs leading-snug text-neutral-500">
                    {subText}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-[13px] font-medium text-neutral-500 tabular-nums">
                    {priceLabel(option.price)}
                  </span>
                  {checkMark(checked, "rounded")}
                </span>

                {locked && (
                  <span
                    id={reasonId}
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-md bg-[#1F1F1F] px-2.5 py-1.5 text-xs whitespace-nowrap text-white opacity-0 shadow-md transition-opacity duration-150 group-hover/sauce:opacity-100 group-has-focus-visible/sauce:opacity-100"
                  >
                    Add {requiredNames.join(" or ")}{" "}
                    {requiredGroup?.name.toLowerCase() ?? ""} first
                  </span>
                )}
              </label>
            );
          })}
        </div>
      ),
    });
  };

  const renderGroup = (group: MenuGroup) =>
    group.id === "bread"
      ? renderBread(group)
      : group.id === "sauce"
        ? renderSauce(group)
        : renderQuantity(group);

  return (
    <main className="min-h-screen bg-[#F7F6F4]">
      <div className="mx-auto max-w-7xl px-4 pt-8 pb-80 sm:px-8 sm:pt-12 lg:pb-12">
        {/* === Header === */}
        <header className="relative overflow-hidden rounded-3xl bg-linear-to-br from-orange-700 to-amber-600 px-6 py-10 text-white shadow-lg shadow-orange-900/10 sm:px-10 sm:py-14">
          <div
            className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-white/10"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute right-24 -bottom-24 size-48 rounded-full bg-white/5"
            aria-hidden="true"
          />

          {menu?.eyebrow && (
            <p className="text-xs font-semibold tracking-[0.2em] text-orange-100 uppercase">
              {menu.eyebrow}
            </p>
          )}
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">
            {menu?.name ?? "Build Your Breakfast"}
          </h1>
          {menu?.tagline && (
            <p className="mt-3 max-w-md text-base text-orange-50 sm:text-lg">
              {menu.tagline}
            </p>
          )}
          {menu && (
            <div className="mt-6 inline-flex items-baseline gap-2 rounded-full bg-white/15 px-4 py-2 backdrop-blur-sm">
              <span className="text-sm text-orange-50">Starting at</span>
              <span className="text-xl font-bold tabular-nums">
                {menu.currency} {menu.basePrice}
              </span>
            </div>
          )}
        </header>

        {/* menu (left) + cart (right on desktop, bottom sheet on mobile) */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-6">
            {menu?.groups.map(renderGroup)}
          </div>

          <Cart
            key={editing?.id ?? "new"}
            editing={editing}
            selection={selection}
            image={breadOption?.image}
            options={cartOptions}
            currency={menu?.currency ?? ""}
            breakdown={breakdown}
            issues={[...new Set(violations.map(violationText))]}
            onClear={clearSelection}
            hasSelection={hasSelection}
            itemName={
              breadOption ? `${breadOption.name} breakfast` : (menu?.name ?? "Breakfast")
            }
            description={Object.keys(selection)
              .filter((id) => selection[id] > 0)
              .map((id) =>
                selection[id] > 1
                  ? `${selection[id]}× ${optionName(id)}`
                  : optionName(id),
              )
              .join(" · ")}
          />
        </div>
      </div>

      {/* toast */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center px-4 lg:top-auto lg:bottom-6"
      >
        {toast && (
          <p className="qty-pop rounded-lg bg-[#1F1F1F] px-4 py-2.5 text-[13px] font-medium text-white shadow-lg">
            {toast}
          </p>
        )}
      </div>
    </main>
  );
};

export default Break;
