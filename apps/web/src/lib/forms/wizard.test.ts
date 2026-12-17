import { describe, expect, it } from "vitest";
import { formMessages } from "./engine";
import { kycPrivateForm, kycPrivateSchema } from "./kyc-private/schema";
import { FAKE_ID, tinySignatureDataUrl, validKycValues } from "./test-fixtures";
import type { WizardStep } from "./wizard";
import {
  DECLARATION_FIELD,
  SIGNATURE_FIELD,
  draftStorageKey,
  firstStepWithErrors,
  formErrors,
  parseDraft,
  questionGroups,
  serializeDraft,
  stepErrors,
  stepFieldNames,
  stepIndexOfField,
  wizardSteps,
} from "./wizard";

const steps = wizardSteps(kycPrivateForm);
const step = (id: string) => steps.find((s) => s.id === id) as WizardStep;

function errorsFor(values = validKycValues(), declarationAccepted = true, signature = "") {
  return formErrors(kycPrivateSchema, {
    values,
    declarationAccepted,
    signature: signature || tinySignatureDataUrl(),
  });
}

describe("wizard steps", () => {
  it("has one step per section, in order, then the sign step", () => {
    expect(steps.map((s) => s.id)).toEqual([
      "personal",
      "identification",
      "activity",
      "volume",
      "sign",
    ]);
  });

  it("lists only the fields shown on a step, including conditional ones when shown", () => {
    const values = validKycValues();
    expect(stepFieldNames(kycPrivateForm, step("personal"), values)).toEqual([
      "fullName",
      "idNumber",
      "occupation",
      "reasons",
    ]);
    const withOther = validKycValues({ reasons: ["other"] });
    expect(stepFieldNames(kycPrivateForm, step("personal"), withOther)).toContain("reasonOther");
    expect(stepFieldNames(kycPrivateForm, step("sign"), values)).toEqual([
      DECLARATION_FIELD,
      SIGNATURE_FIELD,
    ]);
  });

  it("finds the step of a field", () => {
    expect(stepIndexOfField(steps, "idNumber")).toBe(0);
    expect(stepIndexOfField(steps, "companionId")).toBe(1);
    expect(stepIndexOfField(steps, "services")).toBe(2);
    expect(stepIndexOfField(steps, "guarantorId")).toBe(3);
    expect(stepIndexOfField(steps, SIGNATURE_FIELD)).toBe(4);
    expect(stepIndexOfField(steps, "nope")).toBe(-1);
  });
});

describe("per-step validation", () => {
  it("a valid form has no errors on any step", () => {
    const errors = errorsFor();
    for (const s of steps)
      expect(stepErrors(kycPrivateForm, s, errors, validKycValues())).toEqual({});
  });

  it("reports only the current step's fields", () => {
    const values = validKycValues({ fullName: "", services: [], annualVolume: "" });
    const errors = errorsFor(values, false, "");
    expect(stepErrors(kycPrivateForm, step("personal"), errors, values)).toEqual({
      fullName: formMessages.required,
    });
    expect(stepErrors(kycPrivateForm, step("identification"), errors, values)).toEqual({});
    expect(stepErrors(kycPrivateForm, step("activity"), errors, values)).toEqual({
      services: formMessages.chooseOne,
    });
    expect(stepErrors(kycPrivateForm, step("volume"), errors, values)).toEqual({
      annualVolume: formMessages.required,
    });
    expect(Object.keys(stepErrors(kycPrivateForm, step("sign"), errors, values))).toEqual([
      DECLARATION_FIELD,
    ]);
  });

  it("validates conditional fields only while they are shown", () => {
    const shown = validKycValues({ companion: "yes" });
    const shownErrors = stepErrors(kycPrivateForm, step("identification"), errorsFor(shown), shown);
    expect(Object.keys(shownErrors)).toEqual(["companionName", "companionId", "companionRole"]);

    const filled = validKycValues({
      companion: "yes",
      companionName: "מלווה",
      companionId: "123",
      companionRole: "אח",
    });
    expect(stepErrors(kycPrivateForm, step("identification"), errorsFor(filled), filled)).toEqual({
      companionId: formMessages.idInvalid,
    });

    const hidden = validKycValues({ companion: "no", companionId: "123" });
    expect(stepErrors(kycPrivateForm, step("identification"), errorsFor(hidden), hidden)).toEqual(
      {},
    );
  });

  it("finds the first step with errors", () => {
    const values = validKycValues({ annualVolume: "", bankRefused: "" });
    expect(firstStepWithErrors(kycPrivateForm, steps, errorsFor(values), values)).toBe(1);
    expect(firstStepWithErrors(kycPrivateForm, steps, errorsFor(), validKycValues())).toBe(-1);
  });
});

