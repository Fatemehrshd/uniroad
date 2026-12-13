import { describe, expect, it } from "vitest";
import { canadaGuide } from "@/content/visa-guides/canada";
import { visaGuideSchema } from "@/lib/schemas/visa-guide";
import { getVisaGuideByCountry, getVisaGuideBySlug, VISA_GUIDES } from "@/lib/visa-guides";
import { isVisaQuestion, visaGuideChunk } from "@/lib/visa-guides/chat";

describe("visa guides", () => {
  it("every published guide passes the schema", () => {
    for (const guide of VISA_GUIDES) expect(visaGuideSchema.safeParse(guide).success).toBe(true);
  });

  it("finds a guide by slug and by the universities' country code", () => {
    expect(getVisaGuideBySlug("canada")?.countryCode).toBe("CA");
    expect(getVisaGuideByCountry("ca")?.slug).toBe("canada");
    expect(getVisaGuideByCountry("NL")).toBeNull();
  });

  it("rejects a source that is not on an official domain", () => {
    const bad = {
      ...canadaGuide,
      sources: [...canadaGuide.sources, { ...canadaGuide.sources[0], id: "blog", url: "https://example.com/visa" }],
    };
    expect(visaGuideSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a sentence that cites a source the guide does not list", () => {
    const [first, ...rest] = canadaGuide.sections;
    if (!first) throw new Error("the Canada guide has no sections");
    const bad = {
      ...canadaGuide,
      sections: [{ ...first, items: [{ text: { en: "x", fa: "x" }, sources: ["missing"] }] }, ...rest],
    };
    expect(visaGuideSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects sections out of the fixed order", () => {
    const bad = { ...canadaGuide, sections: [...canadaGuide.sections].reverse() };
    expect(visaGuideSchema.safeParse(bad).success).toBe(false);
  });
});

describe("visa guide in the chatbot", () => {
  it("recognises visa questions in English and Persian, and nothing else", () => {
    expect(isVisaQuestion("What documents do I need for the study permit?")).toBe(true);
    expect(isVisaQuestion("برای ویزای کانادا چه مدارکی لازم است؟")).toBe(true);
    expect(isVisaQuestion("چقدر تمکن مالی لازم است؟")).toBe(true);
    expect(isVisaQuestion("Do I need a PAL?")).toBe(true);
    expect(isVisaQuestion("Who is the principal of the school?")).toBe(false);
    expect(isVisaQuestion("What is the tuition for the master's?")).toBe(false);
  });

  it("gives the model every line with its official URL", () => {
    const chunk = visaGuideChunk(canadaGuide);
    expect(chunk.url).toBe(canadaGuide.officialStartUrl);
    expect(chunk.content).toContain("CAD 23,448");
    expect(chunk.content).toContain("https://ircc.canada.ca/english/pdf/kits/forms/imm5816e.pdf");
    expect(chunk.content).not.toContain("example.com");
  });
});
