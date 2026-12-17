// Server-only: fills the office's "הכר את הלקוח" template (A4, one page).
import { PDFDocument } from "pdf-lib";
import type { FormValues, SignFormSubmission } from "../types";
import {
  circle,
  decodePngDataUrl,
  drawImageInBox,
  embedFont,
  FormWriter,
  israelDate,
  readAsset,
  type Box,
  type Slot,
} from "../pdf/kit";
import { kycPrivateForm } from "./definition";

export const KYC_PRIVATE_TEMPLATE = "forms/kyc-private/template.pdf";
export const FORM_FONT = "fonts/LiberationSans-Regular.ttf";

/*
 * Coordinates are PDF points from the top-left corner, taken from `pdftotext -bbox-layout` of the
 * template (words) and from its fill-in underlines. Page: 595.3 x 841.9.
 */

const line = (right: number, left: number, baseline: number): Slot => ({ right, left, baseline });

const slots = {
  createdDate: line(319, 257, 98.6),
  fullName: line(548, 475, 150.2),
  idNumber: line(422, 329, 150.2),
  occupation: line(255, 166, 150.2),
  reasonOther: line(158, 46, 200),
  publicOfficeIsraelRole: line(454, 30, 254.6),
  companion: line(378, 30, 286),
  messengerDetails: line(327, 30, 317.8),
  workMethod: line(397, 113, 332.2),
  annualVolume: line(302, 184, 471),
  fundsSource: line(342, 220, 487.2),
  creditPurpose: line(431, 220, 502.3),
  creditRepaymentSource: line(452, 220, 517.3),
  extraGuarantor: line(317, 184, 532.4),
  guarantorName: line(445, 244, 548.1),
  guarantorId: line(198, 77, 548.1),
  guarantorRelation: line(235, 40, 564.4),
  signedDate: line(535, 444, 643.6),
} satisfies Record<string, Slot>;

const box = (x0: number, x1: number, top: number, bottom: number): Box => ({ x0, x1, top, bottom });

const REASONS_ROW = { top: 190.59, bottom: 203.98 };
const reasonBoxes: Record<string, Box[]> = {
  area_resident: [box(531.55, 578.28, REASONS_ROW.top, REASONS_ROW.bottom)],
  recommendation: [box(485.85, 524.9, REASONS_ROW.top, REASONS_ROW.bottom)],
  credit_need: [box(406.9, 479.15, REASONS_ROW.top, REASONS_ROW.bottom)],
  area_worker: [box(340.45, 400.2, REASONS_ROW.top, REASONS_ROW.bottom)],
  referral: [box(224.1, 333.77, REASONS_ROW.top, REASONS_ROW.bottom)],
  other: [box(194.0, 217.46, REASONS_ROW.top, REASONS_ROW.bottom)],
};

/** "לא/כן" on each question line: "לא" is the right word, "כן" the left one. */
const yesNoBoxes: Record<string, { yes: Box; no: Box }> = {
  publicOfficeIsrael: {
    yes: box(117.8, 128.02, 227.24, 240.63),
    no: box(131.25, 146.3, 227.24, 240.63),
  },
  companion: { yes: box(327.8, 338.02, 259.69, 273.08), no: box(341.25, 356.27, 259.69, 273.08) },
  publicOfficeAbroad: {
    yes: box(117.8, 128.02, 291.49, 304.88),
    no: box(131.25, 146.27, 291.49, 304.88),
  },
  messenger: { yes: box(333.8, 344.02, 307.09, 320.48), no: box(347.25, 362.27, 307.09, 320.48) },
  bankRefused: { yes: box(81.8, 92.02, 338.29, 351.68), no: box(95.25, 110.27, 338.29, 351.68) },
};

const ROW1 = { top: 384.69, bottom: 398.08 };
const ROW2 = { top: 398.49, bottom: 411.88 };
const ROW3 = { top: 412.29, bottom: 425.68 };
const ROW4 = { top: 426.09, bottom: 439.48 };
const serviceBoxes: Record<string, Box[]> = {
  fx_conversion: [box(473.45, 553.37, ROW1.top, ROW1.bottom)],
  transfer_abroad: [box(313.3, 466.67, ROW1.top, ROW1.bottom)],
  fx_exchange: [box(219.25, 306.61, ROW1.top, ROW1.bottom)],
  discounting: [box(146.95, 212.55, ROW1.top, ROW1.bottom)],
  assets_for_currency: [
    box(22.5, 140.17, ROW1.top, ROW1.bottom),
    box(518.4, 578.28, ROW2.top, ROW2.bottom),
  ],
  assets_for_assignment: [box(32.45, 511.19, ROW2.top, ROW2.bottom)],
  travelers_checks: [box(391.2, 578.24, ROW3.top, ROW3.bottom)],
  transfer_to_israel: [box(199.4, 384.39, ROW3.top, ROW3.bottom)],
  check_discounting: [
    box(22.0, 192.68, ROW3.top, ROW3.bottom),
    box(558.6, 578.27, ROW4.top, ROW4.bottom),
  ],
  credit: [box(491.15, 551.93, ROW4.top, ROW4.bottom)],
};