describe("question cards", () => {
  it("keeps each conditional field in its parent's card", () => {
    const names = (id: string) =>
      questionGroups((step(id) as Extract<WizardStep, { kind: "section" }>).section).map((g) =>
        g.map((f) => f.name),
      );
    expect(names("personal")).toEqual([
      ["fullName"],
      ["idNumber"],
      ["occupation"],
      ["status"],
      ["reasons", "reasonOther"],
    ]);
    expect(names("identification")).toEqual([
      ["publicOfficeIsrael", "publicOfficeIsraelRole"],
      ["companion", "companionName", "companionId", "companionRole"],
      ["publicOfficeAbroad"],
      ["messenger", "messengerDetails"],
      ["workMethod"],
      ["bankRefused"],
    ]);
    expect(names("volume").at(-1)).toEqual([
      "extraGuarantor",
      "guarantorName",
      "guarantorId",
      "guarantorRelation",
    ]);
  });
});

describe("draft", () => {
  const values = validKycValues({
    companion: "yes",
    companionName: "מלווה",
    companionId: FAKE_ID,
    extraGuarantor: "yes",
    guarantorId: FAKE_ID,
  });

  it("never stores ID numbers, the signature or the declaration", () => {
    const raw = serializeDraft(
      kycPrivateForm,
      { ...values, signature: tinySignatureDataUrl(), declarationAccepted: "yes" },
      2,
      3,
    );
    expect(raw).not.toContain(FAKE_ID);
    expect(raw).not.toContain("data:image");
    const stored = JSON.parse(raw) as { values: Record<string, unknown> };
    for (const name of [
      "idNumber",
      "companionId",
      "guarantorId",
      "signature",
      "declarationAccepted",
    ]) {
      expect(stored.values).not.toHaveProperty(name);
    }
    expect(stored.values.fullName).toBe(values.fullName);
    expect(stored.values.services).toEqual(values.services);
  });

  it("round-trips answers and steps", () => {
    const draft = parseDraft(kycPrivateForm, serializeDraft(kycPrivateForm, values, 2, 3));
    expect(draft?.step).toBe(2);
    expect(draft?.reached).toBe(3);
    expect(draft?.values.companionName).toBe("מלווה");
    expect(draft?.values.reasons).toEqual(values.reasons);
    expect(draft?.values).not.toHaveProperty("idNumber");
  });

  it("drops tampered or foreign data", () => {
    expect(parseDraft(kycPrivateForm, null)).toBeNull();
    expect(parseDraft(kycPrivateForm, "not json")).toBeNull();
    expect(parseDraft(kycPrivateForm, JSON.stringify({ v: 1, form: "other" }))).toBeNull();
    const tampered = JSON.stringify({
      v: 1,
      form: kycPrivateForm.id,
      formVersion: kycPrivateForm.version,
      step: 9,
      reached: 99,
      values: {
        idNumber: FAKE_ID,
        reasons: ["other", "bogus", 5, "other"],
        companion: "maybe",
        fullName: 42,
        occupation: "x".repeat(1000),
      },
    });
    const draft = parseDraft(kycPrivateForm, tampered);
    expect(draft?.reached).toBe(4);
    expect(draft?.step).toBe(4);
    expect(draft?.values).not.toHaveProperty("idNumber");
    expect(draft?.values.reasons).toEqual(["other"]);
    expect(draft?.values).not.toHaveProperty("companion");
    expect(draft?.values).not.toHaveProperty("fullName");
    expect((draft?.values.occupation as string).length).toBe(240);
  });

  it("is keyed per form and per user", () => {
    expect(draftStorageKey(kycPrivateForm, "u1")).not.toBe(draftStorageKey(kycPrivateForm, "u2"));
  });
});
