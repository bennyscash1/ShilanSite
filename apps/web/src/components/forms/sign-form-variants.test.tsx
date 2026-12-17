import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { KYC_PRIVATE_FORM_ID, kycPrivateForm } from "@/lib/forms/kyc-private/definition";
import { SignForm } from "./sign-form";
import { SignFormBasic } from "./sign-form-basic";
import { SignFormDoc } from "./sign-form-doc";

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

  it("doc: a replica of the paper document with every field in place", () => {
    const html = renderToStaticMarkup(<SignFormDoc {...props} />);
    const text = (value: string) => value.replace(/"/g, "&quot;");
    // Header, title and creation date as printed.
    for (const printed of [
      'שילן שרותי המרה בע"מ',
      "יצחק רבין 2, בית שמש",
      "מוסד כספי",
      "שם אחראי על חובות הרישום והדיווח:",
      "514837947",
      "לוי נסים",
      "הכר את הלקוח",
      "תאריך יצירה:",
    ]) {
      expect(html, printed).toContain(text(printed));
    }
    expect(html).toContain(props.today);
    // Sections א-ד.
    for (const heading of [
      "א - פרטים אישיים",
      "ב - פרטי זיהוי נוספים",
      "ג - פעילות צפויה – נא לסמן:",
      "ד - היקף פעילות",
    ]) {
      expect(html, heading).toContain(heading);
    }
    expect(html).toContain("מעמד:");
    // Every field is on the sheet; answers that depend on "כן" / "אחר" start disabled.
    for (const section of kycPrivateForm.sections) {
      for (const field of section.fields) {
        if (field.kind === "fixed") continue;
        expect(html, field.name).toContain(`id="f-${field.name}"`);
      }
    }
    expect(html).toMatch(/<input[^>]*id="f-guarantorName"[^>]*disabled=""/);
    expect(html).toMatch(/<input[^>]*id="f-reasonOther"[^>]*disabled=""/);
    expect(html).not.toMatch(/<input[^>]*id="f-workMethod"[^>]*disabled=""/);
    expect(html).toContain('value="ישראל ישראלי"');
    // Printed options are circled by clicking them.
    expect(html).toMatch(/id="f-services"[^>]*role="checkbox"[^>]*aria-checked="false"/);
    expect(html).toMatch(/id="f-bankRefused"[^>]*role="radio"/);
    // Declaration, signature, office block and submit.
    expect(html).toContain(kycPrivateForm.declaration.text);
    expect(html).toContain('id="f-declarationAccepted"');
    expect(html).toContain("חתימת הלקוח:");
    expect(html).toContain('id="f-signature"');
    expect(html).toContain(text('למילוי ע"י העובד:'));
    expect(html).toContain("לשימוש המשרד בלבד");
    expect(html).toContain("שם העובד שמילא את הטופס:");
    expect(html).toContain("חתימת העובד:");
    expect(html).toContain("חתימה ושליחה");
  });
});
