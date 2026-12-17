import type { SignFormDefinition } from "../types";

/**
 * "הכר את הלקוח" for a private Israeli customer (יחיד).
 * Wording follows the office's Word form (private-kyc-original.doc). The PDF layout for the same
 * fields is in ./pdf.ts; keep field names in sync and bump `version` when either changes.
 */

export const KYC_PRIVATE_FORM_ID = "kyc-private";

export const kycReasonOptions = [
  { value: "area_resident", label: "גר באזור" },
  { value: "recommendation", label: "המלצה" },
  { value: "credit_need", label: "צורך באשראי" },
  { value: "area_worker", label: "עובד באזור" },
  { value: "referral", label: 'הפניה ע"י לקוח אחר' },
  { value: "other", label: "אחר" },
];

export const kycServiceOptions = [
  { value: "fx_conversion", label: "המרת מטבעות" },
  { value: "transfer_abroad", label: 'העברת כספים מישראל לחו"ל' },
  { value: "fx_exchange", label: "החלפת מטבעות" },
  { value: "discounting", label: "שירותי ניכיון" },
  { value: "assets_for_currency", label: "מסירת נכסים פיננסים כנגד מטבע" },
  {
    value: "assets_for_assignment",
    label: "מסירת נכסים פיננסים לאדם כנגד המחאת זכותו של אותו אדם לקבל נכסים פיננסים מאחר",
  },
  { value: "travelers_checks", label: "מכירה או פדיון של המחאות נוסעים" },
  { value: "transfer_to_israel", label: "העברת כספים מחוץ לארץ לישראל" },
  { value: "check_discounting", label: "ניכיון שיקים, שטרי חליפין ושטרי חוב" },
  { value: "credit", label: "מתן אשראי" },
];

const ifYes = (field: string) => ({ field, equals: "yes" });

