import { z } from "zod";
import { httpUrlSchema } from "./common";

/**
 * A student-visa guide for one destination country: the same shape for every country, so every
 * article reads the same way (`fromIran → eligibility → documents → iranDocuments → money → timeline →
 * steps → afterArrival`) and a new country is a data file, not a new page.
 *
 * The data-trust rule applies here as everywhere else: every sentence carries the ids of the official
 * pages it was read from, and every source must sit on one of the guide's official domains. The
 * refinement below makes a sentence without a source, or a source on a third-party site, a validation
 * error rather than a review comment.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

/** Text written once per locale. The Persian is a translation of the official English text. */
export const localizedTextSchema = z.object({
  en: z.string().min(1),
  fa: z.string().min(1),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;

export const visaSourceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Who published the page, e.g. "IRCC (Government of Canada)". */
  publisher: z.string().min(1),
  title: z.string().min(1),
  url: httpUrlSchema,
  /** The "Date modified" the page shows, or `null` for a form or tool that shows none. */
  lastModified: isoDate.nullable(),
});
export type VisaSource = z.infer<typeof visaSourceSchema>;

/** One sentence of the guide and the official pages it came from. */
export const visaItemSchema = z.object({
  text: localizedTextSchema,
  sources: z.array(z.string()).min(1),
});
export type VisaItem = z.infer<typeof visaItemSchema>;

/** The fixed section order. Headings live in the message catalogue, so they match across countries. */
export const VISA_SECTION_IDS = [
  "fromIran",
  "eligibility",
  "documents",
  "iranDocuments",
  "money",
  "timeline",
  "steps",
  "afterArrival",
] as const;
export const visaSectionIdSchema = z.enum(VISA_SECTION_IDS);
export type VisaSectionId = z.infer<typeof visaSectionIdSchema>;

export const visaSectionSchema = z.object({
  id: visaSectionIdSchema,
  items: z.array(visaItemSchema).min(1),
});
export type VisaSection = z.infer<typeof visaSectionSchema>;

/** The figures in the strip at the top of the article. */
export const visaKeyFactSchema = z.object({
  label: localizedTextSchema,
  value: localizedTextSchema,
  sources: z.array(z.string()).min(1),
});
export type VisaKeyFact = z.infer<typeof visaKeyFactSchema>;

/**
 * The money a student must show, as the government's own table prints it, so the university page can
 * add tuition to it. `livingCostByFamilySize[0]` is one person, `[1]` two people, and so on; past the
 * end of the table every extra person adds `extraPerAdditionalMember`.
 */
export const visaFundsSchema = z.object({
  currency: z.string().length(3),
  livingCostByFamilySize: z.array(z.number().int().positive()).min(1),
  extraPerAdditionalMember: z.number().int().positive(),
  /** The first application date the table applies to. */
  effectiveFrom: isoDate,
  /** Where the table does not apply (Canada: Quebec sets its own amount), or `null`. */
  exception: localizedTextSchema.nullable(),
  sources: z.array(z.string()).min(1),
});
export type VisaFunds = z.infer<typeof visaFundsSchema>;

export const visaGuideSchema = z
  .object({
    /** ISO 3166-1 alpha-2, the same code the universities' country uses (e.g. `CA`). */
    countryCode: z.string().length(2),
    /** The URL segment: `/visa-guides/canada`. */
    slug: z.string().regex(/^[a-z-]+$/),
    countryName: localizedTextSchema,
    /** The permit's official name, e.g. "Study permit". */
    permitName: localizedTextSchema,
    title: localizedTextSchema,
    summary: localizedTextSchema,
    /** The day every source below was last read and checked against the text. */
    lastReviewed: isoDate,
    /** Hosts a source may live on (subdomains included). Anything else fails validation. */
    officialDomains: z.array(z.string().min(3)).min(1),
    /** The government's own front page for students, shown as the main call to action. */
    officialStartUrl: httpUrlSchema,
    keyFacts: z.array(visaKeyFactSchema).min(1).max(6),
    sections: z.array(visaSectionSchema).min(1),
    /** The proof-of-funds table, when the government publishes one as numbers. */
    funds: visaFundsSchema.nullable(),
    sources: z.array(visaSourceSchema).min(1),
  })
  .superRefine((guide, ctx) => {
    const ids = new Set<string>();
    guide.sources.forEach((source, index) => {
      if (ids.has(source.id)) {
        ctx.addIssue({ code: "custom", path: ["sources", index, "id"], message: `duplicate source id ${source.id}` });
      }
      ids.add(source.id);
      const host = new URL(source.url).hostname;
      const official = guide.officialDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
      if (!official) {
        ctx.addIssue({ code: "custom", path: ["sources", index, "url"], message: `${host} is not an official domain` });
      }
    });

    const check = (refs: string[], path: (string | number)[]) => {
      for (const ref of refs) {
        if (!ids.has(ref)) ctx.addIssue({ code: "custom", path, message: `unknown source id ${ref}` });
      }
    };
    guide.keyFacts.forEach((fact, index) => check(fact.sources, ["keyFacts", index, "sources"]));
    if (guide.funds) check(guide.funds.sources, ["funds", "sources"]);
    guide.sections.forEach((section, s) =>
      section.items.forEach((item, i) => check(item.sources, ["sections", s, "items", i, "sources"])),
    );

    const order = guide.sections.map((section) => VISA_SECTION_IDS.indexOf(section.id));
    if (order.some((value, index) => index > 0 && value <= (order[index - 1] ?? -1))) {
      ctx.addIssue({ code: "custom", path: ["sections"], message: "sections must follow VISA_SECTION_IDS order, once each" });
    }
  });
export type VisaGuide = z.infer<typeof visaGuideSchema>;
