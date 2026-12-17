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

export function signFormPath(definition: SignFormDefinition): string {
  return `/signup/${definition.customerType}/${definition.slug}`;
}

export function signFormCustomerTypes(slug: string): CustomerKind[] {
  return forms
    .filter((form) => form.definition.slug === slug)
    .map((form) => form.definition.customerType);
}
