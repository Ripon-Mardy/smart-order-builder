/**
 * Time-zone helpers built on Intl, so the zone comes from data
 * (menu.timeZone) and never from a hardcoded UTC offset.
 */

/** Read year/month/day/hour/minute/second of an instant in a time zone. */
const zonedParts = (epochMs: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(epochMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}:${get("second")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
};

/** Calendar date in the zone, "2026-11-21" — used for "orders on date". */
export const zonedDate = (epochMs: number, timeZone: string): string =>
  zonedParts(epochMs, timeZone).date;

/** Minutes since local midnight — used for "valid before 11:00" checks. */
export const zonedMinutes = (epochMs: number, timeZone: string): number =>
  zonedParts(epochMs, timeZone).minutes;

/** "11:00" → 660. */
export const parseHourMinute = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** The zone's UTC offset at that instant as "+06:00" (from Intl, not hardcoded). */
const zoneOffset = (epochMs: number, timeZone: string): string => {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(epochMs))
    .find((p) => p.type === "timeZoneName")?.value;
  const offset = name?.replace("GMT", "") ?? "";
  return offset === "" ? "+00:00" : offset;
};

/** ISO 8601 with the zone's offset, e.g. "2026-11-26T10:42:13+06:00" — for stored orders. */
export const zonedIso = (epochMs: number, timeZone: string): string => {
  const p = zonedParts(epochMs, timeZone);
  return `${p.date}T${p.time}${zoneOffset(epochMs, timeZone)}`;
};
