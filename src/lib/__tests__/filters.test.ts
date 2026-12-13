import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  activeFilterCount,
  buildFilterChips,
  filtersToQuery,
  filtersToSearchQuery,
  filtersToSearchString,
  pickFeaturedProgram,
  pickNextDeadline,
  readFilters,
  toggleCountry,
  toggleDegree,
  toggleField,
  type SearchFilters,
} from "../filters";

const labels = {
  fieldName: (slug: string) => (slug === "computer-science" ? "علوم کامپیوتر" : slug),
  countryCount: (count: number) => `${count} countries`,
  degreeLevel: (degree: string) => degree,
  tuition: (band: string) => band,
  language: (code: string) => code,
};

describe("reading filters from the URL", () => {
  it("takes defaults when nothing is set", () => {
    expect(readFilters({})).toEqual(EMPTY_FILTERS);
  });

  it("reads repeated and comma-separated values", () => {
    const filters = readFilters({
      country: ["nl", "de"],
      field: "computer-science,data-science",
      degree: "master",
      tuition: "lt25000",
      language: "EN",
      sort: "tuition_asc",
      page: "3",
    });

    expect(filters.countries).toEqual(["NL", "DE"]);
    expect(filters.fields).toEqual(["computer-science", "data-science"]);
    expect(filters.degrees).toEqual(["master"]);
    expect(filters.tuition).toBe("lt25000");
    expect(filters.language).toBe("en");
    expect(filters.sort).toBe("tuition_asc");
    expect(filters.page).toBe(3);
  });

  it("ignores a value it does not know instead of failing the page", () => {
    const filters = readFilters({ tuition: "free", sort: "cheapest", page: "-4" });
    expect(filters.tuition).toBe("any");
    expect(filters.sort).toBe("best_match");
    expect(filters.page).toBe(1);
  });
});

describe("writing filters back into a URL", () => {
  it("omits defaults so links stay short", () => {
    expect(filtersToQuery(EMPTY_FILTERS)).toEqual({});
    expect(filtersToSearchString(EMPTY_FILTERS)).toBe("");
  });

  it("round-trips a full selection", () => {
    const filters: SearchFilters = {
      q: "delft",
      countries: ["NL"],
      fields: ["computer-science"],
      degrees: ["master", "phd"],
      tuition: "lt25000",
      language: "en",
      sort: "name_asc",
      page: 2,
    };

    const query = filtersToQuery(filters);
    expect(query).toEqual({
      q: "delft",
      country: "NL",
      field: "computer-science",
      degree: "master,phd",
      tuition: "lt25000",
      language: "en",
      sort: "name_asc",
      page: "2",
    });

    expect(readFilters(query)).toEqual(filters);
  });

  it("hands the database layer exactly what the UI is showing", () => {
    const filters = readFilters({ country: "nl", degree: "master", tuition: "gt25000" });
    const query = filtersToSearchQuery(filters, "fa");

    expect(query.countries).toEqual(["NL"]);
    expect(query.degrees).toEqual(["master"]);
    expect(query.tuition).toBe("gt25000");
    expect(query.locale).toBe("fa");
    expect(query.page).toBe(1);
  });
});

describe("toggles", () => {
  it("adds and removes one value at a time and resets the page", () => {
    const start = { ...EMPTY_FILTERS, page: 4 };

    const withCountry = toggleCountry(start, "nl");
    expect(withCountry.countries).toEqual(["NL"]);
    expect(withCountry.page).toBe(1);
    expect(toggleCountry(withCountry, "NL").countries).toEqual([]);

    expect(toggleField(start, "computer-science").fields).toEqual(["computer-science"]);
    expect(toggleDegree(start, "master").degrees).toEqual(["master"]);
  });
});

describe("active filter count", () => {
  it("counts every control the user can see", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(
      activeFilterCount({
        ...EMPTY_FILTERS,
        countries: ["NL", "DE"],
        degrees: ["master"],
        tuition: "lt15000",
        language: "en",
      }),
    ).toBe(5);
  });
});

