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
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}:${get("second")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
};

export const zonedDate = (epochMs: number, timeZone: string): string =>
  zonedParts(epochMs, timeZone).date;

export const zonedMinutes = (epochMs: number, timeZone: string): number =>
  zonedParts(epochMs, timeZone).minutes;

export const parseHourMinute = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const zoneOffset = (epochMs: number, timeZone: string): string => {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  })
    .formatToParts(new Date(epochMs))
    .find((p) => p.type === "timeZoneName")?.value;
  const offset = name?.replace("GMT", "") ?? "";
  return offset === "" ? "+00:00" : offset;
};

export const zonedIso = (epochMs: number, timeZone: string): string => {
  const p = zonedParts(epochMs, timeZone);
  return `${p.date}T${p.time}${zoneOffset(epochMs, timeZone)}`;
};
