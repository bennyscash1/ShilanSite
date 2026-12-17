import { headers } from "next/headers";
import { siteUrl } from "@/config/site";
import { getCurrentUser } from "@/lib/auth/session";
import { customerKindLabel } from "@/lib/documents/files";
import {
  clientIp,
  fromDocumentError,
  jsonError,
  jsonOk,
  requestOrigin,
} from "@/lib/documents/http";
import { storeSignedDocument } from "@/lib/documents/store";
import { errorsByField } from "@/lib/forms/engine";
import { getServerSignForm, signedFileName } from "@/lib/forms/server";
import { notifyFormSigned } from "@/lib/mail/notify";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Signature (max 500KB as base64) plus answers; anything bigger is not a real submission. */
const MAX_BODY_BYTES = 900 * 1024;

const copy = {
  notFound: "הטופס לא נמצא.",
  login: "יש להתחבר כדי לחתום על הטופס.",
  invalid: "יש שדות שצריך לתקן. בדקו את הטופס ונסו שוב.",
  tooBig: "הטופס גדול מדי. נקו את החתימה וחתמו שוב.",
  rateLimited: "יותר מדי ניסיונות בזמן קצר. נסו שוב בעוד כמה דקות.",
  failed: "לא הצלחנו לשמור את הטופס. נסו שוב בעוד רגע.",
};

type Context = { params: Promise<{ formId: string }> };

export async function POST(request: Request, { params }: Context) {
  const { formId } = await params;
  const form = getServerSignForm(formId);
  if (!form) return jsonError(copy.notFound, 404);

  const user = await getCurrentUser();
  if (!user) return jsonError(copy.login, 401);

  const h = await headers();
  const ip = clientIp(h);
  if (!rateLimit(`sign-form:${user.uid}`, 8, 10 * 60 * 1000)) {
    return jsonError(copy.rateLimited, 429);
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return jsonError(copy.tooBig, 413);
  let json: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return jsonError(copy.tooBig, 413);
    json = JSON.parse(raw);
  } catch {
    return jsonError(copy.invalid, 400);
  }

  const parsed = form.schema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { message: copy.invalid, fieldErrors: errorsByField(parsed.error) },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { definition } = form;
  const signedAt = new Date();
  let documentId: string;
  let fileName: string;
  try {
    const bytes = await form.render({ ...parsed.data, signedAt });
    const signerName = String(parsed.data.values.fullName ?? "") || user.displayName;
    fileName = signedFileName(definition.title, signerName, signedAt);
    const stored = await storeSignedDocument({
      uid: user.uid,
      email: user.email,
      name: fileName,
      bytes,
      docType: definition.id,
      customerType: definition.customerType,
      formVersion: definition.version,
      signedAt,
      ip,
      userAgent: h.get("user-agent") ?? "",
    });
    documentId = stored.id;
  } catch (error) {
    // Never log the submission itself: it holds ID numbers.
    console.error("[forms] signing failed", { formId, uid: user.uid });
    return fromDocumentError(error);
  }

  try {
    await notifyFormSigned({
      formTitle: definition.title,
      name: user.displayName,
      email: user.email,
      customerType: customerKindLabel[definition.customerType],
      adminUrl: `${requestOrigin(h, siteUrl)}/admin/customers/${user.uid}`,
      at: signedAt,
    });
  } catch (error) {
    console.error("[mail] signed form notice failed", {
      formId,
      uid: user.uid,
      message: error instanceof Error ? error.message : "unknown",
    });
  }

  return jsonOk({ id: documentId, name: fileName });
}