export const kycPrivateForm: SignFormDefinition = {
  id: KYC_PRIVATE_FORM_ID,
  version: "1",
  customerType: "private",
  slug: "kyc",
  title: "טופס הכרת לקוח",
  intro:
    "ממלאים את הפרטים, מאשרים את ההצהרה וחותמים בסוף הטופס. אחרי השליחה נשמר אצלנו עותק PDF חתום, ותוכלו לראות אותו באזור האישי.",
  sections: [
    {
      id: "personal",
      letter: "א",
      title: "פרטים אישיים",
      description: "פרטי הלקוח",
      fields: [
        {
          kind: "text",
          name: "fullName",
          label: "שם",
          required: true,
          maxLength: 60,
          autoComplete: "name",
        },
        {
          kind: "idNumber",
          name: "idNumber",
          label: "ת.זהות",
          hint: "9 ספרות, כולל ספרת הביקורת",
          required: true,
        },
        { kind: "text", name: "occupation", label: "תחום עיסוק", required: true, maxLength: 60 },
        { kind: "fixed", name: "status", label: "מעמד", value: "יחיד" },
        {
          kind: "checkboxes",
          name: "reasons",
          label: "בחרתי בעסק זה כי:",
          hint: "אפשר לסמן יותר מתשובה אחת",
          required: true,
          options: kycReasonOptions,
        },
        {
          kind: "text",
          name: "reasonOther",
          label: "אחר, פרט:",
          required: true,
          maxLength: 60,
          showIf: { field: "reasons", equals: "other" },
        },
      ],
    },
    {
      id: "identification",
      letter: "ב",
      title: "פרטי זיהוי נוספים",
      fields: [
        {
          kind: "yesNo",
          name: "publicOfficeIsrael",
          label: "האם אתה או מי שאתה מבצע עבורו את הפעילות מחזיק בתפקיד ציבורי בישראל?",
          required: true,
        },
        {
          kind: "text",
          name: "publicOfficeIsraelRole",
          label: "אם כן מה תפקידו:",
          required: true,
          maxLength: 100,
          showIf: ifYes("publicOfficeIsrael"),
        },
        {
          kind: "yesNo",
          name: "companion",
          label: "האם הלקוח הגיע עם מלווה?",
          required: true,
        },
        {
          kind: "text",
          name: "companionName",
          lead: "אם כן – למלא שם, זהות ותפקיד:",
          label: "שם המלווה",
          required: true,
          maxLength: 60,
          showIf: ifYes("companion"),
        },
        {
          kind: "idNumber",
          name: "companionId",
          label: "ת.זהות של המלווה",
          required: true,
          showIf: ifYes("companion"),
        },
        {
          kind: "text",
          name: "companionRole",
          label: "תפקיד המלווה",
          required: true,
          maxLength: 60,
          showIf: ifYes("companion"),
        },
        {
          kind: "yesNo",
          name: "publicOfficeAbroad",
          label: 'האם אתה או מי שאתה מבצע עבורו את הפעילות מחזיק בתפקיד ציבורי בחו"ל?',
          required: true,
        },
        {
          kind: "yesNo",
          name: "messenger",
          label: "האם קיים שליח?",
          required: true,
        },
        {
          kind: "textarea",
          name: "messengerDetails",
          label: "מיהו? מהם פרטיו?",
          required: true,
          maxLength: 120,
          showIf: ifYes("messenger"),
        },
        {
          kind: "text",
          name: "workMethod",
          label: "שיטת העבודה המבוקשת היא:",
          required: true,
          maxLength: 100,
        },
        {
          kind: "yesNo",
          name: "bankRefused",
          label: "האם תאגיד בנקאי סירב לתת לך שירות מסיבות הקשורות להלבנת הון או מימון טרור?",
          required: true,
        },
      ],
    },
    {
      id: "activity",
      letter: "ג",
      title: "פעילות צפויה",
      fields: [
        {
          kind: "checkboxes",
          name: "services",
          label: "נא לסמן:",
          hint: "אפשר לסמן יותר משירות אחד",
          required: true,
          options: kycServiceOptions,
        },
      ],
    },
    {
      id: "volume",
      letter: "ד",
      title: "היקף פעילות",
      fields: [
        {
          kind: "text",
          name: "annualVolume",
          label: "היקף הפעילות העסקית הצפויה בשנה בשקלים חדשים:",
          required: true,
          maxLength: 40,
        },
        {
          kind: "text",
          name: "fundsSource",
          label: "מה מקור הכספים שלגביהם ניתנים השירותים?",
          required: true,
          maxLength: 80,
        },
        {
          kind: "text",
          name: "creditPurpose",
          label: "לאיזו מטרה משמש האשראי?",
          hint: "אם אינכם מבקשים אשראי, אפשר להשאיר ריק",
          maxLength: 100,
        },
        {
          kind: "text",
          name: "creditRepaymentSource",
          label: "מהו מקור החזר האשראי:",
          hint: "אם אינכם מבקשים אשראי, אפשר להשאיר ריק",
          maxLength: 100,
        },
        {
          kind: "yesNo",
          name: "extraGuarantor",
          label: "האם קיים גורם נוסף שמתחייב להחזיר את האשראי?",
          required: true,
        },
        {
          kind: "text",
          name: "guarantorName",
          label: "שם מחזיר האשראי הנוסף:",
          required: true,
          maxLength: 60,
          showIf: ifYes("extraGuarantor"),
        },
        {
          kind: "idNumber",
          name: "guarantorId",
          label: "ת.ז:",
          required: true,
          showIf: ifYes("extraGuarantor"),
        },
        {
          kind: "text",
          name: "guarantorRelation",
          label: "מה זיקתו של מקבל האשראי אל מי שהתחייב או מי שמבקש להחזירו?",
          required: true,
          maxLength: 100,
          showIf: ifYes("extraGuarantor"),
        },
      ],
    },
  ],
  declaration: {
    text: "ידוע לי כי מסירת מידע כוזב, לרבות אי – מסירת עדכון של פרט החייב בדיווח, במטרה של יהיה דיווח או כדי לגרום לדיווח בלתי נכון לפי סעיף 7 לחוק, מהווה עבירה פלילית.",
    confirmLabel: "קראתי ואני מאשר/ת את ההצהרה",
  },
};
