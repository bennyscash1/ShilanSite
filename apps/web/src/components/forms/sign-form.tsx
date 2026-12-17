"use client";

import { Button, buttonVariants } from "@shilan/ui/components/button";
import { Input, Textarea } from "@shilan/ui/components/form-controls";
import { cn } from "@shilan/ui/lib/cn";
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  PenLineIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { emptyValues, isFieldVisible } from "@/lib/forms/engine";
import { getSignForm } from "@/lib/forms/registry";
import type {
  CheckboxesField,
  FormField,
  FormSection,
  FormValue,
  FormValues,
  InputField,
  SignFormDefinition,
  TextField,
} from "@/lib/forms/types";
import {
  DECLARATION_FIELD as DECLARATION,
  SIGNATURE_FIELD as SIGNATURE,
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
  type WizardStep,
} from "@/lib/forms/wizard";
import { SignatureField } from "./signature-field";

const fieldId = (name: string) => `f-${name}`;
const stepHeadingId = (id: string) => `wizard-step-${id}-title`;

const copy = {
  required: "שדה חובה",
  optional: "לא חובה",
  yes: "כן",
  no: "לא",
  next: "הבא",
  previous: "הקודם",
  submit: "חתימה ושליחה",
  sending: "שולח...",
  fixStep: "יש שדות בשלב הזה שצריך להשלים או לתקן. סימנו אותם באדום.",
  fixEarlier: "חסרים פרטים באחד השלבים הקודמים. החזרנו אותך לשם כדי להשלים אותם.",
  failed: "לא הצלחנו לשלוח את הטופס. נסו שוב בעוד רגע.",
  network: "אין חיבור לשרת. בדקו את החיבור ונסו שוב.",
  declarationTitle: "הצהרה וחתימה",
  summaryTitle: "סיכום התשובות",
  summaryIntro: "כדאי לעבור על התשובות לפני החתימה. אפשר לחזור לכל חלק ולתקן.",
  edit: "עריכה",
  empty: "—",
  date: "תאריך",
  signature: "חתימת הלקוח",
  successTitle: "הטופס נחתם ונשלח",
  successBody:
    "עותק PDF חתום של הטופס נשמר באזור האישי, ברשימת המסמכים שלך. נעבור על הפרטים ונחזור אליך אם יחסר משהו.",
  toAccount: "לאזור האישי",
  stepsLabel: "שלבי הטופס",
  stepOf: (current: number, total: number) => `שלב ${current} מתוך ${total}`,
  completed: "(הושלם)",
  draftRestored:
    "שחזרנו את התשובות שמילאת קודם. מטעמי אבטחה מספרי תעודת הזהות והחתימה לא נשמרים, ויש למלא אותם שוב.",
};

type Props = {
  formId: string;
  initialValues?: Partial<FormValues>;
  today: string;
  backHref: string;
  backLabel: string;
  /** Keeps the sessionStorage draft per signed-in user. Omit to turn the draft off. */
  draftScope?: string;
};

export function SignForm({ formId, ...props }: Props) {
  const form = getSignForm(formId);
  if (!form) return null;
  return <SignFormInner definition={form.definition} schema={form.schema} {...props} />;
}

type InnerProps = Omit<Props, "formId"> & {
  definition: SignFormDefinition;
  schema: NonNullable<ReturnType<typeof getSignForm>>["schema"];
};

