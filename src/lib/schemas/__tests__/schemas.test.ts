import { describe, expect, it } from "vitest";
import {
  CHAT_MAX_MESSAGES,
  HTTP_STATUS_BY_ERROR_CODE,
  admissionRequirementSchema,
  apiErrorSchema,
  buildApiError,
  chatFeedbackRequestSchema,
  chatRequestSchema,
  costCategorySchema,
  errorCodeSchema,
  parseUniversitySearchQuery,
  trustSchema,
  universityCardSchema,
  universitySearchQuerySchema,
  universitySearchResponseSchema,
} from "../index";

const UNIVERSITY_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

const trust = {
  sourceUrl: "https://www.wikidata.org/wiki/Q000000",
  lastVerified: "2026-10-10",
  verified: false,
  isSample: true,
  textTranslated: false,
};

const card = {
  id: UNIVERSITY_ID,
  slug: "sample-university-amsterdam",
  name: "Sample University Amsterdam",
  country: { code: "NL", name: "Netherlands" },
  city: "Amsterdam",
  summary: "Sample text used to check the card layout.",
  image: null,
  degrees: ["bachelor", "master"],
  fields: [{ slug: "computer-science", name: "Computer Science" }],
  bestRanking: null,
  featuredProgram: null,
  nextDeadline: null,
  trust,
};

describe("API error format", () => {
  it("accepts exactly the { code, message } shape", () => {
    const parsed = apiErrorSchema.parse({ code: "NOT_FOUND", message: "University not found" });
    expect(parsed).toEqual({ code: "NOT_FOUND", message: "University not found" });
  });

  it("rejects an unknown code so no route invents its own", () => {
    expect(apiErrorSchema.safeParse({ code: "SOMETHING_ELSE", message: "x" }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ code: "NOT_FOUND", message: "" }).success).toBe(false);
  });

  it("builds errors through the shared helper only", () => {
    expect(Object.keys(buildApiError("INTERNAL_ERROR", "Unexpected error"))).toEqual(["code", "message"]);
  });

  it("gives every error code an HTTP status", () => {
    for (const code of errorCodeSchema.options) {
      expect(HTTP_STATUS_BY_ERROR_CODE[code]).toBeGreaterThanOrEqual(400);
    }
  });
});

describe("cost categories", () => {
  it("covers the rows the design shows, including the application fee", () => {
    for (const category of ["tuition", "living", "insurance", "application_fee", "other"]) {
      expect(costCategorySchema.safeParse(category).success).toBe(true);
    }
    expect(costCategorySchema.safeParse("books").success).toBe(false);
  });
});

describe("data-trust block", () => {
  it("requires source, date and flags", () => {
    expect(trustSchema.safeParse(trust).success).toBe(true);
    expect(trustSchema.safeParse({ ...trust, sourceUrl: "not-a-url" }).success).toBe(false);
    expect(trustSchema.safeParse({ ...trust, lastVerified: "10/10/2026" }).success).toBe(false);
    // Not-yet-verified rows carry no date at all, and the UI prints "Not yet verified".
    expect(trustSchema.safeParse({ ...trust, lastVerified: null }).success).toBe(true);
    const withoutVerified = {
      sourceUrl: trust.sourceUrl,
      lastVerified: trust.lastVerified,
      isSample: trust.isSample,
      textTranslated: trust.textTranslated,
    };
    expect(trustSchema.safeParse(withoutVerified).success).toBe(false);
  });
});

