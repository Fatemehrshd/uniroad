import { describe, expect, it } from "vitest";
import type { UniversityDetail } from "@/lib/schemas";
import { FACTS_MAX_PROGRAMS, factsChunk, formatUniversityFacts } from "../facts";

const trust = (isSample = false) => ({
  sourceUrl: "https://www.example.edu/source",
  lastVerified: null,
  verified: false,
  isSample,
  textTranslated: false,
});

const program = (name: string, isSample = false) => ({
  id: "00000000-0000-4000-8000-000000000001",
  name,
  degreeLevel: "master" as const,
  fieldSlug: "computer-science",
  fieldName: "Computer Science",
  durationMonths: 24,
  languages: ["en"],
  tuition: { amount: 18200, currency: "EUR", period: "year" as const },
  tuitionScope: "programme" as const,
  officialUrl: "https://www.example.edu/msc-cs",
  description: null,
  trust: trust(isSample),
});

function detail(overrides: Partial<UniversityDetail> = {}): UniversityDetail {
  return {
    id: "00000000-0000-4000-8000-000000000000",
    slug: "example-university",
    name: "Example University",
    country: { code: "NL", name: "Netherlands" },
    city: "Enschede",
    summary: null,
    image: null,
    degrees: ["master"],
    fields: [],
    bestRanking: null,
    featuredProgram: null,
    nextDeadline: null,
    trust: trust(),
    websiteUrl: "https://www.example.edu/",
    institutionType: "public",
    foundedYear: 1961,
    studentCount: 11678,
    description: null,
    images: [],
    programs: [],
    costs: [],
    admission: { domestic: [], international: [] },
    rankings: [],
    deadlines: [],
    updatedAt: "2026-12-13T00:00:00.000Z",
    ...overrides,
  } as UniversityDetail;
}

describe("the facts page", () => {
  it("writes programmes with their fee exactly as stored", () => {
    const text = formatUniversityFacts(detail({ programs: [program("Computer Science")] }));
    expect(text).toContain("Official website: https://www.example.edu/");
    expect(text).toContain("- Computer Science (Master; Computer Science; 24 months; taught in en; tuition 18200 EUR per year;");
  });

  it("never shows a sample row to the model", () => {
    const text = formatUniversityFacts(
      detail({ programs: [program("Real MSc"), program("Placeholder MSc", true)] }),
    );
    expect(text).toContain("Real MSc");
    expect(text).not.toContain("Placeholder MSc");
  });

  it("caps the programme list so a large university cannot flood the prompt", () => {
    const many = Array.from({ length: FACTS_MAX_PROGRAMS + 5 }, (_, i) => program(`Programme ${i}`));
    const text = formatUniversityFacts(detail({ programs: many }));
    expect(text).toContain(`first ${FACTS_MAX_PROGRAMS} listed`);
    expect(text).not.toContain(`Programme ${FACTS_MAX_PROGRAMS + 1} `);
  });

  it("still gives a page with basic facts when nothing else was imported", () => {
    const chunk = factsChunk(detail());
    expect(chunk.url).toBe("https://www.example.edu/");
    expect(chunk.content).toContain("Founded: 1961");
    expect(chunk.content).not.toContain("Programmes");
  });
});