describe("the programme a card leads with", () => {
  // The real shape the seed writes: one university with a cheap bachelor's, a mid master's
  // and an expensive master's, so every narrowing step has something to choose between.
  const rows = [
    { name: "MSc Computer Science", fieldSlug: "computer-science", degreeLevel: "bachelor" as const, languages: ["en"], tuitionAmount: "12500.00", tuitionCurrency: "EUR" },
    { name: "MSc Data Science", fieldSlug: "data-science", degreeLevel: "master" as const, languages: ["en"], tuitionAmount: "18500.00", tuitionCurrency: "EUR" },
    { name: "MSc Business Administration", fieldSlug: "business-administration", degreeLevel: "master" as const, languages: ["en", "de"], tuitionAmount: "27500.00", tuitionCurrency: "EUR" },
    { name: "MSc Mechanical Engineering", fieldSlug: "mechanical-engineering", degreeLevel: "master" as const, languages: ["de"], tuitionAmount: null, tuitionCurrency: null },
  ];

  const choose = (overrides: Partial<SearchFilters> = {}) =>
    pickFeaturedProgram(rows, { ...EMPTY_FILTERS, ...overrides })?.name;

  it("takes the first programme when nothing is filtered", () => {
    expect(choose()).toBe("MSc Computer Science");
  });

  it("prefers the filtered field and the filtered degree", () => {
    expect(choose({ fields: ["data-science"] })).toBe("MSc Data Science");
    expect(choose({ degrees: ["master"] })).toBe("MSc Data Science");
    expect(choose({ fields: ["computer-science"], degrees: ["master"] })).toBe(
      "MSc Computer Science", // nothing matches both, so the field wins
    );
  });

  it("leads with a programme inside the tuition band, not a cheaper one", () => {
    // The bug this guards: filtering "over €25,000" must not caption the card "€12,500".
    expect(choose({ tuition: "gt25000" })).toBe("MSc Business Administration");
    expect(choose({ tuition: "lt15000" })).toBe("MSc Computer Science");
    // The bands partition the range: "up to €25,000" means €15,000–25,000, not "under 25 000".
    expect(choose({ tuition: "lt25000" })).toBe("MSc Data Science");
  });

  it("never picks a programme priced in another currency for a euro band", () => {
    // The cheaper row is in francs and comes first; the band compares euro only.
    const withFrancs = [
      { name: "CHF programme", fieldSlug: "computer-science", degreeLevel: "master" as const, languages: ["en"], tuitionAmount: "500.00", tuitionCurrency: "CHF" },
      { name: "EUR programme", fieldSlug: "computer-science", degreeLevel: "master" as const, languages: ["en"], tuitionAmount: "9000.00", tuitionCurrency: "EUR" },
    ];

    expect(pickFeaturedProgram(withFrancs, { ...EMPTY_FILTERS, tuition: "lt15000" })?.name).toBe(
      "EUR programme",
    );
  });

  it("prefers a programme taught in the filtered language", () => {
    expect(choose({ language: "de" })).toBe("MSc Business Administration");
  });

  it("falls back to some programme rather than showing none", () => {
    expect(choose({ fields: ["architecture"] })).toBe("MSc Computer Science");
    expect(pickFeaturedProgram([], EMPTY_FILTERS)).toBeNull();
  });
});

