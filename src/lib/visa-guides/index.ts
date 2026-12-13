import { canadaGuide } from "@/content/visa-guides/canada";
import { visaGuideSchema, type VisaGuide } from "@/lib/schemas/visa-guide";

/**
 * Every published visa guide. A new country is one data file in `src/content/visa-guides/` and one
 * line here; the pages, the navigation and the chatbot pick it up from this list.
 *
 * Parsed once at import, so a guide with a missing source or a third-party link fails the build and
 * the tests instead of reaching a reader.
 */
export const VISA_GUIDES: readonly VisaGuide[] = [canadaGuide].map((guide) => visaGuideSchema.parse(guide));

export function getVisaGuideBySlug(slug: string): VisaGuide | null {
  return VISA_GUIDES.find((guide) => guide.slug === slug) ?? null;
}

export function getVisaGuideByCountry(countryCode: string): VisaGuide | null {
  const code = countryCode.toUpperCase();
  return VISA_GUIDES.find((guide) => guide.countryCode === code) ?? null;
}
