"use client";

/**
 * "מסמך בסיסי": the whole form on one page (every section as a card, then declaration and
 * signature). Same definition, schema and submission API as the wizard in ./sign-form.tsx;
 * only the layout differs. Served at /signup/{type}/{slug}-basic.
 */

import { Button, buttonVariants } from "@shilan/ui/components/button";
import { Input, Textarea } from "@shilan/ui/components/form-controls";
import { cn } from "@shilan/ui/lib/cn";
import { CheckCircle2Icon, CheckIcon, PenLineIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { emptyValues, errorsByField, isFieldVisible } from "@/lib/forms/engine";
import { getSignForm } from "@/lib/forms/registry";
import type {
  CheckboxesField,
  FormField,
  FormSection,
  FormValues,
  InputField,
  SignFormDefinition,
  TextField,
} from "@/lib/forms/types";
import { SignatureField } from "./signature-field";

const DECLARATION = "declarationAccepted";
const SIGNATURE = "signature";
const fieldId = (name: string) => `f-${name}`;

const copy = {
  required: "שדה חובה",
  optional: "לא חובה",
  yes: "כן",
  no: "לא",
  submit: "חתימה ושליחה",
  sending: "שולח...",
  fixErrors: "יש שדות שצריך להשלים או לתקן. סימנו אותם באדום.",
  failed: "לא הצלחנו לשלוח את הטופס. נסו שוב בעוד רגע.",
  network: "אין חיבור לשרת. בדקו את החיבור ונסו שוב.",
  declarationTitle: "הצהרה וחתימה",
  date: "תאריך",
  signature: "חתימת הלקוח",
  successTitle: "הטופס נחתם ונשלח",
  successBody:
    "עותק PDF חתום של הטופס נשמר באזור האישי, ברשימת המסמכים שלך. נעבור על הפרטים ונחזור אליך אם יחסר משהו.",
  toAccount: "לאזור האישי",
  sectionsLabel: "חלקי הטופס",
};

type Props = {
  formId: string;
  initialValues?: Partial<FormValues>;
  today: string;
  backHref: string;
  backLabel: string;
};

export function SignFormBasic({ formId, initialValues, today, backHref, backLabel }: Props) {
  const form = getSignForm(formId);
  if (!form) return null;
  return (
    <SignFormBasicInner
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

function SignFormBasicInner({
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

  /** Field order on the page, for focusing the first problem. */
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
      <div className="rounded-card border border-gold-500 bg-white p-6 text-center shadow-card md:p-10">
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

  const sectionDone = (section: FormSection) =>
    section.fields.every(
      (field) =>
        field.kind === "fixed" ||
        !isFieldVisible(definition, field, values) ||
        (!errors[field.name] && (!field.required || hasValue(values[field.name]))),
    );
  const signDone = !errors[DECLARATION] && !errors[SIGNATURE];

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby="form-required-note">
      <nav aria-label={copy.sectionsLabel} className="mb-6">
        <ol className="flex flex-wrap gap-2">
          {definition.sections.map((section) => (
            <StepChip
              key={section.id}
              href={`#section-${section.id}`}
              done={sectionDone(section)}
              badge={section.letter}
              label={section.title}
            />
          ))}
          <StepChip
            href="#section-sign"
            done={signDone}
            badge={<PenLineIcon className="size-3.5" />}
            label={copy.declarationTitle}
          />
        </ol>
      </nav>
      <p id="form-required-note" className="mb-6 text-caption text-green-900/75">
        שדות שמסומנים ב-<span className="font-bold text-red-700">*</span> הם שדות חובה.
      </p>

      <div className="flex flex-col gap-6">
        {definition.sections.map((section) => (
          <SectionCard
            key={section.id}
            id={`section-${section.id}`}
            badge={section.letter}
            title={section.title}
            description={section.description}
          >
            {section.fields.map((field) => {
              if (!isFieldVisible(definition, field, values)) return null;
              const nested = field.kind !== "fixed" && Boolean(field.showIf);
              return (
                <div
                  key={field.name}
                  className={cn(nested && "border-s-2 border-gold-500/50 ps-4 md:ps-5")}
                >
                  <FieldControl
                    field={field}
                    values={values}
                    error={visibleError(field.name)}
                    onValue={setValue}
                    onTouch={touch}
                  />
                </div>
              );
            })}
          </SectionCard>
        ))}

        <SectionCard
          id="section-sign"
          badge={<PenLineIcon className="size-5" />}
          title={copy.declarationTitle}
        >
          <p className="rounded-control bg-cream-50 p-4 text-body leading-relaxed font-bold text-green-900">
            {definition.declaration.text}
          </p>
          <div>
            <label className="flex cursor-pointer items-start gap-3 text-body">
              <input
                id={fieldId(DECLARATION)}
                type="checkbox"
                checked={declarationAccepted}
                onChange={(event) => {
                  setDeclarationAccepted(event.target.checked);
                  touch(DECLARATION);
                  clearServerError(DECLARATION);
                }}
                aria-invalid={visibleError(DECLARATION) ? true : undefined}
                aria-describedby={
                  visibleError(DECLARATION) ? `${fieldId(DECLARATION)}-error` : undefined
                }
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-green-900"
              />
              <span>
                {definition.declaration.confirmLabel}
                <RequiredMark />
              </span>
            </label>
            <FieldError id={`${fieldId(DECLARATION)}-error`} message={visibleError(DECLARATION)} />
          </div>
          <p className="text-body">
            <span className="font-bold text-green-900">{copy.date}:</span>{" "}
            <span dir="ltr">{today}</span>
          </p>
          <SignatureField
            id={fieldId(SIGNATURE)}
            label={`${copy.signature} *`}
            error={visibleError(SIGNATURE)}
            onChange={(dataUrl) => {
              setSignature(dataUrl);
              clearServerError(SIGNATURE);
            }}
          />
        </SectionCard>
      </div>

      {formError ? (
        <p role="alert" className="mt-6 rounded-control bg-red-50 p-4 text-body text-red-800">
          {formError}
        </p>
      ) : null}
      <div className="mt-6 flex flex-col-reverse items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Link href={backHref} className={cn(buttonVariants({ variant: "link-gold" }), "text-body")}>
          {backLabel}
        </Link>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? copy.sending : copy.submit}
        </Button>
      </div>
    </form>
  );
}

function hasValue(value: string | string[] | undefined): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value?.trim());
}

