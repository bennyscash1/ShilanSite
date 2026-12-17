import { SectionHeading } from "@shilan/ui/components/section-heading";
import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SignForm } from "@/components/forms/sign-form";
import { getCustomerType } from "@/content/onboarding";
import { requireUser } from "@/lib/auth/session";
import { israelDate } from "@/lib/forms/dates";
import { getSignFormFor, signFormCustomerTypes, signFormPath } from "@/lib/forms/registry";

type PageProps = {
  params: Promise<{ type: string }>;
};

const SLUG = "kyc";

export function generateStaticParams() {
  return signFormCustomerTypes(SLUG).map((type) => ({ type }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type } = await params;
  const form = getSignFormFor(type, SLUG);
  if (!form) return {};
  return {
    title: form.definition.title,
    description: form.definition.intro,
    robots: { index: false },
  };
}

// Fill-and-sign is for registered users only (the signed PDF is saved to their account).
export default async function SignFormPage({ params }: PageProps) {
  const { type } = await params;
  const form = getSignFormFor(type, SLUG);
  const customer = getCustomerType(type);
  if (!form || !customer) notFound();
  const user = await requireUser(signFormPath(form.definition));
  const backHref = `/signup/${customer.slug}`;

  return (
    <main id="main">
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
          <div className="mx-auto w-full max-w-3xl">
            <SignForm
              formId={form.definition.id}
              initialValues={{ fullName: user.displayName.trim() }}
              today={israelDate(new Date())}
              backHref={backHref}
              backLabel={`חזרה ל${customer.title}`}
              draftScope={user.uid}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
