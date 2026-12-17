import type { CustomerKind } from "@shilan/firebase/collections";

/**
 * A fill-and-sign document described as data. The same definition drives the web form, the shared
 * zod schema (client and server) and, together with a per-document layout, the signed PDF.
 */

export type YesNo = "yes" | "no";

export type FieldOption = { value: string; label: string };

/** Show the field only when another field has a value (yes/no answer or a ticked option). */
export type FieldCondition = { field: string; equals: string };

type FieldBase = {
  name: string;
  label: string;
  hint?: string;
  /** Required while visible. */
  required?: boolean;
  showIf?: FieldCondition;
  /** Short text shown above the field, for example the doc's "אם כן – למלא שם, זהות ותפקיד:". */
  lead?: string;
};

export type TextField = FieldBase & {
  kind: "text" | "textarea";
  maxLength: number;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "decimal";
};

export type IdNumberField = FieldBase & { kind: "idNumber" };
export type YesNoField = FieldBase & { kind: "yesNo" };
export type CheckboxesField = FieldBase & { kind: "checkboxes"; options: FieldOption[] };
/** Pre-printed on the document; shown for context, never submitted. */
export type FixedField = { kind: "fixed"; name: string; label: string; value: string };

export type FormField = TextField | IdNumberField | YesNoField | CheckboxesField | FixedField;
export type InputField = Exclude<FormField, FixedField>;

export type FormSection = {
  id: string;
  /** Section letter from the paper form (א, ב, ...). */
  letter: string;
  title: string;
  description?: string;
  fields: FormField[];
};

export type SignFormDefinition = {
  /** Stable key, also used as the document's docType and in the API path. */
  id: string;
  /** Bumped whenever questions or the PDF layout change. Stored with every signed copy. */
  version: string;
  customerType: CustomerKind;
  /** Route segment under /signup/{customerType}/. */
  slug: string;
  title: string;
  intro: string;
  sections: FormSection[];
  declaration: { text: string; confirmLabel: string };
};

export type FormValue = string | string[];
export type FormValues = Record<string, FormValue>;

export type SignFormSubmission = {
  values: FormValues;
  declarationAccepted: true;
  /** data:image/png;base64,... */
  signature: string;
};
