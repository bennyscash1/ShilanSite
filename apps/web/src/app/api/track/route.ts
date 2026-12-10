import { createHash } from "node:crypto";
import { isFirebaseAdminConfigured } from "@shilan/firebase/admin";
import { after } from "next/server";
import { z } from "zod";
import { isClientEvent } from "@/lib/analytics/events";
import {
  cleanLabel,
  countryFromHeaders,
  deviceFromUserAgent,
  isBotUserAgent,
  normalizePath,
  recordEvent,
  referrerHost,
} from "@/lib/analytics/store";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2048;

const bodySchema = z.object({
  type: z.string().max(40),
  path: z.string().max(400),
  label: z.string().max(200).nullish(),
  referrer: z.string().max(500).nullish(),
  vid: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).nullish(),
  newToday: z.boolean().optional(),
  newVisitor: z.boolean().optional(),
});

// Always 204: the tracker never reads the response, and errors must not surface to visitors.
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

function clientKey(request: Request): string {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  // The IP is used only (hashed) as an in-memory rate-limit key and is never stored.
  return createHash("sha256").update(ip).digest("base64url").slice(0, 16);
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured()) return done();

  const ua = request.headers.get("user-agent");
  if (isBotUserAgent(ua) || !sameOrigin(request)) return done();
  if (!rateLimit(`track:${clientKey(request)}`, 60, 60 * 1000)) return done();

  let parsed;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return done();
    parsed = bodySchema.safeParse(JSON.parse(text));
  } catch {
    return done();
  }
  if (!parsed.success) return done();
  const data = parsed.data;
  const type = data.type;
  if (!isClientEvent(type)) return done();

  const path = normalizePath(data.path);
  if (!path || path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/")) return done();

  const ownHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const input = {
    type,
    path,
    label: cleanLabel(data.label),
    referrer: type === "page_view" ? referrerHost(data.referrer, ownHost) : null,
    device: deviceFromUserAgent(ua),
    country: countryFromHeaders(request.headers),
    visitor: data.vid ? data.vid.slice(0, 12) : null,
    newToday: data.newToday === true,
    newVisitor: data.newVisitor === true,
  };

  after(() =>
    recordEvent(input).catch((error: unknown) => console.error("[analytics] track failed", error)),
  );
  return done();
}
