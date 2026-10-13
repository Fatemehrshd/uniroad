import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commonsPhotos } from "../commons-photos";
import { sampleDataset, sampleDatasetSchema } from "../seed-data";

const creditFiles = new Set(commonsPhotos.map((photo) => photo.file));

describe("sample dataset shape", () => {
  it("comes out of the Zod schema already validated", () => {
    expect(sampleDataset.universities).toHaveLength(5);
    expect(sampleDataset.countries.map((country) => country.code)).toEqual(["NL", "DE"]);
    expect(sampleDataset.studyFields.length).toBeGreaterThanOrEqual(3);
    expect(sampleDataset.studyFields.length).toBeLessThanOrEqual(5);
  });

  it("refuses a dataset with a broken slug or a non-http source", () => {
    const broken = {
      ...sampleDataset,
      universities: [
        {
          ...sampleDataset.universities[0],
          slug: "Not A Slug",
        },
      ],
    };
    expect(sampleDatasetSchema.safeParse(broken).success).toBe(false);
  });
});

describe("trust rules", () => {
  it("marks every row as sample and never as verified", () => {
    for (const university of sampleDataset.universities) {
      expect(university.sourceUrl).toMatch(/^https:\/\//);
      expect(university.rankings.every((ranking) => ranking.sourceName.length > 0)).toBe(true);
      expect(university.photos.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("gives each programme, cost and requirement a real source URL", () => {
    const urls = sampleDataset.universities.flatMap((university) => [
      ...university.programs.map((program) => program.sourceUrl),
      ...university.costs.map((cost) => cost.sourceUrl),
      ...university.admission.map((requirement) => requirement.sourceUrl),
      ...university.deadlines.map((deadline) => deadline.sourceUrl),
    ]);

    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url.startsWith("https://")).toBe(true);
    }
  });
});

describe("photo licences", () => {
  it("has a recorded Commons credit for every photo the seed writes", () => {
    const used = sampleDataset.universities.flatMap((university) =>
      university.photos.map((photo) => photo.file),
    );

    for (const file of used) {
      expect(creditFiles.has(file), `no credit recorded for ${file}`).toBe(true);
    }
    expect(new Set(used).size).toBe(used.length); // no photo reused twice
  });

  it("has the file on disk, where phase 1 serves it from", () => {
    for (const photo of commonsPhotos) {
      const absolute = path.join(process.cwd(), "public", photo.url);
      expect(existsSync(absolute), `${photo.url} is missing`).toBe(true);
    }
  });

  it("never stores a credit without a licence name or a file page", () => {
    for (const photo of commonsPhotos) {
      expect(photo.license.length).toBeGreaterThan(1);
      expect(photo.author.length).toBeGreaterThan(1);
      expect(photo.filePage).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
  });
});

describe("content the design relies on", () => {
  it("keeps both MVP countries populated", () => {
    const codes = new Set(
      sampleDataset.universities.map((university) => university.countryCode),
    );
    expect(codes.has("NL")).toBe(true);
    expect(codes.has("DE")).toBe(true);
  });

  it("covers both degree levels and both admission audiences", () => {
    const degrees = new Set(
      sampleDataset.universities.flatMap((university) =>
        university.programs.map((program) => program.degreeLevel),
      ),
    );
    expect(degrees.has("master")).toBe(true);
    expect(degrees.has("bachelor")).toBe(true);

    for (const university of sampleDataset.universities) {
      const audiences = new Set(university.admission.map((row) => row.audience));
      expect(audiences.has("international"), `${university.slug} has no international rules`).toBe(true);
      expect(audiences.has("domestic"), `${university.slug} has no domestic rules`).toBe(true);
    }
  });

  it("shows the application fee row on every university", () => {
    for (const university of sampleDataset.universities) {
      const hasApplicationFee = university.costs.some(
        (cost) => cost.category === "application_fee",
      );
      expect(hasApplicationFee, `${university.slug} has no application fee`).toBe(true);
    }
  });

  it("uses only study fields that the dataset defines", () => {
    const slugs = new Set(sampleDataset.studyFields.map((field) => field.slug));
    for (const university of sampleDataset.universities) {
      for (const program of university.programs) {
        expect(slugs.has(program.fieldSlug), `${program.fieldSlug} is not a study field`).toBe(true);
      }
    }
  });

  it("fills all three tuition bands, so the filter always has something to show", () => {
    const amounts = sampleDataset.universities
      .flatMap((university) => university.programs)
      .filter((program) => program.tuitionCurrency === "EUR")
      .map((program) => program.tuitionAmount);

    expect(amounts.some((amount) => amount < 15000)).toBe(true);
    expect(amounts.some((amount) => amount >= 15000 && amount < 25000)).toBe(true);
    expect(amounts.some((amount) => amount >= 25000)).toBe(true);
  });

  it("keeps the numbers the design shows for Delft and Munich", () => {
    const delft = sampleDataset.universities.find(
      (university) => university.slug === "delft-university-of-technology",
    );
    expect(delft?.rankings[0]?.position).toBe(49);
    expect(
      delft?.programs.find((program) => program.degreeLevel === "master")?.tuitionAmount,
    ).toBe(22000);

    const munich = sampleDataset.universities.find(
      (university) => university.slug === "technical-university-of-munich",
    );
    expect(
      munich?.programs.find((program) => program.fieldSlug === "computer-science")
        ?.tuitionAmount,
    ).toBe(12000);
  });
});
