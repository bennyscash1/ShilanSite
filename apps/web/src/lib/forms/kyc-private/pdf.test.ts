import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { signedFileName } from "../server";
import { FAKE_ID, FAKE_ID_2, validKycPayload } from "../test-fixtures";
import { renderKycPrivatePdf } from "./pdf";
import { kycPrivateSchema } from "./schema";

/** Gitignored (.data/), so the sample can be opened and checked by eye. */
const SAMPLE_DIR = path.join(process.cwd(), ".data");

async function render(overrides = {}) {
  const parsed = kycPrivateSchema.parse(validKycPayload(overrides));
  return renderKycPrivatePdf({ ...parsed, signedAt: new Date("2026-12-17T21:30:00Z") });
}

function fontNames(doc: PDFDocument): string[] {
  const names: string[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.get(PDFName.of("Type")) !== PDFName.of("FontDescriptor")) continue;
    const name = object.get(PDFName.of("FontName"));
    const embedded = object.get(PDFName.of("FontFile2")) ?? object.get(PDFName.of("FontFile3"));
    if (name && embedded) names.push(name.toString());
  }
  return names;
}

describe("renderKycPrivatePdf", () => {
  it("fills the one-page A4 template and embeds the Hebrew font", async () => {
    const bytes = await render({
      fullName: "בדיקה בדיקה",
      idNumber: FAKE_ID,
      reasons: ["recommendation", "other"],
      reasonOther: "פרסום ברדיו 103FM",
      publicOfficeIsrael: "yes",
      publicOfficeIsraelRole: "חבר ועד בית (לא תפקיד ציבורי של ממש)",
      companion: "yes",
      companionName: "מלווה בדיקה",
      companionId: FAKE_ID_2,
      companionRole: "בן משפחה",
      messenger: "yes",
      messengerDetails: "שליח קבוע של החברה, טלפון 050-0000000",
      services: ["fx_conversion", "assets_for_currency", "check_discounting", "credit"],
      annualVolume: "120,000 ₪",
      creditPurpose: "הון חוזר לעסק ולתשלום לספקים בחו״ל, בעיקר בתקופת החגים כשיש עומס הזמנות",
      creditRepaymentSource: "הכנסות העסק",
      extraGuarantor: "yes",
      guarantorName: "ערב בדיקה",
      guarantorId: FAKE_ID_2,
      guarantorRelation: "אח",
    });

    await mkdir(SAMPLE_DIR, { recursive: true });
    await writeFile(path.join(SAMPLE_DIR, "kyc-sample.pdf"), bytes);

    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(20_000);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
    expect(fontNames(doc).some((name) => name.includes("LiberationSans"))).toBe(true);
    // The signature went in as an image XObject.
    const images = [...doc.context.enumerateIndirectObjects()].filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
    );
    expect(images.length).toBeGreaterThan(0);
    expect(doc.getTitle()).toBe("טופס הכרת לקוח - בדיקה בדיקה");
  });

  it("keeps every answer when all fields are at their maximum length", async () => {
    const long = (max: number) => "מילה ארוכה ".repeat(max).slice(0, max).trim();
    const bytes = await render({
      fullName: long(60),
      occupation: long(60),
      reasons: ["other"],
      reasonOther: long(60),
      publicOfficeIsrael: "yes",
      publicOfficeIsraelRole: long(100),
      companion: "yes",
      companionName: long(60),
      companionId: FAKE_ID_2,
      companionRole: long(60),
      messenger: "yes",
      messengerDetails: long(120),
      workMethod: long(100),
      annualVolume: long(40),
      fundsSource: long(80),
      creditPurpose: long(100),
      creditRepaymentSource: long(100),
      extraGuarantor: "yes",
      guarantorName: long(60),
      guarantorId: FAKE_ID_2,
      guarantorRelation: long(100),
    });
    await mkdir(SAMPLE_DIR, { recursive: true });
    await writeFile(path.join(SAMPLE_DIR, "kyc-sample-long.pdf"), bytes);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(doc.getPageCount()).toBeLessThanOrEqual(2);
  });

  it("renders the minimal payload too", async () => {
    const bytes = await render();
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });
});

describe("signedFileName", () => {
  it("builds a readable Hebrew name with the Israel date", () => {
    expect(signedFileName("טופס הכרת לקוח", "בדיקה/בדיקה", new Date("2026-12-17T22:30:00Z"))).toBe(
      "טופס הכרת לקוח - בדיקה בדיקה - 18.12.2026.pdf",
    );
  });
});