type FocusRequest = { target: string; id: number };

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the draft is a convenience only.
  }
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function SignFormInner({
  definition,
  schema,
  initialValues,
  today,
  backHref,
  backLabel,
  draftScope,
}: InnerProps) {
  const router = useRouter();
  const steps = useMemo(() => wizardSteps(definition), [definition]);
  const lastStep = steps.length - 1;
  const draftKey = draftScope ? draftStorageKey(definition, draftScope) : null;

  const [values, setValues] = useState<FormValues>(() => ({
    ...emptyValues(definition),
    ...(Object.fromEntries(
      Object.entries(initialValues ?? {}).filter(([, value]) => value !== undefined),
    ) as FormValues),
  }));
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [signature, setSignature] = useState("");
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);

  const errors = useMemo(
    () => formErrors(schema, { values, declarationAccepted, signature }),
    [schema, values, declarationAccepted, signature],
  );

  // Restore a draft from this browser tab once, after hydration (sessionStorage is client-only,
  // so reading it during render would make the server and client markup differ).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!draftKey) {
      setDraftReady(true);
      return;
    }
    const draft = parseDraft(definition, readStorage(draftKey));
    const changed =
      draft &&
      Object.entries(draft.values).some(
        ([name, value]) => JSON.stringify(value) !== JSON.stringify(values[name]),
      );
    if (draft && changed) {
      const merged = { ...values, ...draft.values } as FormValues;
      const restoredErrors = formErrors(schema, {
        values: merged,
        declarationAccepted: false,
        signature: "",
      });
      const firstOpen = firstStepWithErrors(definition, steps, restoredErrors, merged);
      setValues(merged);
      setReached(draft.reached);
      setStep(Math.min(draft.step, firstOpen < 0 ? draft.step : firstOpen));
      setDraftRestored(true);
    }
    setDraftReady(true);
    // Runs once on mount; later changes are saved by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!draftKey || !draftReady || done) return;
    writeStorage(draftKey, serializeDraft(definition, values, step, reached));
  }, [draftKey, draftReady, done, definition, values, step, reached]);

  // While the wizard is open, phones get a sticky action bar; lift the floating buttons above it.
  useEffect(() => {
    if (done) return;
    const root = document.documentElement;
    root.dataset.stickyActions = "";
    return () => {
      delete root.dataset.stickyActions;
    };
  }, [done]);

  // Move focus after the new step has rendered: to its heading, or to a field with an error.
  useEffect(() => {
    if (!focusRequest) return;
    const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
    if (focusRequest.target === "heading") {
      topRef.current?.scrollIntoView({ behavior, block: "start" });
      document.getElementById(stepHeadingId(steps[step]!.id))?.focus({ preventScroll: true });
      return;
    }
    const element = document.getElementById(fieldId(focusRequest.target));
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ behavior, block: "center" });
  }, [focusRequest, step, steps]);

  const requestFocus = (target: string) => setFocusRequest({ target, id: Date.now() });

  const visibleError = (name: string) =>
    serverErrors[name] ?? (touched[name] ? errors[name] : undefined);

  function touch(name: string) {
    setTouched((current) => (current[name] ? current : { ...current, [name]: true }));
  }

  function revealStep(index: number, currentValues = values) {
    const names = stepFieldNames(definition, steps[index]!, currentValues);
    setTouched((current) => {
      const next = { ...current };
      for (const name of names) next[name] = true;
      return next;
    });
  }

  function clearServerError(name: string) {
    setServerErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function setValue(name: string, value: FormValue) {
    setValues((current) => ({ ...current, [name]: value }));
    clearServerError(name);
  }

  function goToStep(index: number) {
    setFormError(null);
    setStep(index);
    setReached((current) => Math.max(current, index));
    requestFocus("heading");
  }

  /** Validates the current step; on problems shows them and focuses the first one. */
  function currentStepIsValid(): boolean {
    const found = stepErrors(definition, steps[step]!, errors, values);
    const first = Object.keys(found)[0];
    if (!first) return true;
    revealStep(step);
    setFormError(copy.fixStep);
    requestFocus(first);
    return false;
  }

  function onNext() {
    if (step < lastStep && currentStepIsValid()) goToStep(step + 1);
  }

  function onJump(index: number) {
    if (index === step || index > reached) return;
    // Going forward still requires the current step to be complete.
    if (index > step && !currentStepIsValid()) return;
    goToStep(index);
  }

  /** Shows a set of errors (client or server) on the first step that has one. */
  function showErrorsFrom(found: Record<string, string>, message: string) {
    const index = firstStepWithErrors(definition, steps, found, values);
    const target = index >= 0 ? index : step;
    const first = Object.keys(stepErrors(definition, steps[target]!, found, values))[0];
    revealStep(target);
    setStep(target);
    setFormError(target === step ? message : copy.fixEarlier);
    requestFocus(first ?? "heading");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (step < lastStep) {
      // Enter in a text field moves on instead of submitting.
      onNext();
      return;
    }
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      showErrorsFrom(errors, copy.fixStep);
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
        if (Object.keys(fieldErrors).some((name) => stepIndexOfField(steps, name) >= 0)) {
          showErrorsFrom(fieldErrors, body?.message || copy.failed);
        } else {
          setFormError(body?.message || copy.failed);
        }
        return;
      }
      if (draftKey) writeStorage(draftKey, null);
      setDone(true);
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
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

  const current = steps[step]!;
  const onSign = current.kind === "sign";

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby="form-required-note">
      <div ref={topRef} className="scroll-mt-24 lg:scroll-mt-36">
        <StepIndicator steps={steps} step={step} reached={reached} onJump={onJump} />
      </div>

      {draftRestored ? (
        <p className="mt-5 rounded-control border border-gold-500/40 bg-white p-4 text-caption leading-relaxed text-green-900">
          {copy.draftRestored}
        </p>
      ) : null}

      <p id="form-required-note" className="mt-5 text-caption text-green-900/75">
        שדות שמסומנים ב-<span className="font-bold text-red-700">*</span> הם שדות חובה.
      </p>

      <div className="mt-5">
        {current.kind === "section" ? (
          <SectionStep
            section={current.section}
            definition={definition}
            values={values}
            visibleError={visibleError}
            onValue={setValue}
            onTouch={touch}
          />
        ) : null}

        {/* The sign step stays mounted (hidden) so a drawn signature survives going back. */}
        <div hidden={!onSign}>
          <StepHeading id={stepHeadingId("sign")} badge={<PenLineIcon className="size-5" />}>
            {copy.declarationTitle}
          </StepHeading>
          <div className="mt-5 flex flex-col gap-4 md:gap-5">
            <Summary
              definition={definition}
              steps={steps}
              values={values}
              onEdit={(index) => goToStep(index)}
            />
            <QuestionCard invalid={Boolean(visibleError(DECLARATION))}>
              <p className="rounded-control bg-cream-50 p-4 text-body leading-relaxed font-bold text-green-900">
                {definition.declaration.text}
              </p>
              <div className="mt-4">
                <ChoiceRow
                  checked={declarationAccepted}
                  invalid={Boolean(visibleError(DECLARATION))}
                >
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
                    <span className="sr-only"> ({copy.required})</span>
                  </span>
                </ChoiceRow>
                <FieldError
                  id={`${fieldId(DECLARATION)}-error`}
                  message={visibleError(DECLARATION)}
                />
              </div>
            </QuestionCard>
            <QuestionCard invalid={Boolean(visibleError(SIGNATURE))}>
              <p className="mb-4 text-body">
                <span className="font-bold text-green-900">{copy.date}:</span>{" "}
                <span dir="ltr">{today}</span>
              </p>
              <SignatureField
                id={fieldId(SIGNATURE)}
                label={`${copy.signature} *`}
                error={visibleError(SIGNATURE)}
                onChange={(dataUrl) => {
                  setSignature(dataUrl);
                  if (dataUrl) touch(SIGNATURE);
                  clearServerError(SIGNATURE);
                }}
              />
            </QuestionCard>
          </div>
        </div>
      </div>

      {formError ? (
        <p role="alert" className="mt-6 rounded-control bg-red-50 p-4 text-body text-red-800">
          {formError}
        </p>
      ) : null}

      {/* Sticky on phones (above the home indicator), in the flow from md up. */}
      <div
        className={cn(
          "sticky bottom-0 z-30 -mx-gutter mt-6 border-t border-gold-500/30 bg-cream-50/95 px-gutter pt-3 backdrop-blur-sm",
          "pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
          "md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:pt-0 md:pb-0 md:backdrop-blur-none",
        )}
      >
        <div className="flex items-stretch gap-3 md:items-center md:justify-between">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => goToStep(step - 1)}
              className={cn(
                buttonVariants({ variant: "ghost", size: "md" }),
                "min-w-0 flex-1 border border-gold-500 bg-white text-green-900 hover:bg-cream-50 md:min-w-[140px] md:flex-none",
              )}
            >
              <ChevronRightIcon aria-hidden />
              {copy.previous}
            </button>
          ) : (
            <span aria-hidden className="hidden md:block" />
          )}
          {onSign ? (
            // Distinct keys: if React reused the "next" <button> as the submit button, the click
            // that opens the last step would also submit the form.
            <Button
              key="submit"
              type="submit"
              disabled={pending}
              className="min-w-0 flex-[2] md:min-w-[183px] md:flex-none"
            >
              {pending ? copy.sending : copy.submit}
            </Button>
          ) : (
            <Button
              key="next"
              type="button"
              onClick={onNext}
              className="min-w-0 flex-[2] md:min-w-[183px] md:flex-none"
            >
              {copy.next}
              <ChevronLeftIcon aria-hidden />
            </Button>
          )}
        </div>
      </div>

      <div className="mt-6 text-center md:text-start">
        <Link href={backHref} className={cn(buttonVariants({ variant: "link-gold" }), "text-body")}>
          {backLabel}
        </Link>
      </div>
    </form>
  );
}

