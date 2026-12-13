import type { Locale, TuitionBand } from "@/lib/schemas";

/* ------------------------------------------------------------------ *
 * Pure formatting, in the language's own digits.
 *
 * The design file writes Persian numbers with Persian digits — `۲۲٬۰۰۰`, `۱۵ ژانویهٔ ۲۰۲۷`,
 * `۳ دانشگاه` — and next-intl already renders every ICU count that way, so the amount and
 * date helpers have to follow or one Persian sentence ends up with two numeral systems in it.
 * Latin text inside a Persian sentence is still wrapped in `<bdi>` by the components, which is
 * what keeps `€۲۲٬۰۰۰` reading left-to-right inside an RTL line.
 * ------------------------------------------------------------------ */

const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: "€",
  USD: "$",
  CAD: "CAD ",
  GBP: "£",
  SEK: "SEK ",
  NOK: "NOK ",
  DKK: "DKK ",
  CHF: "CHF ",
};

/** ISO 639-1 instruction languages offered by the catalog and filter UI. */
export const SUPPORTED_LANGUAGES = ["en", "de", "nl", "fr", "it"] as const;

export function formatLanguageName(
  code: string,
  translate: (key: `languages.${(typeof SUPPORTED_LANGUAGES)[number]}`) => string,
): string {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(code)
    ? translate(`languages.${code as (typeof SUPPORTED_LANGUAGES)[number]}`)
    : code.toUpperCase();
}

const EN_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Long month names used by the admission block ("15 January 2027"). */
const EN_MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** Persian (Gregorian) month names, spelled as the design file spells them. */
const FA_MONTHS = [
  "ژانویهٔ", "فوریه", "مارس", "آوریل", "مهٔ", "ژوئن",
  "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر",
];

/** Grouped numbers: amounts (`۲۲٬۰۰۰` · `22,000`). */
const NUMBER_FORMATS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US"),
  fa: new Intl.NumberFormat("fa-IR"),
};

/** Ungrouped numbers: years and days, where `2027` must never become `۲٬۰۲۷`. */
const PLAIN_NUMBER_FORMATS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US", { useGrouping: false }),
  fa: new Intl.NumberFormat("fa-IR", { useGrouping: false }),
};

/** `22000` → `"22,000"` / `"۲۲٬۰۰۰"` in the language's own digits. */
export function formatNumber(value: number, locale: Locale = "en"): string {
  return NUMBER_FORMATS[locale].format(value);
}

/**
 * A number that must never be grouped: a year, or a rank.
 *
 * The design writes `تأسیس ۱۸۴۲` and `Founded 1842` — a year is a name, not a quantity — while the
 * students beside it are grouped (`۲۷٬۰۰۰`). One locale's digits, none of its separators.
 */
export function formatPlainNumber(value: number, locale: Locale = "en"): string {
  return PLAIN_NUMBER_FORMATS[locale].format(value);
}

/** `(22000, "EUR", "fa")` → `"€22,000"` / `"€۲۲٬۰۰۰"`. Unknown currencies keep their ISO code. */
export function formatAmount(amount: number, currency: string, locale: Locale = "en"): string {
  const symbol = CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency.toUpperCase()} `;
  return `${symbol}${formatNumber(amount, locale)}`;
}

/** A short date, `2027-01-15` → `"15 Jan 2027"` / `"۱۵ ژانویهٔ ۲۰۲۷"`. */
export function formatDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const months = locale === "fa" ? FA_MONTHS : EN_MONTHS;
  const plain = PLAIN_NUMBER_FORMATS[locale];
  return `${plain.format(day)} ${months[month - 1]} ${plain.format(year)}`;
}

/** A long date for the admission block, `2027-01-15` → `"15 January 2027"` / `"۱۵ ژانویهٔ ۲۰۲۷"`. */
export function formatDateLong(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const months = locale === "fa" ? FA_MONTHS : EN_MONTHS_LONG;
  const plain = PLAIN_NUMBER_FORMATS[locale];
  return `${plain.format(day)} ${months[month - 1]} ${plain.format(year)}`;
}

/**
 * Season words the sample programme-start terms use, so `"Fall 2027"` can be read in Persian.
 * A closed vocabulary of four words — anything else is left alone (see below).
 */
const FA_SEASONS: Record<string, string> = {
  fall: "پاییز",
  autumn: "پاییز",
  spring: "بهار",
  summer: "تابستان",
  winter: "زمستان",
};

/**
 * A programme's start term, `"Fall 2027"` → `"Fall 2027"` / `"پاییز ۲۰۲۷"`.
 *
 * `program_deadlines.term_label` is a single free-text column — unlike the notes on the same row it
 * has no per-language pair — so the seed writes it in English and the Persian page has to translate
 * it here. Only the four season words are translated, and a label we do not recognise comes back
 * unchanged: guessing at what a free-text term means would be worse than showing it as published.
 */
export function formatTermLabel(term: string, locale: Locale = "en"): string {
  const match = /^([A-Za-z]+)\s+(\d{4})$/.exec(term.trim());
  if (locale !== "fa" || !match) return term;
  const [, word, year] = match;
  if (!word || !year) return term;
  const season = FA_SEASONS[word.toLowerCase()];
  if (!season) return term;
  return `${season} ${PLAIN_NUMBER_FORMATS.fa.format(Number(year))}`;
}

/**
 * Duration in whole years when the number of months divides evenly, otherwise months.
 * `24` → `2` (the card shows "2 years"), `18` → not even, so the caller uses months.
 */
export function durationInYears(months: number | null): number | null {
  if (months === null || months <= 0 || months % 12 !== 0) return null;
  return months / 12;
}

/**
 * `YYYY-MM-DD` in the server's own timezone — the day the person doing the work is having.
 *
 * This exists because `toISOString().slice(0, 10)` is **UTC's** day: on this machine (+03:30) a reviewer
 * marking a profile verified at 01:00 on 17 October was recorded as "verified on 2026-10-16", because
 * UTC had not turned over yet. A date that is a claim about a person's day has to be that person's day.
 */
export function localIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * The euro band of a tuition filter, as a numeric range. `null` means "no bound".
 * Bands only ever match programmes priced in euro, which is what the UI note promises.
 */
export function bandToRange(band: TuitionBand): { min: number | null; max: number | null } {
  switch (band) {
    case "lt15000":
      return { min: null, max: 15000 };
    case "lt25000":
      return { min: 15000, max: 25000 };
    case "gt25000":
      return { min: 25000, max: null };
    case "any":
    default:
      return { min: null, max: null };
  }
}
