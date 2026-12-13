import { describe, expect, it } from "vitest";
import type { CardProgram, UniversityDetail } from "@/lib/schemas";
import { buildCompareRows, type CompareLabels } from "../compare";

const UNI_TRUST = {
  sourceUrl: "https://uni.example/",
  lastVerified: null,
  verified: false,
  isSample: false,
  textTranslated: false,
};
const PROGRAM_TRUST = { ...UNI_TRUST, sourceUrl: "https://uni.example/msc-computer-science" };
const TEST_TRUST = { ...UNI_TRUST, sourceUrl: "https://uni.example/admission/english" };

const FEATURED: CardProgram = {
  id: "p1",
  name: "MSc Computer Science",
  degreeLevel: "master",
  fieldSlug: "computer-science",
  fieldName: "Computer Science",
  durationMonths: 24,
  languages: ["en"],
  tuition: { amount: 22000, currency: "EUR", period: "year" },
  tuitionScope: "programme",
  sourceUrl: "https://uni.example/msc-computer-science",
};

const LABELS: CompareLabels = {
  program: "Program",
  degreeDuration: "Degree / duration",
  language: "Language",
  tuition: "Annual tuition",
  deadline: "Deadline",
  applicationFee: "Application fee",
  testOverall: (test) => `${test ?? "English test"} overall`,
  degree: (level) => level,
  duration: (years) => `${years} years`,
  months: (months) => `${months} months`,
  languageName: (code) => code,
  period: (period) => `/${period}`,
  join: " · ",
};

/** A detail response with sensible defaults, so each test varies only what it is about. */
function detail(overrides: Partial<UniversityDetail> = {}): UniversityDetail {
  const base: UniversityDetail = {
    id: "u1",
    slug: "uni",
    name: "University",
    country: { code: "NL", name: "Netherlands" },
    city: "Delft",
    summary: null,
    image: null,
    degrees: ["master"],
    fields: [],
    bestRanking: null,
    featuredProgram: null,
    nextDeadline: null,
    trust: UNI_TRUST,
    websiteUrl: "https://uni.example/",
    institutionType: null,
    foundedYear: null,
    studentCount: null,
    description: null,
    images: [],
    programs: [],
    costs: [],
    admission: { domestic: [], international: [] },
    rankings: [],
    deadlines: [],
    updatedAt: "2026-10-17T00:00:00.000Z",
  };
  return { ...base, ...overrides };
}

function row(detailValue: UniversityDetail, key: string, labels: CompareLabels = LABELS) {
  const found = buildCompareRows(detailValue, "en", labels).find((item) => item.key === key);
  if (!found) throw new Error(`no row ${key}`);
  return found;
}

describe("the compare rows", () => {
  const withProgramme = detail({
    featuredProgram: FEATURED,
    programs: [
      {
        ...FEATURED,
        officialUrl: FEATURED.sourceUrl,
        description: null,
        trust: PROGRAM_TRUST,
      },
    ],
  });

  it("reads the programme rows from the featured programme, with its page and its trust", () => {
    const program = row(withProgramme, "program");
    expect(program.value).toBe("MSc Computer Science");
    expect(program.sourceUrl).toBe("https://uni.example/msc-computer-science");
    expect(program.trust).toBe(PROGRAM_TRUST);
  });

  it("composes degree, duration and language", () => {
    expect(row(withProgramme, "degreeDuration").value).toBe("master · 2 years");
    expect(row(withProgramme, "language").value).toBe("en");
  });

  it("formats the tuition with its period, and the fee without a period", () => {
    expect(row(withProgramme, "tuition").value).toBe("€22,000 /year");
  });

  it("takes IELTS from the admission record and the fee from the application-fee cost row", () => {
    const value = detail({
      featuredProgram: FEATURED,
      programs: [{ ...FEATURED, officialUrl: FEATURED.sourceUrl, description: null, trust: PROGRAM_TRUST }],
      admission: {
        domestic: [],
        international: [
          {
            id: "a1",
            audience: "international",
            degreeLevel: "master",
            title: "English language requirement",
            description: "IELTS 6.5 overall",
            isRequired: true,
            minGpa: null,
            languageTest: "IELTS",
            minLanguageScore: 6.5,
            trust: TEST_TRUST,
          },
        ],
      },
      costs: [
        {
          id: "c1",
          category: "application_fee",
          audience: null,
          label: "Application fee",
          amount: 100,
          currency: "EUR",
          period: "one_time",
          notes: null,
          trust: { ...UNI_TRUST, sourceUrl: "https://uni.example/fees" },
        },
      ],
    });

    const ielts = row(value, "ielts");
    expect(ielts.title).toBe("IELTS overall");
    expect(ielts.value).toBe("6.5");
    expect(ielts.sourceUrl).toBe("https://uni.example/admission/english");

    const fee = row(value, "applicationFee");
    expect(fee.value).toBe("€100");
    expect(fee.sourceUrl).toBe("https://uni.example/fees");
  });

  it("gives the deadline row its page but no trust it does not have", () => {
    const value = detail({
      nextDeadline: {
        audience: "international",
        termLabel: "Fall 2027",
        closesOn: "2027-01-15",
        isSample: false,
        sourceUrl: "https://uni.example/admissions",
      },
    });

    const deadline = row(value, "deadline");
    expect(deadline.value).toBe("15 Jan 2027");
    expect(deadline.sourceUrl).toBe("https://uni.example/admissions");
    expect(deadline.trust).toBeNull();
  });

  it("leaves a value we do not hold empty, with no source — and never fills it", () => {
    const empty = detail();
    for (const key of ["program", "degreeDuration", "language", "tuition", "deadline", "ielts", "applicationFee"]) {
      expect(row(empty, key).value).toBeNull();
      expect(row(empty, key).sourceUrl).toBeNull();
    }
    // With no named test stored, the row still says what it is asking about rather than borrowing a name.
    expect(row(empty, "ielts").title).toBe("English test overall");
  });

  it("returns the seven rows in the design's order", () => {
    expect(buildCompareRows(withProgramme, "en", LABELS).map((item) => item.key)).toEqual([
      "program",
      "degreeDuration",
      "language",
      "tuition",
      "deadline",
      "ielts",
      "applicationFee",
    ]);
  });

  it("leaves application fee empty when currency is missing instead of inventing EUR", () => {
    const missingCurrency = detail({
      costs: [
        {
          id: "c1",
          category: "application_fee",
          audience: null,
          label: "Application fee",
          amount: 100,
          currency: null,
          period: "one_time",
          notes: null,
          trust: { ...UNI_TRUST, sourceUrl: "https://uni.example/fees" },
        },
      ],
    });
    expect(row(missingCurrency, "applicationFee").value).toBeNull();
  });
});
