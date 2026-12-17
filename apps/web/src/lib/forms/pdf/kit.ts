// Server-only: draws Hebrew form values onto a PDF template with pdf-lib.
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { rgb, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { toVisualRtl } from "../bidi";

export { israelDate } from "../dates";

/**
 * Assets live in apps/web/assets and are read from disk at runtime. next.config.ts lists them in
 * outputFileTracingIncludes so Vercel copies them into the serverless function.
 */
export const ASSETS_DIR = path.join(process.cwd(), "assets");

const assetCache = new Map<string, Promise<Uint8Array>>();

export function readAsset(relative: string): Promise<Uint8Array> {
  let pending = assetCache.get(relative);
  if (!pending) {
    pending = readFile(path.join(ASSETS_DIR, relative)).then((buffer) => new Uint8Array(buffer));
    pending.catch(() => assetCache.delete(relative));
    assetCache.set(relative, pending);
  }
  return pending;
}

/** Blue "pen" colour for everything the customer filled in. */
export const INK = rgb(0.05, 0.16, 0.48);

/** A spot on the template, in PDF points measured from the top-left corner (as in pdftotext -bbox). */
export type Box = { x0: number; x1: number; top: number; bottom: number };

/** A fill-in line: text is right-aligned at `right`, sitting on `baseline` (from the top). */
export type Slot = { right: number; left: number; baseline: number; size?: number };

type FontkitFont = {
  layout: (text: string, features?: unknown, ...rest: unknown[]) => unknown;
  hasGlyphForCodePoint: (codePoint: number) => boolean;
};

/**
 * fontkit reverses a whole string when its first script is right-to-left, which would undo our
 * own bidi ordering and also flip numbers. Text is always handed over in visual order, so layout
 * is forced to left-to-right.
 */
function fontkitOf(font: PDFFont): FontkitFont {
  return (font as unknown as { embedder: { font: FontkitFont } }).embedder.font;
}

export async function embedFont(doc: PDFDocument, relative: string): Promise<PDFFont> {
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readAsset(relative), { subset: true });
  const fk = fontkitOf(font);
  const layout = fk.layout.bind(fk);
  fk.layout = (text: string, features?: unknown) =>
    layout(text, features, undefined, undefined, "ltr");
  return font;
}

/** Drops characters the font cannot draw (emoji and the like) and flattens whitespace. */
export function cleanForFont(font: PDFFont, text: string): string {
  const fk = fontkitOf(font);
  return Array.from(text.replace(/\s+/g, " ").trim())
    .filter((char) => fk.hasGlyphForCodePoint(char.codePointAt(0) ?? 0))
    .join("");
}

export function wrapWords(font: PDFFont, text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ")) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || font.widthOfTextAtSize(toVisualRtl(candidate), size) <= width) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  // A single word wider than the line (a long number or email) is cut into pieces.
  return lines.flatMap((line) => {
    if (font.widthOfTextAtSize(toVisualRtl(line), size) <= width) return [line];
    const pieces: string[] = [];
    let piece = "";
    for (const char of Array.from(line)) {
      if (piece && font.widthOfTextAtSize(toVisualRtl(piece + char), size) > width) {
        pieces.push(piece);
        piece = "";
      }
      piece += char;
    }
    if (piece) pieces.push(piece);
    return pieces;
  });
}

function truncateToWidth(font: PDFFont, text: string, size: number, width: number): string {
  let out = text;
  while (out.length > 1 && font.widthOfTextAtSize(toVisualRtl(out), size) > width) {
    out = Array.from(out).slice(0, -1).join("").trimEnd();
  }
  return out;
}

/** Draws one logical-order line right-aligned at `right`, on `baseline` (from the top). */
export function drawRtlLine(
  page: PDFPage,
  font: PDFFont,
  line: string,
  right: number,
  baseline: number,
  size: number,
): void {
  const visual = toVisualRtl(line);
  page.drawText(visual, {
    x: right - font.widthOfTextAtSize(visual, size),
    y: page.getHeight() - baseline,
    size,
    font,
    color: INK,
  });
}

type Note = { label: string; text: string };

/**
 * Writes values onto fill-in lines. A value that does not fit its line even at the smallest size
 * is cut, marked "…(1)", and written in full as a numbered note at the bottom of the page (or on
 * an added continuation page), so nothing the customer typed is lost.
 */
export class FormWriter {
  private readonly notes: Note[] = [];

  constructor(
    private readonly doc: PDFDocument,
    private readonly page: PDFPage,
    private readonly font: PDFFont,
    private readonly notesArea: Box,
    private readonly sizes = { normal: 10, min: 6.5 },
  ) {}

