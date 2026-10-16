import { describe, expect, it } from "vitest";
import {
  bandToRange,
  durationInYears,
  formatAmount,
  formatDate,
  formatDateLong,
  formatNumber,
  formatTermLabel,
  localIsoDate,
} from "../format";

describe("money formatting", () => {
  it("keeps Latin digits and the currency symbol in English", () => {
    expect(formatAmount(22000, "EUR", "en")).toBe("€22,000");
    expect(formatAmount(1200.5, "EUR", "en")).toBe("€1,200.5");
    expect(formatAmount(155000, "SEK", "en")).toBe("SEK 155,000");
  });

  it("writes Persian digits in Persian, the way the design file does", () => {
    // The design spells these exactly as `۲۲٬۰۰۰` and `۱۵۵٬۰۰۰` (copy.md, Results · Persian RTL).
    expect(formatAmount(22000, "EUR", "fa")).toBe("€۲۲٬۰۰۰");
    expect(formatAmount(155000, "SEK", "fa")).toBe("SEK ۱۵۵٬۰۰۰");
    expect(formatNumber(3, "fa")).toBe("۳");
  });

  it("falls back to the ISO code for a currency we have no symbol for", () => {
    expect(formatAmount(5000, "ISK", "en")).toBe("ISK 5,000");
    expect(formatAmount(5000, "ISK", "fa")).toBe("ISK ۵٬۰۰۰");
  });
});

describe("date formatting", () => {
  it("uses English months with Latin digits", () => {
    expect(formatDate("2027-01-15", "en")).toBe("15 Jan 2027");
    expect(formatDateLong("2027-01-15", "en")).toBe("15 January 2027");
  });

  it("uses Persian month names and Persian digits, without a thousands separator in the year", () => {
    expect(formatDate("2027-01-15", "fa")).toBe("۱۵ ژانویهٔ ۲۰۲۷");
    expect(formatDate("2027-05-31", "fa")).toBe("۳۱ مهٔ ۲۰۲۷");
    expect(formatDateLong("2027-01-15", "fa")).toBe("۱۵ ژانویهٔ ۲۰۲۷");
  });

  it("passes an unparseable value through instead of inventing a date", () => {
    expect(formatDate("not-a-date", "en")).toBe("not-a-date");
  });
});

describe("term labels", () => {
  it("translates the four season words the sample deadlines use, in Persian digits", () => {
    expect(formatTermLabel("Fall 2027", "fa")).toBe("پاییز ۲۰۲۷");
    expect(formatTermLabel("Winter 2027", "fa")).toBe("زمستان ۲۰۲۷");
    expect(formatTermLabel("Spring 2028", "fa")).toBe("بهار ۲۰۲۸");
    expect(formatTermLabel("Summer 2028", "fa")).toBe("تابستان ۲۰۲۸");
    expect(formatTermLabel("Autumn 2028", "fa")).toBe("پاییز ۲۰۲۸");
  });

  it("leaves the label as published in English", () => {
    expect(formatTermLabel("Fall 2027", "en")).toBe("Fall 2027");
    expect(formatTermLabel("Fall 2027")).toBe("Fall 2027");
  });

  it("shows an unrecognised label unchanged rather than guessing a translation", () => {
    expect(formatTermLabel("Semester 1 2027", "fa")).toBe("Semester 1 2027");
    expect(formatTermLabel("Rolling admissions", "fa")).toBe("Rolling admissions");
    expect(formatTermLabel("Fall", "fa")).toBe("Fall");
  });
});

describe("durationInYears", () => {
  it("converts whole years and refuses partial ones", () => {
    expect(durationInYears(24)).toBe(2);
    expect(durationInYears(36)).toBe(3);
    expect(durationInYears(18)).toBeNull();
    expect(durationInYears(null)).toBeNull();
  });
});

describe("localIsoDate", () => {
  it("writes the day the caller's clock is on, not UTC's", () => {
    // 22:30 UTC on the 16th is 02:00 on the 17th in Tehran, where this project is reviewed.
    expect(localIsoDate(new Date(2026, 9, 17, 2, 0, 0))).toBe("2026-10-17");
    expect(localIsoDate(new Date(2026, 0, 5, 0, 0, 0))).toBe("2026-01-05");
  });
});

describe("tuition bands", () => {
  it("turns each band into the euro range the query uses", () => {
    expect(bandToRange("any")).toEqual({ min: null, max: null });
    expect(bandToRange("lt15000")).toEqual({ min: null, max: 15000 });
    expect(bandToRange("lt25000")).toEqual({ min: 15000, max: 25000 });
    expect(bandToRange("gt25000")).toEqual({ min: 25000, max: null });
  });

  it("gives the bands no gaps and no overlaps", () => {
    const under = bandToRange("lt15000");
    const middle = bandToRange("lt25000");
    const over = bandToRange("gt25000");
    expect(under.max).toBe(middle.min);
    expect(middle.max).toBe(over.min);
  });
});
