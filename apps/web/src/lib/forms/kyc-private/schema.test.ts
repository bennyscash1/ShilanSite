import { describe, expect, it } from "vitest";
import { errorsByField, formMessages } from "../engine";
import { isValidIsraeliId, normalizeIsraeliId } from "../israeli-id";
import { MAX_SIGNATURE_BYTES, SIGNATURE_PREFIX } from "../signature";
import { FAKE_ID, FAKE_ID_2, tinySignatureDataUrl, validKycPayload } from "../test-fixtures";
import { kycPrivateSchema } from "./schema";

function errorsOf(payload: unknown) {
  const result = kycPrivateSchema.safeParse(payload);
  return result.success ? {} : errorsByField(result.error);
}

describe("Israeli ID", () => {
  it("accepts checksum-valid numbers and pads short ones", () => {
    expect(isValidIsraeliId(FAKE_ID)).toBe(true);
    expect(isValidIsraeliId("18")).toBe(true);
    expect(normalizeIsraeliId("18")).toBe(FAKE_ID);
    expect(isValidIsraeliId(FAKE_ID_2)).toBe(true);
    expect(isValidIsraeliId("12345678-2")).toBe(true);
  });

  it("rejects bad checksums, letters, too many digits and all zeros", () => {
    expect(isValidIsraeliId("123456789")).toBe(false);
    expect(isValidIsraeliId("00000001a")).toBe(false);
    expect(isValidIsraeliId("1234567890")).toBe(false);
    expect(isValidIsraeliId("000000000")).toBe(false);
    expect(isValidIsraeliId("")).toBe(false);
  });
});

describe("kycPrivateSchema", () => {
  it("accepts a complete payload and normalizes it", () => {
    const result = kycPrivateSchema.safeParse(
      validKycPayload({
        idNumber: " 18 ",
        fullName: "  בדיקה בדיקה ",
        reasons: ["recommendation", "area_resident"],
      }),
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.values.idNumber).toBe(FAKE_ID);
    expect(result.data.values.fullName).toBe("בדיקה בדיקה");
    // Options keep the document's order.
    expect(result.data.values.reasons).toEqual(["area_resident", "recommendation"]);
    expect(result.data.declarationAccepted).toBe(true);
    expect(result.data.values).not.toHaveProperty("status");
  });

  it("requires the main fields", () => {
    const errors = errorsOf(
      validKycPayload({
        fullName: "",
        idNumber: "",
        occupation: " ",
        reasons: [],
        publicOfficeIsrael: "",
        services: [],
        workMethod: "",
        annualVolume: "",
        fundsSource: "",
        extraGuarantor: "",
      }),
    );
    expect(errors).toMatchObject({
      fullName: formMessages.required,
      idNumber: formMessages.required,
      occupation: formMessages.required,
      reasons: formMessages.chooseOne,
      publicOfficeIsrael: formMessages.chooseYesNo,
      services: formMessages.chooseOne,
      workMethod: formMessages.required,
      annualVolume: formMessages.required,
      fundsSource: formMessages.required,
      extraGuarantor: formMessages.chooseYesNo,
    });
  });

  it("leaves the credit questions optional", () => {
    const errors = errorsOf(validKycPayload({ creditPurpose: "", creditRepaymentSource: "" }));
    expect(errors).toEqual({});
  });

  it("validates the ID checksum", () => {
    expect(errorsOf(validKycPayload({ idNumber: "123456789" }))).toEqual({
      idNumber: formMessages.idInvalid,
    });
  });

  it("requires the 'if yes' details only when the answer is yes", () => {
    const yes = errorsOf(
      validKycPayload({
        publicOfficeIsrael: "yes",
        companion: "yes",
        messenger: "yes",
        extraGuarantor: "yes",
        reasons: ["other"],
      }),
    );
    expect(Object.keys(yes).sort()).toEqual(
      [
        "companionId",
        "companionName",
        "companionRole",
        "guarantorId",
        "guarantorName",
        "guarantorRelation",
        "messengerDetails",
        "publicOfficeIsraelRole",
        "reasonOther",
      ].sort(),
    );

    const filled = kycPrivateSchema.safeParse(
      validKycPayload({
        publicOfficeIsrael: "yes",
        publicOfficeIsraelRole: "חבר מועצה",
        companion: "yes",
        companionName: "מלווה בדיקה",
        companionId: FAKE_ID_2,
        companionRole: "עורך דין",
        extraGuarantor: "yes",
        guarantorName: "ערב בדיקה",
        guarantorId: "12345678",
        guarantorRelation: "אח",
      }),
    );
    expect(filled.success).toBe(false); // guarantor ID 012345678 has a bad checksum
    if (!filled.success)
      expect(errorsByField(filled.error)).toEqual({ guarantorId: formMessages.idInvalid });
  });

  it("drops details of questions answered no", () => {
    const result = kycPrivateSchema.safeParse(
      validKycPayload({
        publicOfficeIsraelRole: "לא אמור להישמר",
        companionId: "123",
        reasonOther: "לא אמור להישמר",
      }),
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.values.publicOfficeIsraelRole).toBe("");
    expect(result.data.values.companionId).toBe("");
    expect(result.data.values.reasonOther).toBe("");
  });

  it("rejects unknown options and over-long text", () => {
    expect(kycPrivateSchema.safeParse(validKycPayload({ services: ["casino"] })).success).toBe(
      false,
    );
    expect(errorsOf(validKycPayload({ fullName: "א".repeat(61) }))).toEqual({
      fullName: formMessages.tooLong(60),
    });
  });

  it("requires the declaration", () => {
    expect(errorsOf({ ...validKycPayload(), declarationAccepted: false })).toEqual({
      declarationAccepted: formMessages.declaration,
    });
  });

  it("checks the signature's format and size", () => {
    const base = validKycPayload();
    expect(errorsOf({ ...base, signature: "" })).toEqual({
      signature: formMessages.signatureMissing,
    });
    expect(errorsOf({ ...base, signature: "data:image/jpeg;base64,/9j/4AAQ" })).toEqual({
      signature: formMessages.signatureInvalid,
    });
    expect(errorsOf({ ...base, signature: `${SIGNATURE_PREFIX}bm90IGEgcG5n` })).toEqual({
      signature: formMessages.signatureInvalid,
    });
    expect(errorsOf({ ...base, signature: `${SIGNATURE_PREFIX}iVBORw0KGgo<script>` })).toEqual({
      signature: formMessages.signatureInvalid,
    });
    const huge = `${SIGNATURE_PREFIX}iVBORw0KGgo${"A".repeat(Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 1)}`;
    expect(errorsOf({ ...base, signature: huge })).toEqual({
      signature: formMessages.signatureTooBig,
    });
    expect(errorsOf({ ...base, signature: tinySignatureDataUrl() })).toEqual({});
  });
});