function StepChip({
  href,
  done,
  badge,
  label,
}: {
  href: string;
  done: boolean;
  badge: ReactNode;
  label: string;
}) {
  return (
    <li>
      <a
        href={href}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-caption transition-colors",
          done
            ? "border-green-900 bg-green-900 text-white"
            : "border-gold-500 bg-white text-green-900 hover:bg-cream-50",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "flex size-6 items-center justify-center rounded-full font-bold",
            done ? "bg-white text-green-900" : "bg-cream-50 text-gold-700",
          )}
        >
          {done ? <CheckIcon className="size-4" strokeWidth={3} /> : badge}
        </span>
        <span>{label}</span>
        {done ? <span className="sr-only"> (הושלם)</span> : null}
      </a>
    </li>
  );
}

function SectionCard({
  id,
  badge,
  title,
  description,
  children,
}: {
  id: string;
  badge: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="scroll-mt-28 rounded-card border border-gold-500 bg-white p-5 shadow-card md:p-8"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-900 text-title font-bold text-white"
        >
          {badge}
        </span>
        <div>
          <h2 id={headingId} className="text-title font-bold text-green-900">
            {typeof badge === "string" ? <span className="sr-only">{`חלק ${badge}: `}</span> : null}
            {title}
          </h2>
          {description ? <p className="text-caption text-green-900/75">{description}</p> : null}
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-6">{children}</div>
    </section>
  );
}

function RequiredMark() {
  return (
    <span className="ms-1 font-bold text-red-700" aria-hidden>
      *
    </span>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-2 text-caption font-bold text-red-700">
      {message}
    </p>
  );
}

function describedBy(name: string, hint: boolean, error: boolean): string | undefined {
  const ids = [hint ? `${fieldId(name)}-hint` : "", error ? `${fieldId(name)}-error` : ""].filter(
    Boolean,
  );
  return ids.length ? ids.join(" ") : undefined;
}

function FieldLabelText({ field }: { field: InputField }) {
  return (
    <>
      {field.label}
      {field.required ? (
        <>
          <RequiredMark />
          <span className="sr-only"> ({copy.required})</span>
        </>
      ) : (
        <span className="ms-2 text-caption font-normal text-green-900/60">({copy.optional})</span>
      )}
    </>
  );
}

