// Test helpers only (imported by *.test.ts).
import { crc32, deflateSync } from "node:zlib";
import { SIGNATURE_PREFIX } from "./signature";
import type { FormValues } from "./types";

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** A small transparent PNG with a blue scribble, like the signature pad produces. */
export function tinySignaturePng(width = 120, height = 40): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4);
    for (let x = 0; x < width; x++) {
      const wave = Math.round(height / 2 + Math.sin(x / 8) * (height / 3));
      if (Math.abs(wave - y) <= 1) {
        row.writeUInt32BE(0x0b2a6bff, 1 + x * 4);
      }
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function tinySignatureDataUrl(): string {
  return SIGNATURE_PREFIX + tinySignaturePng().toString("base64");
}

/** Fake but checksum-valid IDs: 000000018, 123456782. */
export const FAKE_ID = "000000018";
export const FAKE_ID_2 = "123456782";

/** A complete, valid KYC submission ("no" to every conditional question). */
export function validKycValues(overrides: Partial<FormValues> = {}): FormValues {
  return {
    fullName: "בדיקה בדיקה",
    idNumber: FAKE_ID,
    occupation: "הנדסת תוכנה",
    reasons: ["area_resident", "recommendation"],
    reasonOther: "",
    publicOfficeIsrael: "no",
    publicOfficeIsraelRole: "",
    companion: "no",
    companionName: "",
    companionId: "",
    companionRole: "",
    publicOfficeAbroad: "no",
    messenger: "no",
    messengerDetails: "",
    workMethod: "הגעה לסניף",
    bankRefused: "no",
    services: ["fx_conversion", "transfer_abroad"],
    annualVolume: "50,000",
    fundsSource: "משכורת",
    creditPurpose: "",
    creditRepaymentSource: "",
    extraGuarantor: "no",
    guarantorName: "",
    guarantorId: "",
    guarantorRelation: "",
    ...overrides,
  };
}

export function validKycPayload(overrides: Partial<FormValues> = {}) {
  return {
    values: validKycValues(overrides),
    declarationAccepted: true,
    signature: tinySignatureDataUrl(),
  };
}
