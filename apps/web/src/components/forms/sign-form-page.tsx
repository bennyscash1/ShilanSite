import { SectionHeading } from "@shilan/ui/components/section-heading";
import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCustomerType } from "@/content/onboarding";
import { requireUser } from "@/lib/auth/session";
import { israelDate } from "@/lib/forms/dates";
import {
  getSignFormFor,
  signFormCustomerTypes,
  signFormPath,
  type SignFormVariant,
} from "@/lib/forms/registry";
import { SignForm } from "./sign-form";
import { SignFormBasic } from "./sign-form-basic";
import { SignFormDoc } from "./sign-form-doc";

/**
 * Shared page for a fill-and-sign document. `slug` is the form's own slug (for example "kyc");
 * the variant picks the layout and the route (/kyc for the wizard, /kyc-basic for one page,
 * /kyc-doc for the replica of the paper document).
 */

export function signFormStaticParams(slug: string) {
  return signFormCustomerTypes(slug).map((type) => ({ type }));
}

export function signFormMetadata(type: string, slug: string): Metadata {
  const form = getSignFormFor(type, slug);
  if (!form) return {};
  return {
    title: form.definition.title,
    description: form.definition.intro,
    robots: { index: false },
  };
}

// Fill-and-sign is for registered users only (the signed PDF is saved to their account).
export async function SignFormPage({
  type,
  slug,
  variant,
}: {
  type: string;
  slug: string;
  variant: SignFormVariant;
}) {
  const form = getSignFormFor(type, slug);
  const customer = getCustomerType(type);
  if (!form || !customer) notFound();
  const user = await requireUser(signFormPath(form.definition, variant));
  const backHref = `/signup/${customer.slug}`;
  const formProps = {
    formId: form.definition.id,
    initialValues: { fullName: user.displayName.trim() },
    today: israelDate(new Date()),
    backHref,
    backLabel: `חזרה ל${customer.title}`,
  };

  return (
    // data-form-page: on phones the floating call/WhatsApp buttons are hidden here (globals.css),
    // so they do not cover the form cards.
    <main id="main" data-form-page="">
      <section className="section-screen bg-brand-radial text-white">
        <div className="container-content">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1 text-body text-gold-300 hover:underline"
          >
            <ChevronRightIcon className="size-5" aria-hidden />
            חזרה ל{customer.title}
          </Link>
          <SectionHeading as="h1" tone="light" className="mt-4">
            {form.definition.title}
          </SectionHeading>
          <p className="mt-5 max-w-4xl text-body leading-relaxed text-white/95">
            {form.definition.intro}
          </p>
        </div>
      </section>

      <section className="section-screen bg-cream-50">
        <div className="container-content">
          {variant === "doc" ? (
            // The paper sheet sets its own A4-like width.
            <SignFormDoc {...formProps} />
          ) : (
            <div className="mx-auto w-full max-w-3xl">
              {variant === "basic" ? (
                <SignFormBasic {...formProps} />
              ) : (
                <SignForm {...formProps} draftScope={user.uid} />
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