  text(slot: Slot, value: string, label: string): void {
    const text = cleanForFont(this.font, value);
    if (!text) return;
    const width = slot.right - slot.left;
    for (let size = slot.size ?? this.sizes.normal; size >= this.sizes.min; size -= 0.5) {
      if (this.font.widthOfTextAtSize(toVisualRtl(text), size) <= width) {
        drawRtlLine(this.page, this.font, text, slot.right, slot.baseline, size);
        return;
      }
    }
    const number = this.notes.push({ label, text });
    const marker = `…(${number})`;
    const size = this.sizes.min;
    const room = width - this.font.widthOfTextAtSize(marker, size);
    const head = truncateToWidth(this.font, text, size, room);
    drawRtlLine(this.page, this.font, `${head}${marker}`, slot.right, slot.baseline, size);
  }

  /** Draws the overflow notes. Returns the number of pages added (0 when they fit on the page). */
  finish(heading: string): number {
    if (this.notes.length === 0) return 0;
    const area = this.notesArea;
    const width = area.x1 - area.x0;
    const layout = (size: number) =>
      this.notes.flatMap((note, index) =>
        wrapWords(this.font, `(${index + 1}) ${note.label} ${note.text}`, size, width),
      );

    const size = 7;
    const leading = size * 1.25;
    const lines = layout(size);
    if ((lines.length + 1) * leading <= area.bottom - area.top) {
      let baseline = area.top + leading;
      drawRtlLine(this.page, this.font, `${heading}:`, area.x1, baseline, size);
      for (const line of lines) {
        baseline += leading;
        drawRtlLine(this.page, this.font, line, area.x1, baseline, size);
      }
      return 0;
    }

    // Too much for the bottom margin: continue on a new page in a readable size.
    drawRtlLine(this.page, this.font, `${heading} בעמוד הבא`, area.x1, area.top + leading, size);
    const { width: pageWidth, height: pageHeight } = this.page.getSize();
    let page = this.doc.addPage([pageWidth, pageHeight]);
    let added = 1;
    const big = 10;
    const bigLeading = big * 1.35;
    const right = pageWidth - 40;
    const bigLines = this.notes.flatMap((note, index) =>
      wrapWords(this.font, `(${index + 1}) ${note.label} ${note.text}`, big, right - 40),
    );
    let baseline = 60;
    drawRtlLine(page, this.font, `${heading}:`, right, baseline, big);
    baseline += bigLeading;
    for (const line of bigLines) {
      baseline += bigLeading;
      if (baseline > pageHeight - 40) {
        page = this.doc.addPage([pageWidth, pageHeight]);
        added++;
        baseline = 60;
      }
      drawRtlLine(page, this.font, line, right, baseline, big);
    }
    return added;
  }
}

/** Rounded frame around a printed word or phrase, like circling it with a pen. */
export function circle(page: PDFPage, box: Box, padding = 1.5): void {
  const x0 = box.x0 - padding;
  const x1 = box.x1 + padding;
  const top = box.top + 0.5;
  const bottom = box.bottom + 0.5;
  const r = Math.min(5, (bottom - top) / 2, (x1 - x0) / 2);
  // SVG coordinates with y pointing down from the page's top-left corner.
  const d = [
    `M ${x0 + r} ${top}`,
    `L ${x1 - r} ${top}`,
    `Q ${x1} ${top} ${x1} ${top + r}`,
    `L ${x1} ${bottom - r}`,
    `Q ${x1} ${bottom} ${x1 - r} ${bottom}`,
    `L ${x0 + r} ${bottom}`,
    `Q ${x0} ${bottom} ${x0} ${bottom - r}`,
    `L ${x0} ${top + r}`,
    `Q ${x0} ${top} ${x0 + r} ${top}`,
    "Z",
  ].join(" ");
  page.drawSvgPath(d, { x: 0, y: page.getHeight(), borderColor: INK, borderWidth: 1 });
}

/** Places a PNG inside a box, keeping its aspect ratio, centred horizontally and resting on the bottom. */
export async function drawImageInBox(
  doc: PDFDocument,
  page: PDFPage,
  png: Uint8Array,
  box: Box,
): Promise<void> {
  const image = await doc.embedPng(png);
  const scale = Math.min((box.x1 - box.x0) / image.width, (box.bottom - box.top) / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  page.drawImage(image, {
    x: box.x0 + (box.x1 - box.x0 - width) / 2,
    y: page.getHeight() - box.bottom,
    width,
    height,
  });
}

export function decodePngDataUrl(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return new Uint8Array(Buffer.from(base64, "base64"));
}