function FieldControl({
  field,
  values,
  error,
  onValue,
  onTouch,
}: {
  field: FormField;
  values: FormValues;
  error?: string;
  onValue: (name: string, value: string | string[]) => void;
  onTouch: (name: string) => void;
}) {
  if (field.kind === "fixed") {
    return (
      <p className="text-body">
        <span className="font-bold text-green-900">{field.label}:</span> {field.value}
      </p>
    );
  }

  const id = fieldId(field.name);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const lead = field.lead ? (
    <p className="mb-3 text-body font-bold text-green-900">{field.lead}</p>
  ) : null;
  const hint = field.hint ? (
    <p id={hintId} className="mt-1 text-caption text-green-900/75">
      {field.hint}
    </p>
  ) : null;

  if (field.kind === "yesNo") {
    const value = values[field.name];
    return (
      <>
        {lead}
        <fieldset aria-describedby={describedBy(field.name, Boolean(field.hint), Boolean(error))}>
          <legend className="text-body leading-snug font-bold text-green-900">
            <FieldLabelText field={field} />
          </legend>
          {hint}
          <div className="mt-3 flex gap-3">
            {(["yes", "no"] as const).map((option, index) => (
              <label key={option} className="relative">
                <input
                  id={index === 0 ? id : `${id}-${option}`}
                  type="radio"
                  name={field.name}
                  value={option}
                  checked={value === option}
                  onChange={() => {
                    onValue(field.name, option);
                    onTouch(field.name);
                  }}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    "flex min-h-11 min-w-24 cursor-pointer items-center justify-center gap-2 rounded-control border px-5 text-body shadow-control transition-colors",
                    "peer-checked:border-green-900 peer-checked:bg-green-900 peer-checked:text-white",
                    "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold-500",
                    error
                      ? "border-red-600 bg-white"
                      : "border-gold-500 bg-white hover:bg-cream-50",
                  )}
                >
                  {option === "yes" ? copy.yes : copy.no}
                </span>
              </label>
            ))}
          </div>
          <FieldError id={errorId} message={error} />
        </fieldset>
      </>
    );
  }

  if (field.kind === "checkboxes") {
    return (
      <CheckboxGroup
        field={field}
        values={values}
        error={error}
        lead={lead}
        hint={hint}
        onValue={onValue}
        onTouch={onTouch}
      />
    );
  }

  const textField = field as TextField | (InputField & { kind: "idNumber" });
  const isId = textField.kind === "idNumber";
  const common = {
    id,
    name: field.name,
    value: String(values[field.name] ?? ""),
    onBlur: () => onTouch(field.name),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy(field.name, Boolean(field.hint), Boolean(error)),
    "aria-required": field.required || undefined,
    className: cn(
      "text-body lg:min-h-11",
      error && "outline-2 outline-red-400",
      isId && "text-end tracking-wider",
    ),
  };

  return (
    <div>
      {lead}
      <label htmlFor={id} className="block text-body leading-snug font-bold text-green-900">
        <FieldLabelText field={field} />
      </label>
      {hint}
      <div className="mt-2">
        {textField.kind === "textarea" ? (
          <Textarea
            {...common}
            rows={3}
            maxLength={textField.maxLength}
            onChange={(event) => onValue(field.name, event.target.value)}
          />
        ) : (
          <Input
            {...common}
            type="text"
            dir={isId ? "ltr" : undefined}
            inputMode={
              isId ? "numeric" : textField.kind === "text" ? textField.inputMode : undefined
            }
            autoComplete={
              isId ? "off" : textField.kind === "text" ? textField.autoComplete : undefined
            }
            maxLength={isId ? 10 : textField.kind === "text" ? textField.maxLength : undefined}
            onChange={(event) =>
              onValue(
                field.name,
                isId ? event.target.value.replace(/[^\d]/g, "") : event.target.value,
              )
            }
          />
        )}
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function CheckboxGroup({
  field,
  values,
  error,
  lead,
  hint,
  onValue,
  onTouch,
}: {
  field: CheckboxesField;
  values: FormValues;
  error?: string;
  lead: ReactNode;
  hint: ReactNode;
  onValue: (name: string, value: string[]) => void;
  onTouch: (name: string) => void;
}) {
  const id = fieldId(field.name);
  const selected = Array.isArray(values[field.name]) ? (values[field.name] as string[]) : [];
  const wide = field.options.some((option) => option.label.length > 40);
  return (
    <>
      {lead}
      <fieldset aria-describedby={describedBy(field.name, Boolean(field.hint), Boolean(error))}>
        <legend className="text-body leading-snug font-bold text-green-900">
          <FieldLabelText field={field} />
        </legend>
        {hint}
        <div
          className={cn(
            "mt-3 grid grid-cols-1 gap-2",
            !wide && "sm:grid-cols-2",
            wide && "md:grid-cols-2",
          )}
        >
          {field.options.map((option, index) => {
            const checked = selected.includes(option.value);
            return (
              <label
                key={option.value}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-control border px-3 py-2.5 text-body leading-snug transition-colors",
                  checked
                    ? "border-green-900 bg-cream-50"
                    : "border-gold-500/40 bg-white hover:bg-cream-50",
                  error && !checked && "border-red-600/60",
                )}
              >
                <input
                  id={index === 0 ? id : `${id}-${option.value}`}
                  type="checkbox"
                  name={field.name}
                  value={option.value}
                  checked={checked}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...selected, option.value]
                      : selected.filter((value) => value !== option.value);
                    onValue(field.name, next);
                    onTouch(field.name);
                  }}
                  aria-invalid={error ? true : undefined}
                  className="mt-0.5 size-5 shrink-0 cursor-pointer accent-green-900"
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </fieldset>
    </>
  );
}