describe("university card", () => {
  it("accepts a complete card", () => {
    expect(universityCardSchema.safeParse(card).success).toBe(true);
  });

  it("rejects an unknown degree level", () => {
    expect(universityCardSchema.safeParse({ ...card, degrees: ["diploma"] }).success).toBe(false);
  });

  it("carries the programme and the deadline chip the design draws", () => {
    const withProgram = {
      ...card,
      featuredProgram: {
        id: UNIVERSITY_ID,
        name: "MSc Computer Science",
        degreeLevel: "master",
        fieldSlug: "computer-science",
        fieldName: "Computer Science",
        durationMonths: 24,
        languages: ["en"],
        tuition: { amount: 22000, currency: "EUR", period: "year" },
        tuitionScope: "programme",
        // Every datum links the page it came from (phase 1), so a programme without one is not a card
        // we can render. This fixture had drifted behind that rule, which is why this test was red.
        sourceUrl: "https://example.org/programs/msc-computer-science",
      },
      nextDeadline: {
        audience: "international",
        termLabel: "Fall 2027",
        closesOn: "2027-01-15",
        isSample: true,
        textTranslated: false,
        sourceUrl: "https://example.org/admission/deadlines",
      },
    };

    expect(universityCardSchema.safeParse(withProgram).success).toBe(true);
    expect(
      universityCardSchema.safeParse({
        ...withProgram,
        nextDeadline: { ...withProgram.nextDeadline, closesOn: "15/01/2027" },
      }).success,
    ).toBe(false);
  });

  it("refuses a programme with no page behind it", () => {
    // The same rule from the other side: the source link is required, not decoration.
    expect(
      universityCardSchema.safeParse({
        ...card,
        featuredProgram: {
          id: UNIVERSITY_ID,
          name: "MSc Computer Science",
          degreeLevel: "master",
          fieldSlug: "computer-science",
          fieldName: "Computer Science",
          durationMonths: 24,
          languages: ["en"],
          tuition: null,
          tuitionScope: null,
        },
      }).success,
    ).toBe(false);
  });

  it("accepts both a stored path and an absolute storage URL for a photo", () => {
    const base = {
      id: UNIVERSITY_ID,
      alt: "Campus",
      width: 1280,
      height: 960,
      isPrimary: true,
      credit: {
        author: "Jane Doe",
        license: "CC BY-SA 4.0",
        licenseUrl: "https://commons.wikimedia.org/wiki/File:Sample.jpg",
      },
    };

    expect(
      universityCardSchema.safeParse({ ...card, image: { ...base, url: "/images/universities/x.jpg" } }).success,
    ).toBe(true);
    expect(
      universityCardSchema.safeParse({
        ...card,
        image: { ...base, url: "https://example.org/images/x.jpg" },
      }).success,
    ).toBe(true);
    expect(
      universityCardSchema.safeParse({ ...card, image: { ...base, url: "x.jpg" } }).success,
    ).toBe(false);
  });

  it("rejects a photo without the Commons credit", () => {
    const result = universityCardSchema.safeParse({
      ...card,
      image: { id: UNIVERSITY_ID, url: "https://example.org/a.jpg", alt: "Campus", width: 1200, height: 800, isPrimary: true },
    });
    expect(result.success).toBe(false);
  });
});