function hasValue(value: FormValue | undefined): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value?.trim());
}

function stepLabel(step: WizardStep): string {
  return step.kind === "section" ? step.section.title : copy.declarationTitle;
}

function StepIndicator({
  steps,
  step,
  reached,
  onJump,
}: {
  steps: WizardStep[];
  step: number;
  reached: number;
  onJump: (index: number) => void;
}) {
  const total = steps.length;
  const percent = Math.round(((step + 1) / total) * 100);
  return (
    <nav
      aria-label={copy.stepsLabel}
      className="rounded-card border border-gold-500 bg-white p-4 shadow-card md:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-body font-bold text-green-900" aria-live="polite">
          {copy.stepOf(step + 1, total)}
        </p>
        <p className="text-caption text-green-900/75">{stepLabel(steps[step]!)}</p>
      </div>
      <div
        role="progressbar"
        aria-label={copy.stepsLabel}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={step + 1}
        aria-valuetext={copy.stepOf(step + 1, total)}
        className="mt-3 h-2 overflow-hidden rounded-full bg-cream-50 ring-1 ring-gold-500/30"
      >
        <div
          className="h-full rounded-full bg-green-900 transition-[width] duration-300 ease-out-soft motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-1 sm:gap-2">
        {steps.map((item, index) => {
          const isCurrent = index === step;
          const complete = index < reached && !isCurrent;
          const available = index <= reached;
          return (
            <li key={item.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onJump(index)}
                disabled={!available}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex min-h-11 w-full flex-col items-center gap-1 rounded-control px-1 py-1 text-center text-[0.8125rem] leading-tight transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500",
                  available ? "cursor-pointer hover:bg-cream-50" : "cursor-default opacity-60",
                  isCurrent ? "font-bold text-green-900" : "text-green-900/80",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full border-2 text-caption font-bold",
                    isCurrent && "border-green-900 bg-green-900 text-white",
                    complete && "border-green-900 bg-white text-green-900",
                    !isCurrent && !complete && "border-gold-500/50 bg-white text-gold-700",
                  )}
                >
                  {complete ? <CheckIcon className="size-4" strokeWidth={3} /> : index + 1}
                </span>
                <span className="hidden sm:block">{stepLabel(item)}</span>
                <span className="sr-only sm:hidden">{stepLabel(item)}</span>
                {complete ? <span className="sr-only"> {copy.completed}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepHeading({
  id,
  badge,
  description,
  srPrefix,
  children,
}: {
  id: string;
  badge: ReactNode;
  description?: string;
  srPrefix?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-green-900 text-title font-bold text-white"
      >
        {badge}
      </span>
      <div className="min-w-0">
        <h2
          id={id}
          tabIndex={-1}
          className="scroll-mt-28 text-h3 leading-tight font-bold text-green-900 outline-none"
        >
          {srPrefix ? <span className="sr-only">{srPrefix}</span> : null}
          {children}
        </h2>
        {description ? <p className="text-caption text-green-900/75">{description}</p> : null}
      </div>
    </div>
  );
}

function SectionStep({
  section,
  definition,
  values,
  visibleError,
  onValue,
  onTouch,
}: {
  section: FormSection;
  definition: SignFormDefinition;
  values: FormValues;
  visibleError: (name: string) => string | undefined;
  onValue: (name: string, value: FormValue) => void;
  onTouch: (name: string) => void;
}) {
  const groups = questionGroups(section);
  return (
    <section aria-labelledby={stepHeadingId(section.id)}>
      <StepHeading
        id={stepHeadingId(section.id)}
        badge={section.letter}
        description={section.description}
        srPrefix={`חלק ${section.letter}: `}
      >
        {section.title}
      </StepHeading>
      <div className="mt-5 flex flex-col gap-4 md:gap-5">
        {groups.map((group) => {
          const [main, ...conditional] = group as [FormField, ...FormField[]];
          const shown = conditional.filter((field) => isFieldVisible(definition, field, values));
          const invalid = [main, ...shown].some(
            (field) => field.kind !== "fixed" && Boolean(visibleError(field.name)),
          );
          if (main.kind === "fixed") {
            return (
              <QuestionCard key={main.name}>
                <p className="text-body">
                  <span className="font-bold text-green-900">{main.label}:</span> {main.value}
                </p>
              </QuestionCard>
            );
          }
          return (
            <QuestionCard key={main.name} invalid={invalid}>
              <FieldControl
                field={main}
                values={values}
                error={visibleError(main.name)}
                onValue={onValue}
                onTouch={onTouch}
              />
              {shown.length > 0 ? (
                <div className="mt-5 flex flex-col gap-5 rounded-control border-s-4 border-gold-500/60 bg-cream-50 p-4 md:p-5">
                  {shown.map((field) => (
                    <FieldControl
                      key={field.name}
                      field={field}
                      values={values}
                      error={field.kind === "fixed" ? undefined : visibleError(field.name)}
                      onValue={onValue}
                      onTouch={onTouch}
                    />
                  ))}
                </div>
              ) : null}
            </QuestionCard>
          );
        })}
      </div>
    </section>
  );
}

function QuestionCard({ invalid, children }: { invalid?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-card border bg-white p-4 shadow-card transition-colors sm:p-5 md:p-6",
        invalid ? "border-red-600 ring-1 ring-red-600" : "border-gold-500/60",
      )}
    >
      {children}
    </div>
  );
}

/** A full-width, tap-friendly option row; the whole row toggles the input inside it. */
function ChoiceRow({
  checked,
  invalid,
  children,
}: {
  checked: boolean;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3 text-body leading-snug transition-colors",
        checked
          ? "border-green-900 bg-green-900/5 font-bold text-green-900"
          : "border-gold-500/40 bg-white hover:border-gold-500 hover:bg-cream-50",
        invalid && !checked && "border-red-600/70",
      )}
    >
      {children}
    </label>
  );
}

function stripColon(label: string): string {
  return label.replace(/[:：]\s*$/, "");
}

function displayValue(field: InputField, value: FormValue | undefined): ReactNode {
  if (field.kind === "checkboxes") {
    const picked = Array.isArray(value) ? value : [];
    const labels = field.options
      .filter((option) => picked.includes(option.value))
      .map((option) => option.label);
    return labels.length ? labels.join(", ") : copy.empty;
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (field.kind === "yesNo")
    return text === "yes" ? copy.yes : text === "no" ? copy.no : copy.empty;
  if (!text) return copy.empty;
  return field.kind === "idNumber" ? <span dir="ltr">{text}</span> : text;
}

function Summary({
  definition,
  steps,
  values,
  onEdit,
}: {
  definition: SignFormDefinition;
  steps: WizardStep[];
  values: FormValues;
  onEdit: (index: number) => void;
}) {
  return (
    <div className="rounded-card border border-gold-500/60 bg-white p-4 shadow-card sm:p-5 md:p-6">
      <h3 className="text-title font-bold text-green-900">{copy.summaryTitle}</h3>
      <p className="mt-1 text-caption text-green-900/75">{copy.summaryIntro}</p>
      <div className="mt-4 flex flex-col gap-4">
        {steps.map((item, index) => {
          if (item.kind !== "section") return null;
          const section = item.section;
          return (
            <section
              key={section.id}
              aria-label={section.title}
              className="rounded-control border border-gold-500/30 p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-body font-bold text-green-900">
                  {section.letter}. {section.title}
                </h4>
                <button
                  type="button"
                  onClick={() => onEdit(index)}
                  aria-label={`${copy.edit}: ${section.title}`}
                  className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-control px-3 text-caption font-bold text-gold-700 hover:bg-cream-50 focus-visible:outline-2 focus-visible:outline-gold-500"
                >
                  <PencilIcon className="size-4" aria-hidden />
                  {copy.edit}
                </button>
              </div>
              <dl className="mt-2 divide-y divide-gold-500/20">
                {section.fields.map((field) => {
                  if (!isFieldVisible(definition, field, values)) return null;
                  const value =
                    field.kind === "fixed" ? field.value : displayValue(field, values[field.name]);
                  const missing =
                    field.kind !== "fixed" && field.required && !hasValue(values[field.name]);
                  return (
                    <div
                      key={field.name}
                      className="flex flex-col gap-0.5 py-2 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4"
                    >
                      <dt className="text-caption text-green-900/75">{stripColon(field.label)}</dt>
                      <dd
                        className={cn(
                          "text-body break-words text-green-900",
                          missing && "font-bold text-red-700",
                        )}
                      >
                        {value}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          );
        })}
      </div>
    </div>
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
  onValue: (name: string, value: FormValue) => void;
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
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
            {(["yes", "no"] as const).map((option, index) => (
              <ChoiceRow key={option} checked={value === option} invalid={Boolean(error)}>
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
                  className="mt-0.5 size-5 shrink-0 cursor-pointer accent-green-900"
                />
                <span>{option === "yes" ? copy.yes : copy.no}</span>
              </ChoiceRow>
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
            "mt-3 grid grid-cols-1 gap-2.5",
            !wide && "sm:grid-cols-2",
            wide && "md:grid-cols-2",
          )}
        >
          {field.options.map((option, index) => {
            const checked = selected.includes(option.value);
            return (
              <ChoiceRow key={option.value} checked={checked} invalid={Boolean(error)}>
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
              </ChoiceRow>
            );
          })}
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </fieldset>
    </>
  );
}
