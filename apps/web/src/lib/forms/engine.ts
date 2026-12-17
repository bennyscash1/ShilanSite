import { z } from "zod";
import { isValidIsraeliId, normalizeIsraeliId } from "./israeli-id";
import { checkSignatureDataUrl } from "./signature";
import type {
  FormField,
  FormValue,
  FormValues,
  InputField,
  SignFormDefinition,
  SignFormSubmission,
} from "./types";

/** Hebrew validation messages, shared by the browser and the API. */
export const formMessages = {
  required: "יש למלא את השדה",
  chooseYesNo: "יש לבחור כן או לא",
  chooseOne: "יש לבחור לפחות אפשרות אחת",
  idInvalid: "מספר הזהות אינו תקין. יש לבדוק את 9 הספרות.",
  tooLong: (max: number) => `אפשר לכתוב עד ${max} תווים`,
  declaration: "יש לאשר את ההצהרה לפני החתימה",
  signatureMissing: "יש לחתום בתיבת החתימה",
  signatureInvalid: "החתימה אינה תקינה. נקו את התיבה וחתמו שוב.",
  signatureTooBig: "קובץ החתימה גדול מדי. נקו את התיבה וחתמו שוב.",
} as const;

const MAX_ID_INPUT = 12;

export function inputFields(definition: SignFormDefinition): InputField[] {
  return definition.sections.flatMap((section) =>
    section.fields.filter((field): field is InputField => field.kind !== "fixed"),
  );
}

export function emptyValues(definition: SignFormDefinition): FormValues {
  return Object.fromEntries(
    inputFields(definition).map((field) => [field.name, field.kind === "checkboxes" ? [] : ""]),
  );
}

function fieldByName(definition: SignFormDefinition, name: string): FormField | undefined {
  for (const section of definition.sections) {
    const found = section.fields.find((field) => field.name === name);
    if (found) return found;
  }
  return undefined;
}

/** True when the field's showIf condition (and its parent's) holds for these values. */
export function isFieldVisible(
  definition: SignFormDefinition,
  field: FormField,
  values: FormValues,
  depth = 0,
): boolean {
  if (field.kind === "fixed" || !field.showIf) return true;
  if (depth > 5) return false;
  const parent = fieldByName(definition, field.showIf.field);
  if (parent && !isFieldVisible(definition, parent, values, depth + 1)) return false;
  const value = values[field.showIf.field];
  return Array.isArray(value) ? value.includes(field.showIf.equals) : value === field.showIf.equals;
}

function asText(value: FormValue | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function asList(value: FormValue | undefined): string[] {
  return Array.isArray(value) ? value : [];
}

function fieldShape(field: InputField): z.ZodType<FormValue | undefined> {
  switch (field.kind) {
    case "text":
    case "textarea":
      // The exact limit is checked below with a Hebrew message; this only bounds the payload.
      return z
        .string()
        .max(field.maxLength * 4, formMessages.tooLong(field.maxLength))
        .optional();
    case "idNumber":
      return z
        .string()
        .max(MAX_ID_INPUT * 2, formMessages.idInvalid)
        .optional();
    case "yesNo":
      return z.enum(["yes", "no", ""]).optional();
    case "checkboxes":
      return z
        .array(z.enum(field.options.map((option) => option.value) as [string, ...string[]]))
        .max(field.options.length)
        .optional();
  }
}

/**
 * Builds the one schema used by the form and by the API. Output values are normalized: text is
 * trimmed, ID numbers are padded to 9 digits, and fields hidden by a "no" answer are emptied.
 */
export function buildFormSchema(definition: SignFormDefinition) {
  const fields = inputFields(definition);
  const valuesShape = z.object(
    Object.fromEntries(fields.map((field) => [field.name, fieldShape(field)])),
  );

  return z
    .object({
      values: valuesShape,
      declarationAccepted: z.unknown(),
      signature: z.unknown(),
    })
    .superRefine((input, ctx) => {
      const values = input.values as FormValues;
      for (const field of fields) {
        if (!isFieldVisible(definition, field, values)) continue;
        const path = ["values", field.name];
        const raw = values[field.name];
        if (field.kind === "checkboxes") {
          if (field.required && asList(raw).length === 0)
            ctx.addIssue({ code: "custom", message: formMessages.chooseOne, path });
          continue;
        }
        const text = asText(raw);
        if (!text) {
          if (field.required) {
            const message =
              field.kind === "yesNo" ? formMessages.chooseYesNo : formMessages.required;
            ctx.addIssue({ code: "custom", message, path });
          }
          continue;
        }
        if (field.kind === "idNumber" && !isValidIsraeliId(text)) {
          ctx.addIssue({ code: "custom", message: formMessages.idInvalid, path });
        }
        if ((field.kind === "text" || field.kind === "textarea") && text.length > field.maxLength) {
          ctx.addIssue({ code: "custom", message: formMessages.tooLong(field.maxLength), path });
        }
      }
      if (input.declarationAccepted !== true) {
        ctx.addIssue({
          code: "custom",
          message: formMessages.declaration,
          path: ["declarationAccepted"],
        });
      }
      const problem = checkSignatureDataUrl(input.signature);
      if (problem) {
        const message =
          problem === "missing"
            ? formMessages.signatureMissing
            : problem === "size"
              ? formMessages.signatureTooBig
              : formMessages.signatureInvalid;
        ctx.addIssue({ code: "custom", message, path: ["signature"] });
      }
    })
    .transform((input): SignFormSubmission => {
      const raw = input.values as FormValues;
      const values: FormValues = {};
      for (const field of fields) {
        const visible = isFieldVisible(definition, field, raw);
        if (field.kind === "checkboxes") {
          // Keep the definition's order, whatever order the boxes were ticked in.
          const picked = new Set(asList(raw[field.name]));
          values[field.name] = visible
            ? field.options.map((option) => option.value).filter((value) => picked.has(value))
            : [];
          continue;
        }
        const text = visible ? asText(raw[field.name]) : "";
        values[field.name] = field.kind === "idNumber" && text ? normalizeIsraeliId(text) : text;
      }
      return { values, declarationAccepted: true, signature: input.signature as string };
    });
}

export type SignFormSchema = ReturnType<typeof buildFormSchema>;

/** First message per field: field name for values, plus "declarationAccepted" and "signature". */
export function errorsByField(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const [first, second] = issue.path;
    const key = first === "values" && typeof second === "string" ? second : String(first ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}
