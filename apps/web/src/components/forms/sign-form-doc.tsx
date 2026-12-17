"use client";

/**
 * "מילוי מסמך מקור": the form filled in place on a replica of the office's Word document
 * (private-kyc-original.doc). Answers are typed on the document's underlines, and chosen options
 * are circled like on the signed PDF. Same definition, schema and submission API as
 * ./sign-form.tsx and ./sign-form-basic.tsx; only the layout differs.
 * Served at /signup/{type}/{slug}-doc.
 */

import { Button, buttonVariants } from "@shilan/ui/components/button";
import { cn } from "@shilan/ui/lib/cn";
import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Fragment,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { emptyValues, errorsByField, isFieldVisible } from "@/lib/forms/engine";
import { getSignForm } from "@/lib/forms/registry";
import type {
  CheckboxesField,
  FormField,
  FormValues,
  InputField,
  SignFormDefinition,
} from "@/lib/forms/types";
import { SignatureField } from "./signature-field";

const DECLARATION = "declarationAccepted";
const SIGNATURE = "signature";
const fieldId = (name: string) => `f-${name}`;
const errorId = (name: string) => `${fieldId(name)}-error`;

/** Pre-printed header of the office's document. */
export const docHeader = {
  company: 'שילן שרותי המרה בע"מ',
  address: "יצחק רבין 2, בית שמש",
  institutionLabel: "מוסד כספי",
  institutionNumber: "514837947",
  officerLabel: "שם אחראי על חובות הרישום והדיווח:",
  officerName: "לוי נסים",
  title: "הכר את הלקוח",
  createdLabel: "תאריך יצירה:",
} as const;

const copy = {
  yes: "כן",
  no: "לא",
  optional: "(לא חובה)",
  howTo:
    "ממלאים ישירות על המסמך: כותבים על הקווים ולוחצים על תשובה כדי לסמן אותה בעיגול. שדות שתלויים בתשובה “כן” נפתחים אחרי הבחירה.",
  submit: "חתימה ושליחה",
  sending: "שולח...",
  summaryTitle: "יש שדות שצריך להשלים או לתקן במסמך:",
  fixErrors: "יש שדות שצריך להשלים או לתקן. סימנו אותם באדום במסמך.",
  failed: "לא הצלחנו לשלוח את הטופס. נסו שוב בעוד רגע.",
  network: "אין חיבור לשרת. בדקו את החיבור ונסו שוב.",
  date: "תאריך:",
  signature: "חתימת הלקוח:",
  employeeTitle: 'למילוי ע"י העובד:',
  employeeNote: "לשימוש המשרד בלבד. אין צורך למלא.",
  successTitle: "הטופס נחתם ונשלח",
  successBody:
    "עותק PDF חתום של הטופס נשמר באזור האישי, ברשימת המסמכים שלך. נעבור על הפרטים ונחזור אליך אם יחסר משהו.",
  toAccount: "לאזור האישי",
  messengerQuestion: "האם קיים שליח? מיהו? מהם פרטיו?",
  companionName: "שם:",
  companionId: "זהות:",
  companionRole: "תפקיד:",
};

/** Navy "pen" for everything the customer adds to the document (matches the signature pen). */
const INK = "text-[#0b2a6b]";
const CIRCLE = "border-blue-700";

type Props = {
  formId: string;
  initialValues?: Partial<FormValues>;
  today: string;
  backHref: string;
  backLabel: string;
};

