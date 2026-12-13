import { describe, expect, it } from "vitest";
import { extractHtmlTextAndTitle, isSafePublicUrl } from "../db/sync";

describe("sync URL safety", () => {
  it("allows public http and https URLs", () => {
    expect(isSafePublicUrl("https://www.tudelft.nl/en/")).toBe(true);
    expect(isSafePublicUrl("https://utoronto.ca/programs")).toBe(true);
    expect(isSafePublicUrl("https://www.unibo.it/en")).toBe(true);
  });

  it("blocks loopback, link-local, RFC1918 and non-http schemes", () => {
    expect(isSafePublicUrl("http://localhost:3000")).toBe(false);
    expect(isSafePublicUrl("http://127.0.0.1:5433")).toBe(false);
    expect(isSafePublicUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafePublicUrl("http://10.0.0.1/internal")).toBe(false);
    expect(isSafePublicUrl("http://192.168.1.10/")).toBe(false);
    expect(isSafePublicUrl("http://172.16.5.1/")).toBe(false);
    expect(isSafePublicUrl("file:///etc/passwd")).toBe(false);
    expect(isSafePublicUrl("not a url")).toBe(false);
  });
});

describe("sync HTML extraction", () => {
  it("extracts title and readable prose while stripping scripts and styles", () => {
    const html = `
      <html>
        <head><title>TU Delft · Tuition Fees</title><style>.x { color: red; }</style></head>
        <body>
          <script>window.__secret = "skip";</script>
          <h1>Tuition 2027</h1>
          <p>Statutory fee is €2,771 per year.</p>
        </body>
      </html>
    `;
    const { title, text } = extractHtmlTextAndTitle(html);
    expect(title).toBe("TU Delft · Tuition Fees");
    expect(text).toContain("Tuition 2027");
    expect(text).toContain("Statutory fee is €2,771 per year.");
    expect(text).not.toContain("__secret");
    expect(text).not.toContain("color: red");
  });
});
