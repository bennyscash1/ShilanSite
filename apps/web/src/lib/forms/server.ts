// Server-only: everything needed to turn a validated submission into a signed PDF.
import { renderKycPrivatePdf } from "./kyc-private/pdf";
import { israelDate } from "./dates";
import { getSignForm, type RegisteredForm } from "./registry";
import type { SignFormSubmission } from "./types";

export type PdfRenderer = (input: SignFormSubmission & { signedAt: Date }) => Promise<Uint8Array>;

const renderers: Record<string, PdfRenderer> = {
  "kyc-private": renderKycPrivatePdf,
};

export type ServerSignForm = RegisteredForm & { render: PdfRenderer };

export function getServerSignForm(id: string): ServerSignForm | undefined {
  const form = getSignForm(id);
  const render = renderers[id];
  return form && render ? { ...form, render } : undefined;
}

/** "טופס הכרת לקוח - ישראל ישראלי - 17.12.2026.pdf": readable, no path or control characters. */
export function signedFileName(title: string, signerName: string, signedAt: Date): string {
  const clean = (value: string) =>
    value
      .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const name = clean(signerName).slice(0, 50);
  const date = israelDate(signedAt).replaceAll("/", ".");
  return [clean(title), name, date].filter(Boolean).join(" - ") + ".pdf";
}
