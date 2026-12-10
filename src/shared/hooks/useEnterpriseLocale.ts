import { useEffect, useState } from "react";
import API from "../../services/http";
import {
  DEFAULT_DISPLAY_LOCALE,
  toDisplayLocale,
  type DisplayLocale,
} from "../utils/dateTimeFormat";

let cached: DisplayLocale | null = null;
let pending: Promise<DisplayLocale> | null = null;

function loadEnterpriseLocale(): Promise<DisplayLocale> {
  if (cached) return Promise.resolve(cached);
  pending ??= API.get<{ timeZone?: string; defaultLanguage?: string; dateFormat?: string }>("/enterpriseSettings")
    .then((response) => {
      cached = toDisplayLocale(response.data);
      return cached;
    })
    .catch(() => DEFAULT_DISPLAY_LOCALE)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Call after Enterprise settings are saved so the next render picks up the new locale. */
export function invalidateEnterpriseLocale(): void {
  cached = null;
}

/**
 * Enterprise time zone and locale for displaying dates (fetched once per session).
 * Returns the defaults (en-IN, Asia/Kolkata) until the settings load or if they fail.
 */
export function useEnterpriseLocale(): DisplayLocale {
  const [display, setDisplay] = useState<DisplayLocale>(cached ?? DEFAULT_DISPLAY_LOCALE);

  useEffect(() => {
    let active = true;
    loadEnterpriseLocale().then((value) => {
      if (active) setDisplay(value);
    });
    return () => {
      active = false;
    };
  }, []);

  return display;
}