export function SignFormDoc({ formId, initialValues, today, backHref, backLabel }: Props) {
  const form = getSignForm(formId);
  if (!form) return null;
  return (
    <SignFormDocInner
      definition={form.definition}
      schema={form.schema}
      initialValues={initialValues}
      today={today}
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}

type InnerProps = Omit<Props, "formId"> & {
  definition: SignFormDefinition;
  schema: NonNullable<ReturnType<typeof getSignForm>>["schema"];
};

type Ctx = {
  definition: SignFormDefinition;
  values: FormValues;
  error: (name: string) => string | undefined;
  setValue: (name: string, value: string | string[]) => void;
  touch: (name: string) => void;
};

function SignFormDocInner({
  definition,
  schema,
  initialValues,
  today,
  backHref,
  backLabel,
}: InnerProps) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => ({
    ...emptyValues(definition),
    ...(Object.fromEntries(
      Object.entries(initialValues ?? {}).filter(([, value]) => value !== undefined),
    ) as FormValues),
  }));
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [signature, setSignature] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const successRef = useRef<HTMLHeadingElement>(null);

  const errors = useMemo(() => {
    const result = schema.safeParse({ values, declarationAccepted, signature });
    return result.success ? {} : errorsByField(result.error);
  }, [schema, values, declarationAccepted, signature]);

  const visibleError = (name: string) =>
    serverErrors[name] ?? (submitted || touched[name] ? errors[name] : undefined);

  function touch(name: string) {
    setTouched((current) => (current[name] ? current : { ...current, [name]: true }));
  }

  function clearServerError(name: string) {
    setServerErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function setValue(name: string, value: string | string[]) {
    setValues((current) => ({ ...current, [name]: value }));
    clearServerError(name);
  }

  /** Field order on the document, for the error summary and for focusing the first problem. */
  function errorOrder(): string[] {
    const names = definition.sections.flatMap((section) =>
      section.fields
        .filter((field) => field.kind !== "fixed" && isFieldVisible(definition, field, values))
        .map((field) => field.name),
    );
    return [...names, DECLARATION, SIGNATURE];
  }

  function focusFirstError(found: Record<string, string>) {
    const first = errorOrder().find((name) => found[name]);
    if (!first) return;
    const element = document.getElementById(fieldId(first));
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setFormError(null);
    const parsed = schema.safeParse({ values, declarationAccepted, signature });
    if (!parsed.success) {
      setFormError(copy.fixErrors);
      focusFirstError(errorsByField(parsed.error));
      return;
    }

    setPending(true);
    try {
      const response = await fetch(`/api/forms/${definition.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ values, declarationAccepted, signature }),
      });
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      const body = (await response.json().catch(() => null)) as {
        message?: string;
        fieldErrors?: Record<string, string>;
      } | null;
      if (!response.ok) {
        const fieldErrors = body?.fieldErrors ?? {};
        setServerErrors(fieldErrors);
        setFormError(body?.message || copy.failed);
        focusFirstError(fieldErrors);
        return;
      }
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      requestAnimationFrame(() => successRef.current?.focus());
    } catch {
      setFormError(copy.network);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto w-full max-w-3xl rounded-card border border-gold-500 bg-white p-6 text-center shadow-card md:p-10">
        <CheckCircle2Icon className="mx-auto size-14 text-green-700" aria-hidden />
        <h2
          ref={successRef}
          tabIndex={-1}
          className="mt-4 text-h3 font-bold text-green-900 outline-none"
        >
          {copy.successTitle}
        </h2>
        <p role="status" className="mx-auto mt-3 max-w-xl text-body leading-relaxed">
          {copy.successBody}
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/account" className={buttonVariants({ size: "md" })}>
            {copy.toAccount}
          </Link>
          <Link
            href={backHref}
            className={cn(buttonVariants({ variant: "link-gold" }), "text-body")}
          >
            {backLabel}
          </Link>
        </div>
      </div>
    );
  }

  const ctx: Ctx = { definition, values, error: visibleError, setValue, touch };
  const f = (name: string) => findField(definition, name);
  const summary = errorOrder()
    .map((name) => ({ name, message: visibleError(name) }))
    .filter((item): item is { name: string; message: string } => Boolean(item.message));
  const showSummary = submitted && summary.length > 0;

  const summaryBox = (where: "top" | "bottom") =>
    showSummary ? (
      <div
        className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-800 sm:text-[15px]"
        aria-labelledby={`doc-errors-${where}-title`}
        role="region"
      >
        <p id={`doc-errors-${where}-title`} className="font-bold">
          {copy.summaryTitle}
        </p>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          {summary.map((item) => (
            <li key={item.name}>
              <a
                href={`#${fieldId(item.name)}`}
                onClick={(event) => {
                  event.preventDefault();
                  focusFirstError({ [item.name]: item.message });
                }}
                className="underline underline-offset-2 hover:text-red-950"
              >
                {summaryLabel(definition, item.name)}
              </a>
              {": "}
              {item.message}
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const reasons = f("reasons") as CheckboxesField;
  const services = f("services") as CheckboxesField;
  const reasonsSelected = asList(values.reasons);
  const declarationError = visibleError(DECLARATION);

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="mx-auto mb-5 w-full max-w-[210mm] text-caption leading-relaxed text-green-900/80 sm:text-body">
        {copy.howTo}
      </p>

      <div
        dir="rtl"
        className={cn(
          "mx-auto w-full max-w-[210mm] border border-black/15 bg-white text-black shadow-[0_2px_18px_rgba(0,0,0,0.12)]",
          "px-4 py-6 text-[15px] leading-relaxed sm:px-10 sm:py-10 md:px-14 md:py-12",
        )}
      >
        {showSummary ? <div className="mb-6">{summaryBox("top")}</div> : null}

        {/* Header row, as printed on the document. */}
        <header className="flex flex-col gap-3 text-sm font-bold sm:flex-row sm:items-start sm:justify-between sm:text-[15px]">
          <div>
            <p>{docHeader.company}</p>
            <p>{docHeader.address}</p>
          </div>
          <dl className="grid grid-cols-[auto_auto] justify-start gap-x-6 sm:gap-x-10">
            <dt>{docHeader.institutionLabel}</dt>
            <dd dir="ltr" className="text-end">
              {docHeader.institutionNumber}
            </dd>
            <dt>{docHeader.officerLabel}</dt>
            <dd>{docHeader.officerName}</dd>
          </dl>
        </header>

        <h2 className="mt-8 text-center text-xl font-bold underline underline-offset-4">
          {docHeader.title}
        </h2>
        <p className="mt-3 text-center font-bold">
          <span className="underline underline-offset-4">{docHeader.createdLabel}</span>{" "}
          <span dir="ltr" className={cn("inline-block min-w-28 border-b border-black px-2", INK)}>
            {today}
          </span>
        </p>

        {/* א - פרטים אישיים */}
        <DocSection title={sectionHeading(definition, "personal")}>
          <p className="ps-4">{sectionDescription(definition, "personal")}:</p>
          <div className="mt-2 flex flex-col gap-y-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-x-4">
            <LineField ctx={ctx} field={f("fullName")} label="שם:" className="sm:flex-1" />
            <LineField ctx={ctx} field={f("idNumber")} label="ת.זהות:" className="sm:flex-1" />
            <LineField
              ctx={ctx}
              field={f("occupation")}
              label="תחום עיסוק:"
              className="sm:flex-1"
            />
            <p className="whitespace-nowrap sm:pb-1">
              <span className="font-bold">{fixedLabel(definition, "status")}:</span>{" "}
              {fixedValue(definition, "status")}
            </p>
          </div>

          <div className="mt-6">
            <ChoiceGroup
              ctx={ctx}
              field={reasons}
              legend={<span className="font-bold">{reasons.label}</span>}
              separator="/ "
              itemClassName="font-bold"
              onToggle={(value, on) => {
                if (value === "other" && on) {
                  requestAnimationFrame(() =>
                    document.getElementById(fieldId("reasonOther"))?.focus(),
                  );
                }
              }}
              trailing={
                <LineField
                  ctx={ctx}
                  field={f("reasonOther")}
                  label="פרט:"
                  srLabel="אחר, פרט"
                  enabled={reasonsSelected.includes("other")}
                  className="mt-2 inline-flex w-full sm:mt-0 sm:w-auto sm:min-w-56 sm:flex-1"
                  hideLabel
                />
              }
            />
          </div>
        </DocSection>

        {/* ב - פרטי זיהוי נוספים */}
        <DocSection title={sectionHeading(definition, "identification")}>
          <div className="flex flex-col gap-3">
            <YesNoLine ctx={ctx} field={f("publicOfficeIsrael")} />
            <LineField
              ctx={ctx}
              field={f("publicOfficeIsraelRole")}
              label="אם כן מה תפקידו:"
              labelClassName="font-bold"
              enabled={values.publicOfficeIsrael === "yes"}
            />
            <YesNoLine ctx={ctx} field={f("companion")} />
            <div>
              <p className={cn("font-bold", values.companion !== "yes" && "text-black/45")}>
                {(f("companionName") as InputField).lead}
              </p>
              <div className="mt-1 flex flex-col gap-y-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-x-4">
                <LineField
                  ctx={ctx}
                  field={f("companionName")}
                  label={copy.companionName}
                  enabled={values.companion === "yes"}
                  className="sm:flex-1"
                />
                <LineField
                  ctx={ctx}
                  field={f("companionId")}
                  label={copy.companionId}
                  enabled={values.companion === "yes"}
                  className="sm:flex-1"
                />
                <LineField
                  ctx={ctx}
                  field={f("companionRole")}
                  label={copy.companionRole}
                  enabled={values.companion === "yes"}
                  className="sm:flex-1"
                />
              </div>
            </div>
            <YesNoLine ctx={ctx} field={f("publicOfficeAbroad")} />
            <YesNoLine ctx={ctx} field={f("messenger")} question={copy.messengerQuestion} />
            <LineField
              ctx={ctx}
              field={f("messengerDetails")}
              label="פרטי השליח:"
              enabled={values.messenger === "yes"}
            />
            <LineField ctx={ctx} field={f("workMethod")} label={f("workMethod").label} />
            <YesNoLine ctx={ctx} field={f("bankRefused")} />
          </div>
        </DocSection>

        {/* ג - פעילות צפויה */}
        <DocSection title={`${sectionHeading(definition, "activity")} – נא לסמן:`}>
          <ChoiceGroup
            ctx={ctx}
            field={services}
            legend={<span className="sr-only">{sectionHeading(definition, "activity")}</span>}
            separator=", "
            itemClassName="font-bold"
            end="."
            paragraph
          />
        </DocSection>

        {/* ד - היקף פעילות */}
        <DocSection title={sectionHeading(definition, "volume")}>
          <div className="flex flex-col gap-3">
            <LineField ctx={ctx} field={f("annualVolume")} label={f("annualVolume").label} />
            <LineField ctx={ctx} field={f("fundsSource")} label={f("fundsSource").label} />
            <LineField ctx={ctx} field={f("creditPurpose")} label={f("creditPurpose").label} />
            <LineField
              ctx={ctx}
              field={f("creditRepaymentSource")}
              label={f("creditRepaymentSource").label}
            />
            <YesNoLine ctx={ctx} field={f("extraGuarantor")} />
            <div className="flex flex-col gap-y-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-x-6">
              <LineField
                ctx={ctx}
                field={f("guarantorName")}
                label={f("guarantorName").label}
                enabled={values.extraGuarantor === "yes"}
                className="sm:flex-[3]"
              />
              <LineField
                ctx={ctx}
                field={f("guarantorId")}
                label={f("guarantorId").label}
                enabled={values.extraGuarantor === "yes"}
                className="sm:flex-[2]"
              />
            </div>
            <LineField
              ctx={ctx}
              field={f("guarantorRelation")}
              label={f("guarantorRelation").label}
              enabled={values.extraGuarantor === "yes"}
            />
          </div>
        </DocSection>

        {/* Declaration */}
        <section aria-label="הצהרה" className="mt-8">
          <p className="text-center font-bold">{definition.declaration.text}</p>
          <div
            className={cn(
              "mt-3 rounded-md px-2 py-1",
              declarationError && "bg-red-50 ring-1 ring-red-500",
            )}
          >
            <label className="flex min-h-10 cursor-pointer items-center gap-3">
              <input
                id={fieldId(DECLARATION)}
                type="checkbox"
                checked={declarationAccepted}
                onChange={(event) => {
                  setDeclarationAccepted(event.target.checked);
                  touch(DECLARATION);
                  clearServerError(DECLARATION);
                }}
                aria-required
                aria-invalid={declarationError ? true : undefined}
                aria-describedby={declarationError ? errorId(DECLARATION) : undefined}
                className="size-5 shrink-0 cursor-pointer accent-blue-700"
              />
              <span>{definition.declaration.confirmLabel}</span>
            </label>
            <InlineError name={DECLARATION} message={declarationError} />
          </div>
        </section>

        {/* Date and signature */}
        <section
          aria-label="תאריך וחתימה"
          className="mt-8 grid gap-6 sm:grid-cols-[auto_1fr] sm:gap-10"
        >
          <p className="font-bold sm:pt-0.5">
            {copy.date}{" "}
            <span
              dir="ltr"
              className={cn("inline-block min-w-28 border-b border-black px-2 font-normal", INK)}
            >
              {today}
            </span>
          </p>
          <SignatureField
            id={fieldId(SIGNATURE)}
            label={copy.signature}
            error={visibleError(SIGNATURE)}
            onChange={(dataUrl) => {
              setSignature(dataUrl);
              touch(SIGNATURE);
              clearServerError(SIGNATURE);
            }}
          />
        </section>

        <EmployeeSection />

        <div className="mt-10 flex flex-col gap-4 border-t border-black/10 pt-6">
          {summaryBox("bottom")}
          {formError ? (
            <p role="alert" className="rounded-md bg-red-50 p-4 text-red-800">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-col-reverse items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Link
              href={backHref}
              className={cn(buttonVariants({ variant: "link-gold" }), "text-body")}
            >
              {backLabel}
            </Link>
            <Button type="submit" disabled={pending} className="w-full sm:w-auto sm:min-w-56">
              {pending ? copy.sending : copy.submit}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Definition helpers

function findField(definition: SignFormDefinition, name: string): FormField {
  for (const section of definition.sections) {
    const found = section.fields.find((field) => field.name === name);
    if (found) return found;
  }
  throw new Error(`Unknown field "${name}" in form ${definition.id}`);
}

/** "א - פרטים אישיים", as printed on the document. */
function sectionHeading(definition: SignFormDefinition, id: string): string {
  const section = definition.sections.find((candidate) => candidate.id === id);
  return section ? `${section.letter} - ${section.title}` : "";
}

function sectionDescription(definition: SignFormDefinition, id: string): string {
  return definition.sections.find((section) => section.id === id)?.description ?? "";
}

function fixedLabel(definition: SignFormDefinition, name: string): string {
  return findField(definition, name).label;
}

function fixedValue(definition: SignFormDefinition, name: string): string {
  const field = findField(definition, name);
  return field.kind === "fixed" ? field.value : "";
}

function summaryLabel(definition: SignFormDefinition, name: string): string {
  if (name === DECLARATION) return "אישור ההצהרה";
  if (name === SIGNATURE) return "חתימת הלקוח";
  const field = findField(definition, name);
  return field.label.replace(/[:?]\s*$/, "");
}

function asList(value: string | string[] | undefined): string[] {
  return Array.isArray(value) ? value : [];
}

// ---------------------------------------------------------------------------------------------
// Document pieces

function DocSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 scroll-mt-28">
      <h3 className="mb-3 font-bold underline underline-offset-4">{title}</h3>
      {children}
    </section>
  );
}

function InlineError({ name, message }: { name: string; message?: string }) {
  if (!message) return null;
  return (
    <span id={errorId(name)} className="mt-1 block text-sm font-bold text-red-700">
      {message}
    </span>
  );
}

/**
 * An answer typed on the document's underline. On phones the line drops below its printed label
 * and takes the full width; from sm up it sits inline after the label.
 */
function LineField({
  ctx,
  field,
  label,
  srLabel,
  hideLabel,
  labelClassName,
  enabled = true,
  className,
}: {
  ctx: Ctx;
  field: FormField;
  label: string;
  srLabel?: string;
  hideLabel?: boolean;
  labelClassName?: string;
  enabled?: boolean;
  className?: string;
}) {
  if (field.kind === "fixed" || field.kind === "yesNo" || field.kind === "checkboxes") return null;
  const id = fieldId(field.name);
  const error = enabled ? ctx.error(field.name) : undefined;
  const isId = field.kind === "idNumber";
  const optional = !field.required;
  const maxLength = isId ? 10 : field.maxLength;
  const inputMode = isId ? "numeric" : field.kind === "text" ? field.inputMode : undefined;
  const autoComplete = isId ? "off" : field.kind === "text" ? field.autoComplete : undefined;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:gap-2">
        <label
          htmlFor={id}
          className={cn(
            "shrink-0",
            hideLabel && "sr-only",
            !enabled && "text-black/45",
            labelClassName,
          )}
        >
          {hideLabel ? (srLabel ?? label) : label}
          {optional ? (
            <span className="ms-1 text-xs font-normal text-black/50">{copy.optional}</span>
          ) : null}
        </label>
        {hideLabel ? (
          <span aria-hidden className={cn("shrink-0 font-bold", !enabled && "text-black/45")}>
            {label}
          </span>
        ) : null}
        <input
          id={id}
          name={field.name}
          type="text"
          value={String(ctx.values[field.name] ?? "")}
          disabled={!enabled}
          dir={isId ? "ltr" : undefined}
          inputMode={inputMode}
          autoComplete={autoComplete}
          maxLength={maxLength}
          aria-required={field.required && enabled ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId(field.name) : undefined}
          onChange={(event) =>
            ctx.setValue(
              field.name,
              isId ? event.target.value.replace(/[^\d]/g, "") : event.target.value,
            )
          }
          onBlur={() => ctx.touch(field.name)}
          className={cn(
            "min-h-10 w-full min-w-0 rounded-none border-0 border-b bg-transparent px-1 text-base outline-none sm:min-h-8 sm:flex-1 sm:text-[15px]",
            INK,
            isId && "text-end tracking-wider",
            "focus:border-b-2 focus:border-blue-700 focus:bg-blue-50/60",
            error ? "border-b-2 border-red-600 bg-red-50/70" : "border-black",
            !enabled && "cursor-not-allowed border-dashed border-black/30 bg-black/[0.03]",
          )}
        />
      </div>
      <InlineError name={field.name} message={error} />
    </div>
  );
}

/** A printed word that the customer circles by clicking it. */
function Circle({
  id,
  selected,
  role,
  onClick,
  onKeyDown,
  invalid,
  describedBy,
  className,
  children,
}: {
  id?: string;
  selected: boolean;
  role: "radio" | "checkbox";
  onClick: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      id={id}
      type="button"
      role={role}
      aria-checked={selected}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={cn(
        "inline cursor-pointer rounded-full border-2 [box-decoration-break:clone] px-1.5 py-0.5 text-start leading-[1.9] whitespace-normal transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500",
        selected ? cn(CIRCLE, INK) : "border-transparent hover:bg-blue-50",
        invalid && !selected && "text-red-800 hover:bg-red-100",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** A yes/no question with the document's "לא/כן" next to it; the chosen word gets circled. */
function YesNoLine({ ctx, field, question }: { ctx: Ctx; field: FormField; question?: string }) {
  if (field.kind !== "yesNo") return null;
  const id = fieldId(field.name);
  const value = ctx.values[field.name];
  const error = ctx.error(field.name);
  const labelId = `${id}-label`;
  const options = [
    { value: "no", label: copy.no },
    { value: "yes", label: copy.yes },
  ] as const;

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const next = options[(index + 1) % options.length]!;
    ctx.setValue(field.name, next.value);
    ctx.touch(field.name);
    document.getElementById(next.value === "no" ? id : `${id}-yes`)?.focus();
  }

  return (
    <div>
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md",
          error && "bg-red-50 px-1 ring-1 ring-red-500",
        )}
      >
        <span id={labelId} className="min-w-0 flex-1 basis-64">
          {question ?? field.label}
        </span>
        <span
          role="radiogroup"
          aria-labelledby={labelId}
          aria-required={field.required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId(field.name) : undefined}
          className="ms-auto inline-flex shrink-0 items-center font-bold italic"
        >
          {options.map((option, index) => (
            <Fragment key={option.value}>
              {index > 0 ? <span aria-hidden>/</span> : null}
              <Circle
                id={option.value === "no" ? id : `${id}-yes`}
                role="radio"
                selected={value === option.value}
                invalid={Boolean(error)}
                onClick={() => {
                  ctx.setValue(field.name, option.value);
                  ctx.touch(field.name);
                }}
                onKeyDown={(event) => onKeyDown(event, index)}
                className="min-h-10 min-w-10 text-center sm:min-h-0 sm:min-w-0"
              >
                {option.label}
              </Circle>
            </Fragment>
          ))}
        </span>
      </div>
      <InlineError name={field.name} message={error} />
    </div>
  );
}

/** The document's options in running text ("a/ b/ c" or "a, b, c."), circled when picked. */
function ChoiceGroup({
  ctx,
  field,
  legend,
  separator,
  end,
  paragraph,
  itemClassName,
  trailing,
  onToggle,
}: {
  ctx: Ctx;
  field: CheckboxesField;
  legend: ReactNode;
  separator: string;
  end?: string;
  paragraph?: boolean;
  itemClassName?: string;
  trailing?: ReactNode;
  onToggle?: (value: string, on: boolean) => void;
}) {
  const id = fieldId(field.name);
  const selected = asList(ctx.values[field.name]);
  const error = ctx.error(field.name);
  return (
    <fieldset aria-describedby={error ? errorId(field.name) : undefined}>
      <legend className="mb-1">{legend}</legend>
      <div
        className={cn(
          "rounded-md",
          paragraph ? "leading-loose" : "flex flex-wrap items-end gap-y-1",
          error && "bg-red-50 px-1 ring-1 ring-red-500",
        )}
      >
        {field.options.map((option, index) => {
          const checked = selected.includes(option.value);
          const last = index === field.options.length - 1;
          return (
            // The separator stays glued to its option, so a line never starts with "," or "/".
            <Fragment key={option.value}>
              <span className={cn("whitespace-nowrap", !paragraph && "me-1")}>
                <Circle
                  id={index === 0 ? id : `${id}-${option.value}`}
                  role="checkbox"
                  selected={checked}
                  invalid={Boolean(error)}
                  onClick={() => {
                    const next = checked
                      ? selected.filter((value) => value !== option.value)
                      : [...selected, option.value];
                    ctx.setValue(field.name, next);
                    ctx.touch(field.name);
                    onToggle?.(option.value, !checked);
                  }}
                  className={cn(
                    "min-h-10 sm:min-h-0",
                    option.label.length > 40 && "rounded-2xl",
                    itemClassName,
                  )}
                >
                  {option.value === "other" ? `${option.label},` : option.label}
                </Circle>
                {last ? (end ?? null) : <span aria-hidden>{separator.trim()}</span>}
              </span>{" "}
            </Fragment>
          );
        })}
        {trailing}
      </div>
      <InlineError name={field.name} message={error} />
    </fieldset>
  );
}

/** The office's own block at the bottom of the document; shown for completeness, never filled. */
function EmployeeSection() {
  const line = (width: string) => (
    <span aria-hidden className={cn("inline-block border-b border-black/35 align-bottom", width)} />
  );
  return (
    <section
      aria-labelledby="doc-employee-title"
      className="mt-10 rounded-md bg-black/[0.025] p-3 text-black/50 select-none sm:p-4"
    >
      <h3 id="doc-employee-title" className="font-bold underline underline-offset-4">
        {copy.employeeTitle}
      </h3>
      <p className="mt-1 text-xs">{copy.employeeNote}</p>
      <div className="mt-4 flex flex-col gap-4 text-sm sm:text-[15px]">
        <p className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <span>אני מאשר כי ביום:</span>
          {line("w-28")}
          <span>הופיע בפני</span>
          {line("w-36")}
        </p>
        <p className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <span>שם העובד שמילא את הטופס:</span>
          {line("w-40")}
          <span>מספר זהות:</span>
          {line("w-32")}
        </p>
        <p className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <span>חתימת העובד:</span>
          {line("w-40")}
        </p>
      </div>
    </section>
  );
}
