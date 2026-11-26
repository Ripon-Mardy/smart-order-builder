export const divideHalfUp = (n: number, d: number): number =>
  Math.floor((2 * n + d) / (2 * d));

export const percentOf = (amount: number, percent: number): number =>
  divideHalfUp(amount * percent, 100);

export const roundToWholeBdt = (amount: number): number =>
  divideHalfUp(amount, 100) * 100;

const groupThousands = (whole: number): string =>
  String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const formatBdt = (amount: number): string => {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / 100);
  const paisa = String(abs % 100).padStart(2, "0");
  return `${sign}${groupThousands(whole)}.${paisa}`;
};

export const formatWholeBdt = (amount: number): string =>
  `${amount < 0 ? "-" : ""}${groupThousands(Math.floor(Math.abs(amount) / 100))}`;

export const formatBdtCompact = (amount: number): string =>
  amount % 100 === 0 ? formatWholeBdt(amount) : formatBdt(amount);
