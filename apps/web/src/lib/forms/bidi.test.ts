import { describe, expect, it } from "vitest";
import { toVisualRtl } from "./bidi";

describe("toVisualRtl", () => {
  it("reverses plain Hebrew", () => {
    expect(toVisualRtl("שלום")).toBe("םולש");
    expect(toVisualRtl("ישראל ישראלי")).toBe("ילארשי לארשי");
  });

  it("leaves text without Hebrew alone", () => {
    expect(toVisualRtl("")).toBe("");
    expect(toVisualRtl("abc def")).toBe("abc def");
    expect(toVisualRtl("000000018")).toBe("000000018");
    expect(toVisualRtl("17/12/2026")).toBe("17/12/2026");
    expect(toVisualRtl("a.b@c.com")).toBe("a.b@c.com");
  });

  it("keeps numbers left-to-right inside Hebrew", () => {
    expect(toVisualRtl("שלום 123")).toBe("123 םולש");
    expect(toVisualRtl("תאריך 17/12/2026")).toBe("17/12/2026 ךיראת");
    expect(toVisualRtl("טלפון 050-1234567")).toBe("050-1234567 ןופלט");
    expect(toVisualRtl("סכום 1,000.50 ש״ח")).toBe("ח״ש 1,000.50 םוכס");
    expect(toVisualRtl("ת.ז 000000018, נהג")).toBe("גהנ ,000000018 ז.ת");
  });

  it("keeps Latin runs (with their spaces and digits) left-to-right", () => {
    expect(toVisualRtl("שם: John Smith")).toBe("John Smith :םש");
    expect(toVisualRtl("עובד ב-Google Israel 2")).toBe("Google Israel 2-ב דבוע");
  });

  it("orders Hebrew, a number and Latin the way a browser does", () => {
    // Browsers show "שם 123 abc" in RTL as: שם (right), 123, abc (left).
    expect(toVisualRtl("שם 123 abc")).toBe("abc 123 םש");
  });

  it("mirrors brackets in right-to-left text", () => {
    expect(toVisualRtl("(שלום)")).toBe("(םולש)");
    expect(toVisualRtl("אבג (abc) דהו")).toBe("והד (abc) גבא");
    expect(toVisualRtl("סך הכל (100)")).toBe("(100) לכה ךס");
  });

  it("handles punctuation and Hebrew quote marks", () => {
    expect(toVisualRtl('ע"י לקוח אחר.')).toBe('.רחא חוקל י"ע');
    expect(toVisualRtl("כן, בטח!")).toBe("!חטב ,ןכ");
    expect(toVisualRtl("100% מהכספים")).toBe("םיפסכהמ 100%");
  });

  it("keeps combining marks on their letter", () => {
    // שָׁלוֹם: shin + qamats + shin dot, lamed, vav + holam, final mem.
    const logical = "שָׁלוֹם";
    expect(toVisualRtl(logical)).toBe("םוֹלשָׁ");
  });

  it("turns line breaks into spaces", () => {
    expect(toVisualRtl("שורה\nשנייה")).toBe("היינש הרוש");
  });
});
