import type { CustomerKind } from "@shilan/firebase/collections";
import type { SignFormSchema } from "./engine";
import { kycPrivateForm, kycPrivateSchema } from "./kyc-private/schema";
import type { SignFormDefinition } from "./types";

/** Fill-and-sign documents available on the site. Client-safe (no PDF or Firebase code). */
export type RegisteredForm = { definition: SignFormDefinition; schema: SignFormSchema };

const forms: RegisteredForm[] = [{ definition: kycPrivateForm, schema: kycPrivateSchema }];

export function getSignForm(id: string): RegisteredForm | undefined {
  return forms.find((form) => form.definition.id === id);
}

export function getSignFormFor(customerType: string, slug: string): RegisteredForm | undefined {
  return forms.find(
    (form) => form.definition.customerType === customerType && form.definition.slug === slug,
  );
}

/**
 * Each form is offered in three layouts on the same data, schema and API:
 * - "wizard": one page per section (/signup/{type}/{slug}),
 * - "basic": every section on a single page (/signup/{type}/{slug}-basic),
 * - "doc": filled in place on a replica of the original paper document (/signup/{type}/{slug}-doc).
 */
export type SignFormVariant = "wizard" | "basic" | "doc";

export const signFormVariants: readonly SignFormVariant[] = ["wizard", "basic", "doc"];

const variantSuffix: Record<SignFormVariant, string> = {
  wizard: "",
  basic: "-basic",
  doc: "-doc",
};

/** Route segment for a form layout, for example "kyc" or "kyc-basic". */
export function signFormRouteSlug(
  definition: SignFormDefinition,
  variant: SignFormVariant,
): string {
  return `${definition.slug}${variantSuffix[variant]}`;
}

export function signFormPath(
  definition: SignFormDefinition,
  variant: SignFormVariant = "wizard",
): string {
  return `/signup/${definition.customerType}/${signFormRouteSlug(definition, variant)}`;
}

/** Resolves a /signup/{type}/{routeSlug} page to its form and layout. */
export function getSignFormRoute(
  customerType: string,
  routeSlug: string,
): { form: RegisteredForm; variant: SignFormVariant } | undefined {
  for (const form of forms) {
    if (form.definition.customerType !== customerType) continue;
    const variant = signFormVariants.find(
      (candidate) => signFormRouteSlug(form.definition, candidate) === routeSlug,
    );
    if (variant) return { form, variant };
  }
  return undefined;
}

export function signFormCustomerTypes(slug: string): CustomerKind[] {
  return forms
    .filter((form) => form.definition.slug === slug)
    .map((form) => form.definition.customerType);
}
