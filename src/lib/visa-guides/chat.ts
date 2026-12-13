import type { RetrievedChunk } from "@/lib/chat/retrieve";
import type { VisaGuide } from "@/lib/schemas/visa-guide";

/** English section titles for the assistant; the reader's headings come from the message catalogue. */
const SECTION_TITLE: Record<VisaGuide["sections"][number]["id"], string> = {
  fromIran: "Applying from Iran",
  eligibility: "Who can get it (conditions)",
  documents: "Documents",
  iranDocuments: "Extra documents for Iranian applicants",
  money: "Money and fees",
  timeline: "When to apply and how long it takes",
  steps: "Step by step",
  afterArrival: "After you arrive (work, family)",
};

/**
 * Words that mark a question as being about the visa or permit rather than the university itself,
 * in both interface languages. Matched case-insensitively anywhere in the question.
 */
const VISA_WORDS = [
  "visa", "permit", "embassy", "consulate", "biometric", "immigration", "ircc", "pal", "caq",
  "proof of funds", "blocked account", "residence", "work while", "spouse",
  "ویزا", "روادید", "سفارت", "کنسولگری", "مهاجرت", "اقامت", "بیومتریک", "انگشت", "تمکن",
  "مجوز تحصیل", "پرمیت", "همسر", "کار دانشجویی", "انگشت‌نگاری",
];

/** Whether the question is about the visa, so the guide is worth showing to the model. */
export function isVisaQuestion(question: string): boolean {
  const text = question.toLowerCase();
  return VISA_WORDS.some((word) => {
    // Short Latin words must be whole words, so "pal" does not match "principal".
    if (/^[a-z]{1,4}$/.test(word)) return new RegExp(`\\b${word}\\b`).test(text);
    return text.includes(word);
  });
}

/**
 * The country's visa guide as one page for the university chatbot.
 *
 * The guide is small and already checked against official pages, so it needs no embedding: when a
 * visa question is asked on a university in a country with a guide, the whole guide is shown to the
 * model next to the university's facts page. Every line carries the official URL it came from, so the
 * answer can point at the government page rather than at us.
 *
 * Pure, so what the model sees can be tested without a database.
 */
export function visaGuideChunk(guide: VisaGuide): RetrievedChunk {
  const sourceUrl = new Map(guide.sources.map((source) => [source.id, source.url]));

  const lines = [
    `${guide.countryName.en}: ${guide.permitName.en} for international students, especially applicants living in Iran.`,
    `Checked against the official government pages on ${guide.lastReviewed}. Official starting page: ${guide.officialStartUrl}`,
  ];
  for (const section of guide.sections) {
    lines.push("", `${SECTION_TITLE[section.id]}:`);
    for (const item of section.items) {
      const urls = item.sources.map((id) => sourceUrl.get(id)).filter(Boolean);
      lines.push(`- ${item.text.en} (official source: ${urls.join(", ")})`);
    }
  }

  return {
    sourceId: `visa-guide:${guide.countryCode}`,
    url: guide.officialStartUrl,
    title: `${guide.countryName.en} student visa guide (official government sources)`,
    docType: "official_page",
    chunkIndex: 0,
    content: lines.join("\n"),
    // Not a search result: shown only for visa questions, where it is always relevant.
    similarity: 1,
  };
}
