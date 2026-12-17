import { errorsByField, inputFields, isFieldVisible, type SignFormSchema } from "./engine";
import type { FormField, FormSection, FormValues, SignFormDefinition } from "./types";

/**
 * Step-by-step ("one section per page") helpers for the fill-and-sign form. Pure functions, so
 * the browser wizard and the unit tests share them. Validation still comes from the one shared
 * schema; a step only filters its issues down to the fields shown on that step.
 */

export const DECLARATION_FIELD = "declarationAccepted";
export const SIGNATURE_FIELD = "signature";
export const SIGN_STEP_ID = "sign";

export type WizardStep =
  { kind: "section"; id: string; section: FormSection } | { kind: "sign"; id: typeof SIGN_STEP_ID };

/** One step per section, in the definition's order, then the declaration and signature step. */
export function wizardSteps(definition: SignFormDefinition): WizardStep[] {
  return [
    ...definition.sections.map((section): WizardStep => ({
      kind: "section",
      id: section.id,
      section,
    })),
    { kind: "sign", id: SIGN_STEP_ID },
  ];
}

/**
 * Names validated on a step, in page order: the section's input fields that are currently shown
 * (conditional "if yes" fields only when their condition holds), or the declaration and signature.
 */
export function stepFieldNames(
  definition: SignFormDefinition,
  step: WizardStep,
  values: FormValues,
): string[] {
  if (step.kind === "sign") return [DECLARATION_FIELD, SIGNATURE_FIELD];
  return step.section.fields
    .filter((field) => field.kind !== "fixed" && isFieldVisible(definition, field, values))
    .map((field) => field.name);
}

export type WizardState = {
  values: FormValues;
  declarationAccepted: boolean;
  signature: string;
};

/** All field errors from the shared schema (empty object when the whole form is valid). */
export function formErrors(schema: SignFormSchema, state: WizardState): Record<string, string> {
  const result = schema.safeParse(state);
  return result.success ? {} : errorsByField(result.error);
}

/** Errors that belong to one step only, keyed by field name, in page order. */
export function stepErrors(
  definition: SignFormDefinition,
  step: WizardStep,
  allErrors: Record<string, string>,
  values: FormValues,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of stepFieldNames(definition, step, values)) {
    const message = allErrors[name];
    if (message) out[name] = message;
  }
  return out;
}

/** Index of the step that shows this field, or -1. */
export function stepIndexOfField(steps: WizardStep[], name: string): number {
  if (name === DECLARATION_FIELD || name === SIGNATURE_FIELD) {
    return steps.findIndex((step) => step.kind === "sign");
  }
  return steps.findIndex(
    (step) => step.kind === "section" && step.section.fields.some((field) => field.name === name),
  );
}

/** First step (in order) that has any of these errors, or -1. */
export function firstStepWithErrors(
  definition: SignFormDefinition,
  steps: WizardStep[],
  errors: Record<string, string>,
  values: FormValues,
): number {
  return steps.findIndex(
    (step) => Object.keys(stepErrors(definition, step, errors, values)).length > 0,
  );
}

/**
 * Groups a section's fields into question cards: each top-level field, followed by the
 * conditional fields that depend on it (directly or through another conditional field).
 */
export function questionGroups(section: FormSection): FormField[][] {
  const groups: FormField[][] = [];
  const groupOf = new Map<string, FormField[]>();
  for (const field of section.fields) {
    const parent = field.kind !== "fixed" && field.showIf ? groupOf.get(field.showIf.field) : null;
    if (parent) {
      parent.push(field);
      groupOf.set(field.name, parent);
    } else {
      const group = [field];
      groups.push(group);
      groupOf.set(field.name, group);
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------------------------
// Draft in sessionStorage. Never holds the signature, the declaration tick or any ID number.

const DRAFT_VERSION = 1;

export function draftStorageKey(definition: SignFormDefinition, scope: string): string {
  return `shilan:form-draft:${definition.id}:${scope}`;
}

/** Fields that may be kept in a draft: every input field except ID numbers. */
function draftableFields(definition: SignFormDefinition) {
  return inputFields(definition).filter((field) => field.kind !== "idNumber");
}

export type FormDraft = { values: Partial<FormValues>; step: number; reached: number };

export function serializeDraft(
  definition: SignFormDefinition,
  values: FormValues,
  step: number,
  reached: number,
): string {
  const kept: FormValues = {};
  for (const field of draftableFields(definition)) {
    const value = values[field.name];
    if (field.kind === "checkboxes") {
      if (Array.isArray(value)) kept[field.name] = value.filter((item) => typeof item === "string");
    } else if (typeof value === "string") {
      kept[field.name] = value;
    }
  }
  return JSON.stringify({
    v: DRAFT_VERSION,
    form: definition.id,
    formVersion: definition.version,
    step,
    reached,
    values: kept,
  });
}

/** Reads a stored draft defensively; anything unexpected is dropped. */
export function parseDraft(definition: SignFormDefinition, raw: string | null): FormDraft | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const draft = data as Record<string, unknown>;
  if (
    draft.v !== DRAFT_VERSION ||
    draft.form !== definition.id ||
    draft.formVersion !== definition.version
  ) {
    return null;
  }
  const source =
    draft.values && typeof draft.values === "object"
      ? (draft.values as Record<string, unknown>)
      : {};
  const values: Partial<FormValues> = {};
  for (const field of draftableFields(definition)) {
    const value = source[field.name];
    if (field.kind === "checkboxes") {
      if (!Array.isArray(value)) continue;
      const allowed = new Set(field.options.map((option) => option.value));
      values[field.name] = [
        ...new Set(value.filter((item): item is string => typeof item === "string")),
      ].filter((item) => allowed.has(item));
    } else if (field.kind === "yesNo") {
      if (value === "yes" || value === "no" || value === "") values[field.name] = value;
    } else if (typeof value === "string") {
      values[field.name] = value.slice(0, field.maxLength * 4);
    }
  }
  const lastStep = definition.sections.length; // the sign step
  const clamp = (n: unknown) =>
    typeof n === "number" && Number.isInteger(n) ? Math.min(Math.max(n, 0), lastStep) : 0;
  const reached = clamp(draft.reached);
  const step = Math.min(clamp(draft.step), reached);
  return { values, step, reached };
}
