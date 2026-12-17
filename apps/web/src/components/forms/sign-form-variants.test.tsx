import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { KYC_PRIVATE_FORM_ID, kycPrivateForm } from "@/lib/forms/kyc-private/definition";
import { SignForm } from "./sign-form";
import { SignFormBasic } from "./sign-form-basic";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));

const props = {
  formId: KYC_PRIVATE_FORM_ID,
  initialValues: { fullName: "ישראל ישראלי" },
  today: "01/01/2027",
  backHref: "/signup/private",
  backLabel: "חזרה להקמת לקוח פרטי",
};

const sectionTitles = kycPrivateForm.sections.map((section) => section.title);

describe("private KYC form layouts", () => {
  it("basic: every section, the declaration and the signature on one page", () => {
    const html = renderToStaticMarkup(<SignFormBasic {...props} />);
    for (const title of sectionTitles) expect(html).toContain(title);
    expect(html).toContain("הצהרה וחתימה");
    expect(html).toContain("חתימה ושליחה");
    for (const section of kycPrivateForm.sections) {
      for (const field of section.fields) {
        if (field.kind === "fixed" || field.showIf) continue;
        expect(html, field.name).toContain(`id="f-${field.name}"`);
      }
    }
  });

  it("wizard: only the first section's fields on the first page", () => {
    const html = renderToStaticMarkup(<SignForm {...props} draftScope="test-user" />);
    const [first, second] = kycPrivateForm.sections;
    const firstField = first!.fields.find((field) => field.kind !== "fixed")!;
    const secondField = second!.fields.find((field) => field.kind !== "fixed" && !field.showIf)!;
    expect(html).toContain(`id="f-${firstField.name}"`);
    expect(html).not.toContain(`id="f-${secondField.name}"`);
    expect(html).not.toContain("חתימה ושליחה");
  });
});
