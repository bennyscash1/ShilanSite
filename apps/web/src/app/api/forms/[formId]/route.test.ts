import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_ID, FAKE_ID_2, validKycPayload } from "@/lib/forms/test-fixtures";

const getCurrentUser = vi.hoisted(() => vi.fn());
const sendMail = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
const removeObject = vi.hoisted(() => vi.fn());
const batchCreate = vi.hoisted(() => vi.fn());
const batchSet = vi.hoisted(() => vi.fn());
const commit = vi.hoisted(() => vi.fn());
const profile = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));

vi.mock("@/lib/auth/session", () => ({ getCurrentUser }));
vi.mock("@/lib/mail/send", () => ({ sendMail }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));
vi.mock("@shilan/firebase/admin", () => ({
  isFirebaseAdminConfigured: () => true,
  adminBucket: async () => ({
    exists: async () => [true],
    file: (path: string) => ({ path, save, delete: removeObject }),
  }),
  adminDb: async () => ({
    collection: (name: string) => ({
      doc: (uid: string) => ({
        id: uid,
        path: `${name}/${uid}`,
        get: async () => ({ exists: true, data: () => profile.current }),
        collection: (sub: string) => ({
          doc: (id: string) => ({ id, path: `${name}/${uid}/${sub}/${id}` }),
        }),
      }),
    }),
    batch: () => ({ create: batchCreate, set: batchSet, commit }),
  }),
}));

import { POST } from "./route";

const user = {
  uid: "user_test_123",
  email: "customer@example.com",
  displayName: "לקוח בדיקה",
  username: "tester",
};

function call(body: unknown, formId = "kyc-private") {
  const request = new Request(`https://shilan.co.il/api/forms/${formId}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ formId }) });
}

describe("POST /api/forms/[formId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUser.mockResolvedValue(user);
    save.mockResolvedValue(undefined);
    commit.mockResolvedValue(undefined);
    sendMail.mockResolvedValue(undefined);
    profile.current = { displayName: user.displayName, email: user.email };
    requestHeaders.current = new Headers({
      host: "shilan.co.il",
      "x-forwarded-proto": "https",
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
      "user-agent": "vitest-browser",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("returns 401 when signed out, before touching storage", async () => {
    getCurrentUser.mockResolvedValue(null);
    const response = await call(validKycPayload());
    expect(response.status).toBe(401);
    expect(save).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown form", async () => {
    const response = await call(validKycPayload(), "no-such-form");
    expect(response.status).toBe(404);
  });

  it("returns 400 with Hebrew field errors for an invalid payload", async () => {
    const response = await call(validKycPayload({ idNumber: "123456789", services: [] }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { fieldErrors: Record<string, string> };
    expect(Object.keys(body.fieldErrors).sort()).toEqual(["idNumber", "services"]);
    expect((await call("{not json")).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it("stores the signed PDF and its audit record, then emails the office without form answers", async () => {
    const response = await call(
      validKycPayload({
        companion: "yes",
        companionName: "מלווה בדיקה",
        companionId: FAKE_ID_2,
        companionRole: "בן משפחה",
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { id: string; name: string };
    expect(body.name).toMatch(/^טופס הכרת לקוח - בדיקה בדיקה - \d{2}\.\d{2}\.\d{4}\.pdf$/);

    expect(save).toHaveBeenCalledOnce();
    const [bytes, options] = save.mock.calls[0] as [Buffer, { contentType: string }];
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(options.contentType).toBe("application/pdf");

    expect(batchCreate).toHaveBeenCalledOnce();
    const [docRef, record] = batchCreate.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(docRef.path).toBe(`users/${user.uid}/documents/${body.id}`);
    expect(String(record.path).startsWith(`customers/${user.uid}/${body.id}-`)).toBe(true);
    expect(record).toMatchObject({
      status: "signed",
      docType: "kyc-private",
      customerType: "private",
      contentType: "application/pdf",
      size: bytes.byteLength,
      signerUid: user.uid,
      signerEmail: user.email,
      ip: "203.0.113.7",
      userAgent: "vitest-browser",
      formVersion: "1",
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
    expect(record.signedAt).toBe(record.uploadedAt);
    // No raw answers in Firestore.
    expect(JSON.stringify(record)).not.toContain(FAKE_ID);
    expect(JSON.stringify(record)).not.toContain(FAKE_ID_2);
    // Profile had no customer type yet.
    expect(batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: `users/${user.uid}` }),
      { customerType: "private" },
      { merge: true },
    );

    expect(sendMail).toHaveBeenCalledOnce();
    const mail = sendMail.mock.calls[0]?.[0] as { subject: string; html: string; text: string };
    expect(mail.subject).toContain("טופס הכרת לקוח נחתם באתר");
    expect(mail.html).toContain(`https://shilan.co.il/admin/customers/${user.uid}`);
    expect(mail.html).toContain(user.email);
    for (const secret of [FAKE_ID, FAKE_ID_2, "הנדסת תוכנה", "משכורת", "מלווה בדיקה"]) {
      expect(mail.html).not.toContain(secret);
      expect(mail.text).not.toContain(secret);
      expect(mail.subject).not.toContain(secret);
    }
  });

  it("keeps an existing customer type", async () => {
    profile.current = { customerType: "osek" };
    expect((await call(validKycPayload())).status).toBe(200);
    expect(batchSet).not.toHaveBeenCalled();
  });

  it("still succeeds when the office email fails", async () => {
    sendMail.mockRejectedValue(new Error("smtp down"));
    const response = await call(validKycPayload());
    expect(response.status).toBe(200);
    expect(batchCreate).toHaveBeenCalledOnce();
  });

  it("removes the stored PDF when the Firestore record cannot be written", async () => {
    commit.mockRejectedValue(new Error("firestore down"));
    const response = await call(validKycPayload());
    expect(response.status).toBe(500);
    expect(removeObject).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
