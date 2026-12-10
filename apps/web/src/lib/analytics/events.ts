// Shared by the client tracker, the /api/track route and the admin analytics page.

/** Events the browser may send to /api/track. */
export const CLIENT_EVENTS = [
  "page_view",
  "service_view",
  "click_call",
  "click_whatsapp",
  "click_email",
  "click_lead_form",
  "click_signup_cta",
  "click_login",
  "click_contact_cta",
  "click_social",
  "click_map",
  "contact_form_submit",
  "register_submit",
] as const;

/** Events recorded only on the server, after the action really succeeded. */
export const SERVER_EVENTS = ["contact_form_success", "signup_complete", "document_upload"] as const;

export type ClientEventType = (typeof CLIENT_EVENTS)[number];
export type ServerEventType = (typeof SERVER_EVENTS)[number];
export type AnalyticsEventType = ClientEventType | ServerEventType;

export const ALL_EVENTS: readonly AnalyticsEventType[] = [...CLIENT_EVENTS, ...SERVER_EVENTS];

export function isClientEvent(value: unknown): value is ClientEventType {
  return typeof value === "string" && (CLIENT_EVENTS as readonly string[]).includes(value);
}

/** Hebrew labels for the admin page. */
export const EVENT_LABELS: Record<AnalyticsEventType, string> = {
  page_view: "צפייה בעמוד",
  service_view: "צפייה בעמוד שירות",
  click_call: "לחיצה על חיוג",
  click_whatsapp: "לחיצה על וואטסאפ",
  click_email: "לחיצה על אימייל",
  click_lead_form: "פתיחת טופס מקוון",
  click_signup_cta: "לחיצה על הצטרפות",
  click_login: "לחיצה על התחברות",
  click_contact_cta: "לחיצה על יצירת קשר",
  click_social: "לחיצה על רשת חברתית",
  click_map: "לחיצה על מפה",
  contact_form_submit: "שליחת טופס יצירת קשר",
  register_submit: "שליחת טופס הרשמה",
  contact_form_success: "פנייה שנשלחה בהצלחה",
  signup_complete: "הרשמה שהושלמה",
  document_upload: "העלאת מסמך",
};

export type DeviceType = "mobile" | "tablet" | "desktop";

export const DEVICE_LABELS: Record<DeviceType, string> = {
  mobile: "נייד",
  tablet: "טאבלט",
  desktop: "מחשב",
};