describe("chips", () => {
  it("collapses the countries into one chip and keeps each of the others", () => {
    const chips = buildFilterChips(
      {
        ...EMPTY_FILTERS,
        countries: ["NL", "DE"],
        fields: ["computer-science"],
        degrees: ["master"],
        tuition: "lt25000",
      },
      labels,
    );

    // The field chip carries the catalogue name, not the slug: the Persian chip has to read
    // "علوم کامپیوتر", and the slug would leak English into the RTL page.
    expect(chips.map((chip) => chip.label)).toEqual([
      "علوم کامپیوتر",
      "master",
      "2 countries",
      "lt25000",
    ]);
  });

  it("counts two countries as two active filters although they are one chip", () => {
    const filters: SearchFilters = {
      ...EMPTY_FILTERS,
      countries: ["NL", "DE", "SE"],
      fields: ["computer-science"],
      degrees: ["master"],
    };

    expect(activeFilterCount(filters)).toBe(5); // the design's "Filters · 5 active"
    expect(buildFilterChips(filters, labels)).toHaveLength(3);
  });

  it("removes exactly the filter the chip stands for", () => {
    const filters: SearchFilters = {
      ...EMPTY_FILTERS,
      countries: ["NL", "DE"],
      degrees: ["master", "phd"],
    };
    const chips = buildFilterChips(filters, labels);

    const countriesChip = chips.find((chip) => chip.key === "countries");
    expect(countriesChip?.filters.countries).toEqual([]);
    expect(countriesChip?.filters.degrees).toEqual(["master", "phd"]);

    const masterChip = chips.find((chip) => chip.key === "degree:master");
    expect(masterChip?.filters.degrees).toEqual(["phd"]);
  });

  it("returns no chips for an empty selection", () => {
    expect(buildFilterChips(EMPTY_FILTERS, labels)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ *
 * The query string is hand-editable, and a shared or crawled link is not the reader's mistake.
 *
 * Everything `universitySearchQuerySchema` would reject used to travel from the URL into the search
 * query, throw a `ZodError` inside a server component, and render the full-page "Something went
 * wrong" screen — reachable from a search engine, unfixable from the UI. Each of these was one such
 * URL, and each must degrade to "that filter was not applied" instead.
 * ------------------------------------------------------------------ */
describe("a filter value the contract would refuse", () => {
  it("is dropped rather than thrown at the reader", () => {
    const cases: Record<string, string>[] = [
      { q: "a" }, // shorter than the schema's 2 characters
      { q: "x".repeat(81) }, // longer than its 80
      { degree: "diploma" },
      { country: "USA" }, // not a two-letter code
      { language: "english" }, // not ISO 639-1
      { field: "Not-A-Slug" },
      { page: "9999" }, // past the schema's ceiling
      { page: "-3" },
    ];

    for (const params of cases) {
      const filters = readFilters(params);
      // The point is not which value was dropped but that the page can still be built from this state.
      expect(() => filtersToSearchQuery(filters, "en")).not.toThrow();
    }
  });

  it("keeps the values around it, so one bad parameter does not clear the search", () => {
    const filters = readFilters({ q: "delft", country: "USA,nl", degree: "diploma,master" });

    expect(filters.q).toBe("delft");
    expect(filters.countries).toEqual(["NL"]);
    expect(filters.degrees).toEqual(["master"]);
  });

  it("caps how many values one URL can turn into", () => {
    const many = Array.from({ length: 50 }, () => "NL").join(",");
    expect(readFilters({ country: many }).countries).toHaveLength(10);
    expect(() => filtersToSearchQuery(readFilters({ country: many }), "en")).not.toThrow();
  });
});

describe("picking the next deadline", () => {
  const dl = (closesOn: string | null, audience: "domestic" | "international" = "international") => ({
    audience,
    termLabel: "Fall 2027",
    closesOn,
    isSample: false,
    sourceUrl: "https://uni.example/deadlines",
  });

  it("excludes past deadlines and picks the soonest upcoming one", () => {
    const picked = pickNextDeadline(
      [dl("2026-07-15"), dl("2027-05-01"), dl("2027-01-15")],
      "2026-12-13",
    );
    expect(picked?.closesOn).toBe("2027-01-15");
  });

  it("prefers international on a date tie and returns null when all deadlines have passed", () => {
    const tied = pickNextDeadline(
      [dl("2027-03-01", "domestic"), dl("2027-03-01", "international")],
      "2026-12-13",
    );
    expect(tied?.audience).toBe("international");
    expect(pickNextDeadline([dl("2026-09-15")], "2026-12-13")).toBeNull();
  });
});
