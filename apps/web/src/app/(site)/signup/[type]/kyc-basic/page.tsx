import type { Metadata } from "next";
import {
  SignFormPage,
  signFormMetadata,
  signFormStaticParams,
} from "@/components/forms/sign-form-page";

// Every section on one page (the "מסמך בסיסי" row on /signup/private).
type PageProps = {
  params: Promise<{ type: string }>;
};

const SLUG = "kyc";

export function generateStaticParams() {
  return signFormStaticParams(SLUG);
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type } = await params;
  return signFormMetadata(type, SLUG);
}

export default async function Page({ params }: PageProps) {
  const { type } = await params;
  return <SignFormPage type={type} slug={SLUG} variant="basic" />;
}
