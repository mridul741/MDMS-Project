import type { AppLanguage } from "./translations";

const LANGUAGE_CODES: Record<Exclude<AppLanguage, "en">, string> = {
  kn: "kn",
  hi: "hi",
};

const CACHE_LIMIT = 5_000;
const translationCache = new Map<string, string>();

function cacheKey(language: AppLanguage, text: string) {
  return `${language}\u0000${text}`;
}

export function getCachedTranslation(language: AppLanguage, text: string): string | undefined {
  return translationCache.get(cacheKey(language, text));
}

export function canTranslateText(text: string): boolean {
  const value = text.trim();
  if (!value || !/[\p{L}]/u.test(value)) return false;
  if (/^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(value)) return false;
  if (/^(https?:\/\/|www\.)/i.test(value)) return false;
  if (/^[A-Z]{1,5}[-_]?[0-9]{2,}$/i.test(value)) return false;
  return true;
}

export async function translateBatch(
  language: AppLanguage,
  texts: string[],
): Promise<Map<string, string>> {
  const endpoint = (import.meta.env.VITE_TRANSLATION_API_URL as string | undefined)?.trim() || "http://localhost:5000";
  if (!endpoint || language === "en") return new Map();

  const unique = Array.from(new Set(texts.map((text) => text.trim()).filter(canTranslateText)))
    .filter((text) => getCachedTranslation(language, text) === undefined);
  if (unique.length === 0) return new Map();

  const translated = new Map<string, string>();
  const url = `${endpoint.replace(/\/+$/, "")}/translate`;

  // LibreTranslate's standard endpoint accepts one source string per request.
  for (let offset = 0; offset < unique.length; offset += 8) {
    const batch = unique.slice(offset, offset + 8);
    await Promise.all(batch.map(async (source) => {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            q: source,
            source: "en",
            target: LANGUAGE_CODES[language],
            format: "text",
          }),
        });
        if (!response.ok) throw new Error(`Translation service returned ${response.status}.`);
        const result = await response.json() as { translatedText?: string };
        const value = result.translatedText?.trim();
        if (!value) return;
        translated.set(source, value);
        if (translationCache.size >= CACHE_LIMIT) translationCache.clear();
        translationCache.set(cacheKey(language, source), value);
      } catch (cause) {
        console.warn("Self-hosted translation is unavailable; using local translations where available.", cause);
      }
    }));
  }

  return translated;
}