describe("search / filter query", () => {
  it("parses comma-separated and repeated filters", () => {
    const params = new URLSearchParams("country=nl,de&field=computer-science&degree=master&page=2");
    expect(parseUniversitySearchQuery(params)).toEqual({
      countries: ["NL", "DE"],
      fields: ["computer-science"],
      degrees: ["master"],
      tuition: "any",
      sort: "best_match",
      page: 2,
      pageSize: 12,
      locale: "en",
    });
  });

  it("reads the tuition band, the language of instruction and the sort order", () => {
    const params = new URLSearchParams("tuition=lt25000&language=EN&sort=tuition_asc");
    const parsed = parseUniversitySearchQuery(params);

    expect(parsed.tuition).toBe("lt25000");
    expect(parsed.language).toBe("en");
    expect(parsed.sort).toBe("tuition_asc");
  });

  it("reads slugs, repeated or comma-separated, and refuses what is not a slug", () => {
    // The Saved page sends the slugs it holds in the browser and expects the same cards back.
    const params = new URLSearchParams("slug=delft-university-of-technology,tu-munich&slug=kth");
    expect(parseUniversitySearchQuery(params).slugs).toEqual([
      "delft-university-of-technology",
      "tu-munich",
      "kth",
    ]);

    expect(universitySearchQuerySchema.safeParse({ slugs: ["Not A Slug"] }).success).toBe(false);
    const tooMany = Array.from({ length: 25 }, (_, index) => `university-${index}`);
    expect(universitySearchQuerySchema.safeParse({ slugs: tooMany }).success).toBe(false);
  });

  it("refuses a band or a sort order it does not know", () => {
    expect(universitySearchQuerySchema.safeParse({ tuition: "free" }).success).toBe(false);
    expect(universitySearchQuerySchema.safeParse({ sort: "cheapest" }).success).toBe(false);
    expect(universitySearchQuerySchema.safeParse({ language: "english" }).success).toBe(false);
  });

  it("caps the page size and rejects nonsense values", () => {
    expect(universitySearchQuerySchema.safeParse({ pageSize: "100" }).success).toBe(false);
    expect(universitySearchQuerySchema.safeParse({ page: "-1" }).success).toBe(false);
    expect(universitySearchQuerySchema.safeParse({ pageSize: "24" }).success).toBe(true);
  });

  it("treats empty query values as not provided", () => {
    expect(universitySearchQuerySchema.parse({ page: "", pageSize: "", q: "" })).toEqual({
      tuition: "any",
      sort: "best_match",
      page: 1,
      pageSize: 12,
      locale: "en",
    });
  });

  it("validates the response envelope", () => {
    const response = { items: [card], page: 1, pageSize: 12, total: 1, hasMore: false };
    expect(universitySearchResponseSchema.safeParse(response).success).toBe(true);
    expect(universitySearchResponseSchema.safeParse({ ...response, hasMore: "no" }).success).toBe(false);
  });
});

describe("chat", () => {
  it("accepts a normal question about one university", () => {
    const request = {
      universitySlug: "sample-university-amsterdam",
      locale: "fa",
      messages: [{ role: "user", content: "شهریه چقدر است؟" }],
    };
    expect(chatRequestSchema.safeParse(request).success).toBe(true);
  });

  it("refuses a conversation that does not end with a user message", () => {
    const request = {
      universitySlug: "sample-university-amsterdam",
      locale: "en",
      messages: [{ role: "assistant", content: "Hello" }],
    };
    expect(chatRequestSchema.safeParse(request).success).toBe(false);
  });

  it("refuses too long or empty conversations", () => {
    const tooMany = {
      universitySlug: "sample-university-amsterdam",
      locale: "en",
      messages: Array.from({ length: CHAT_MAX_MESSAGES + 1 }, () => ({ role: "user" as const, content: "hi" })),
    };
    expect(chatRequestSchema.safeParse(tooMany).success).toBe(false);
    expect(
      chatRequestSchema.safeParse({ universitySlug: "A", locale: "en", messages: [{ role: "user", content: "hi" }] })
        .success,
    ).toBe(false);
  });
});

describe("chat feedback", () => {
  it("accepts a rating and rejects anything else", () => {
    const feedback = {
      universitySlug: "sample-university-amsterdam",
      locale: "en",
      rating: "helpful",
      question: "How much is the tuition fee?",
    };
    expect(chatFeedbackRequestSchema.safeParse(feedback).success).toBe(true);
    expect(chatFeedbackRequestSchema.safeParse({ ...feedback, rating: "great" }).success).toBe(false);
  });
});

describe("admission requirements", () => {
  it("keeps the domestic / international split", () => {
    const requirement = {
      id: UNIVERSITY_ID,
      audience: "international",
      degreeLevel: "master",
      title: "English language requirement",
      description: "IELTS 6.5 overall, no band below 6.0",
      isRequired: true,
      minGpa: null,
      languageTest: "IELTS",
      minLanguageScore: 6.5,
      trust,
    };
    expect(admissionRequirementSchema.parse(requirement).audience).toBe("international");
    expect(admissionRequirementSchema.safeParse({ ...requirement, audience: "everyone" }).success).toBe(false);
  });
});
