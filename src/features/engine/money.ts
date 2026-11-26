/**
 * Money helpers. Every amount is an integer number of poisha (1 BDT = 100).
 * No function here ever multiplies or divides a BDT float.
 */

/** Integer division that rounds half up: n / d, with .5 going up. */
export const divideHalfUp = (n: number, d: number): number =>
  Math.floor((2 * n + d) / (2 * d));

/** `percent`% of an amount, rounded half up to the poisha. */
export const percentOf = (amount: number, percent: number): number =>
  divideHalfUp(amount * percent, 100);

/** Round to a whole BDT (half up); the result is still in poisha. */
export const roundToWholeBdt = (amount: number): number => divideHalfUp(amount, 100) * 100;

/** 1234567 → "1,234,567" (integer only, so no float formatting surprises). */
const groupThousands = (whole: number): string =>
  String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** 165950 → "1,659.50" — for showing poisha as BDT with paisa. */
export const formatBdt = (amount: number): string => {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / 100);
  const paisa = String(abs % 100).padStart(2, "0");
  return `${sign}${groupThousands(whole)}.${paisa}`;
};

/** 158500 → "1,585" — for amounts already rounded to whole BDT. */
export const formatWholeBdt = (amount: number): string =>
  `${amount < 0 ? "-" : ""}${groupThousands(Math.floor(Math.abs(amount) / 100))}`;

/** 6000 → "60", 6050 → "60.50" — option prices, where most are whole BDT. */
export const formatBdtCompact = (amount: number): string =>
  amount % 100 === 0 ? formatWholeBdt(amount) : formatBdt(amount);