/** Above the "חתימת הלקוח" line, below the declaration text. */
const SIGNATURE_BOX = box(150, 282, 611.5, 645);

/** Empty bottom margin, below the employee section: full text of values too long for their line. */
const NOTES_AREA = box(25, 565, 778, 838);

const text = (values: FormValues, name: string) => {
  const value = values[name];
  return typeof value === "string" ? value : "";
};
const list = (values: FormValues, name: string) => {
  const value = values[name];
  return Array.isArray(value) ? value : [];
};

export type KycPdfInput = Pick<SignFormSubmission, "values" | "signature"> & { signedAt: Date };

export async function renderKycPrivatePdf(input: KycPdfInput): Promise<Uint8Array> {
  const { values, signedAt } = input;
  const doc = await PDFDocument.load(await readAsset(KYC_PRIVATE_TEMPLATE));
  const font = await embedFont(doc, FORM_FONT);
  const page = doc.getPage(0);
  const date = israelDate(signedAt);
  const writer = new FormWriter(doc, page, font, NOTES_AREA);
  const write = (slot: Slot, value: string, label = "") => writer.text(slot, value, label);

  write(slots.createdDate, date);

  // א - פרטים אישיים
  write(slots.fullName, text(values, "fullName"), "שם:");
  write(slots.idNumber, text(values, "idNumber"), "ת.זהות:");
  write(slots.occupation, text(values, "occupation"), "תחום עיסוק:");
  for (const reason of list(values, "reasons")) {
    for (const spot of reasonBoxes[reason] ?? []) circle(page, spot, 1.2);
  }
  write(slots.reasonOther, text(values, "reasonOther"), "אחר, פרט:");

  // ב - פרטי זיהוי נוספים
  for (const [name, spots] of Object.entries(yesNoBoxes)) {
    const answer = text(values, name);
    if (answer === "yes") circle(page, spots.yes, 1);
    if (answer === "no") circle(page, spots.no, 1);
  }
  write(slots.publicOfficeIsraelRole, text(values, "publicOfficeIsraelRole"), "מה תפקידו:");
  if (text(values, "companion") === "yes") {
    const companion = [
      text(values, "companionName"),
      text(values, "companionId") ? `ת.ז ${text(values, "companionId")}` : "",
      text(values, "companionRole"),
    ]
      .filter(Boolean)
      .join(", ");
    write(slots.companion, companion, "המלווה (שם, זהות ותפקיד):");
  }
  write(slots.messengerDetails, text(values, "messengerDetails"), "פרטי השליח:");
  write(slots.workMethod, text(values, "workMethod"), "שיטת העבודה המבוקשת:");

  // ג - פעילות צפויה
  for (const service of list(values, "services")) {
    for (const spot of serviceBoxes[service] ?? []) circle(page, spot, 1);
  }

  // ד - היקף פעילות
  write(slots.annualVolume, text(values, "annualVolume"), "היקף הפעילות הצפויה בשנה:");
  write(slots.fundsSource, text(values, "fundsSource"), "מקור הכספים:");
  write(slots.creditPurpose, text(values, "creditPurpose"), "מטרת האשראי:");
  write(slots.creditRepaymentSource, text(values, "creditRepaymentSource"), "מקור החזר האשראי:");
  const guarantor = text(values, "extraGuarantor");
  write(slots.extraGuarantor, guarantor === "yes" ? "כן" : guarantor === "no" ? "לא" : "");
  write(slots.guarantorName, text(values, "guarantorName"), "שם מחזיר האשראי הנוסף:");
  write(slots.guarantorId, text(values, "guarantorId"), "ת.ז מחזיר האשראי:");
  write(slots.guarantorRelation, text(values, "guarantorRelation"), "זיקת מקבל האשראי:");

  // Signature. The employee section ("למילוי ע"י העובד") stays blank for the office.
  write(slots.signedDate, date);
  await drawImageInBox(doc, page, decodePngDataUrl(input.signature), SIGNATURE_BOX);
  writer.finish("המשך תשובות ארוכות");

  doc.setTitle(`${kycPrivateForm.title} - ${text(values, "fullName")}`, {
    showInWindowTitleBar: true,
  });
  doc.setSubject(`${kycPrivateForm.id} v${kycPrivateForm.version}`);
  doc.setAuthor('שילן שירותי המרה בע"מ');
  doc.setCreator("shilan.co.il");
  doc.setProducer("shilan.co.il");
  doc.setCreationDate(signedAt);
  doc.setModificationDate(signedAt);
  doc.setLanguage("he-IL");

  return doc.save();
}
