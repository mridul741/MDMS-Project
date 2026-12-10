/** Date formats an Enterprise Admin can choose (mirrors EnterpriseDateFormats.cs). */
export const DATE_FORMATS = ["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** Locale settings used to display dates and times (from Enterprise settings). */
export interface DisplayLocale {
  /** BCP 47 locale, e.g. "en-IN". */
  locale: string;
  /** IANA time zone, e.g. "Asia/Kolkata". */
  timeZone: string;
  /** Date pattern for the date part; defaults to "DD MMM YYYY". */
  dateFormat?: DateFormat;
}

export const DEFAULT_DISPLAY_LOCALE: DisplayLocale = Object.freeze({
  locale: "en-IN",
  timeZone: "Asia/Kolkata",
  dateFormat: "DD MMM YYYY",
});

function isDateFormat(value: unknown): value is DateFormat {
  return typeof value === "string" && (DATE_FORMATS as readonly string[]).includes(value);
}

const LANGUAGE_NAME_TO_LOCALE: Record<string, string> = {
  english: "en-IN",
  hindi: "hi-IN",
  kannada: "kn-IN",
};

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function normalizeLocale(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return DEFAULT_DISPLAY_LOCALE.locale;
  const byName = LANGUAGE_NAME_TO_LOCALE[trimmed.toLowerCase()];
  if (byName) return byName;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([trimmed]).length
      ? trimmed
      : DEFAULT_DISPLAY_LOCALE.locale;
  } catch {
    return DEFAULT_DISPLAY_LOCALE.locale;
  }
}

/** Builds a safe DisplayLocale from raw settings, falling back to the defaults. */
export function toDisplayLocale(settings: {
  timeZone?: string;
  timezone?: string;
  defaultLanguage?: string;
  language?: string;
  dateFormat?: string;
} | null | undefined): DisplayLocale {
  const timeZone = settings?.timeZone ?? settings?.timezone ?? "";
  return {
    locale: normalizeLocale(settings?.defaultLanguage ?? settings?.language),
    timeZone: isValidTimeZone(timeZone) ? timeZone : DEFAULT_DISPLAY_LOCALE.timeZone,
    dateFormat: isDateFormat(settings?.dateFormat) ? settings.dateFormat : DEFAULT_DISPLAY_LOCALE.dateFormat,
  };
}

function toDate(value: Date | string | number): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date part only, in the enterprise time zone and date format, e.g. "10 Dec 2026" or "10/12/2026". */
export function formatDate(value: Date | string | number, display: DisplayLocale): string {
  const date = toDate(value);
  if (!date) return "—";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: display.timeZone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const { day, month, year } = parts;
  switch (display.dateFormat ?? DEFAULT_DISPLAY_LOCALE.dateFormat) {
    case "DD/MM/YYYY":
      return `${day}/${month}/${year}`;
    case "MM/DD/YYYY":
      return `${month}/${day}/${year}`;
    case "YYYY-MM-DD":
      return `${year}-${month}-${day}`;
    default: {
      const monthName = new Intl.DateTimeFormat(display.locale, {
        timeZone: display.timeZone,
        month: "short",
      }).format(date);
      return `${day} ${monthName} ${year}`;
    }
  }
}

/** e.g. "10 Dec 2026, 8:42:05 pm IST" in the enterprise time zone, locale and date format. */
export function formatDateTime(value: Date | string | number, display: DisplayLocale): string {
  const date = toDate(value);
  if (!date) return "—";
  const time = new Intl.DateTimeFormat(display.locale, {
    timeZone: display.timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(date);
  return `${formatDate(date, display)}, ${time}`;
}

/** Today's date (YYYY-MM-DD) in the given time zone, for date inputs and day filters. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** e.g. "8:42:05 pm" in the enterprise time zone. */
export function formatTime(value: Date | string | number, display: DisplayLocale): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(display.locale, {
    timeZone: display.timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

/** "just now", "45 s ago", "3 min ago", "2 h ago" relative to `now`. */
export function formatAge(value: Date | string | number, now: Date | number = Date.now()): string {
  const then = value instanceof Date ? value.getTime() : new Date(value).getTime();
  const nowMs = now instanceof Date ? now.getTime() : now;
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, Math.round((nowMs - then) / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
