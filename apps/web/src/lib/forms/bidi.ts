/**
 * Minimal Unicode bidi (UBA) for one line of text in a right-to-left paragraph.
 *
 * PDF text is drawn glyph by glyph from left to right, so a Hebrew line has to be handed over in
 * visual order: Hebrew runs reversed, numbers and Latin runs kept left-to-right, brackets mirrored.
 * This follows the UBA rules that matter for form values (W1, W4-W7, N1-N2, I1-I2, L2, L4) with an
 * RTL base direction and no explicit embeddings, so the result matches what a browser shows for
 * the same text in a dir="rtl" field.
 */

type BidiClass = "R" | "L" | "EN" | "ES" | "ET" | "CS" | "WS" | "ON" | "NSM";

const RTL_RE = /[֐-׿؀-ࣿיִ-﷿ﹰ-﻿]/u;
const MARK_RE = /\p{M}/u;
const LETTER_RE = /[\p{L}\p{N}]/u;
const DIGIT_RE = /\p{Nd}/u;
const ES = new Set(["+", "-", "−"]);
const ET = new Set(["#", "$", "%", "°", "¢", "£", "¥", "€", "₪", "‰", "±"]);
const CS = new Set([",", ".", "/", ":", " "]);

const MIRROR: Record<string, string> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
  "<": ">",
  ">": "<",
  "«": "»",
  "»": "«",
};

function classify(char: string): BidiClass {
  if (MARK_RE.test(char)) return "NSM";
  if (RTL_RE.test(char)) return "R";
  if (DIGIT_RE.test(char)) return "EN";
  if (LETTER_RE.test(char)) return "L";
  if (ES.has(char)) return "ES";
  if (ET.has(char)) return "ET";
  if (CS.has(char)) return "CS";
  if (/\s/u.test(char)) return "WS";
  return "ON";
}

/** Base character plus its combining marks, so marks stay on their letter after reordering. */
function clusters(text: string): string[] {
  const out: string[] = [];
  for (const char of Array.from(text)) {
    const last = out.length - 1;
    if (last >= 0 && MARK_RE.test(char)) out[last] += char;
    else out.push(char);
  }
  return out;
}

const isStrongOrNumber = (type: BidiClass) => type === "L" || type === "R" || type === "EN";

/** Reorders one logical line (no line breaks) into left-to-right visual order for an RTL paragraph. */
export function toVisualRtl(text: string): string {
  const units = clusters(text.replace(/[\r\n]+/g, " "));
  if (units.length === 0) return "";
  if (!units.some((unit) => RTL_RE.test(unit))) {
    // No RTL letters: a purely LTR string keeps its order (an RTL paragraph only moves neutrals at
    // the edges, which is never wanted for values such as numbers or emails).
    return units.join("");
  }

  const types: BidiClass[] = units.map((unit) => classify(Array.from(unit)[0] ?? ""));

  // W4: a single separator between two European numbers joins them ("1,000", "12/05", "050-123").
  for (let i = 1; i < types.length - 1; i++) {
    const prev = types[i - 1];
    const next = types[i + 1];
    if (prev === "EN" && next === "EN" && (types[i] === "ES" || types[i] === "CS")) types[i] = "EN";
  }
  // W5: currency/percent signs next to a number belong to it.
  for (let i = 0; i < types.length; i++) {
    if (types[i] !== "ET") continue;
    let end = i;
    while (end < types.length && types[end] === "ET") end++;
    const touchesNumber = types[i - 1] === "EN" || types[end] === "EN";
    for (let k = i; k < end; k++) types[k] = touchesNumber ? "EN" : "ON";
    i = end - 1;
  }
  // W6: any separator left over is a neutral.
  for (let i = 0; i < types.length; i++) {
    const type = types[i];
    if (type === "ES" || type === "CS" || type === "ET" || type === "NSM") types[i] = "ON";
  }
  // W7: numbers inside Latin text are Latin.
  let lastStrong: BidiClass = "R";
  for (let i = 0; i < types.length; i++) {
    const type = types[i];
    if (type === "L" || type === "R") lastStrong = type;
    else if (type === "EN" && lastStrong === "L") types[i] = "L";
  }
  // N1/N2: neutrals between same-direction text take that direction; otherwise the base (RTL).
  for (let i = 0; i < types.length; i++) {
    if (isStrongOrNumber(types[i] as BidiClass)) continue;
    let end = i;
    while (end < types.length && !isStrongOrNumber(types[end] as BidiClass)) end++;
    const before = i === 0 ? "R" : types[i - 1] === "L" ? "L" : "R";
    const after = end === types.length ? "R" : types[end] === "L" ? "L" : "R";
    const resolved: BidiClass = before === after ? before : "R";
    for (let k = i; k < end; k++) types[k] = resolved;
    i = end - 1;
  }

  // I1/I2 with paragraph level 1: R -> 1, L and EN -> 2.
  const levels = types.map((type) => (type === "R" ? 1 : 2));

  // L2: reverse every run at level >= 2, then the whole line (level >= 1).
  const order = units.map((_, index) => index);
  for (let i = 0; i < order.length; i++) {
    if ((levels[order[i] as number] ?? 1) < 2) continue;
    let end = i;
    while (end < order.length && (levels[order[end] as number] ?? 1) >= 2) end++;
    const run = order.slice(i, end).reverse();
    order.splice(i, run.length, ...run);
    i = end - 1;
  }
  order.reverse();

  // L4: mirror paired punctuation that ended up right-to-left.
  return order
    .map((index) => {
      const unit = units[index] ?? "";
      return levels[index] === 1 ? (MIRROR[unit] ?? unit) : unit;
    })
    .join("");
}
