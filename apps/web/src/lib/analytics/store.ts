// Server-only: first-party analytics storage in Firestore.
//
// Writes per event: one merge into analyticsDaily/{day} (FieldValue.increment counters) plus one
// raw document in analyticsEvents (kept for the recent-activity feed, expired by a TTL policy on
// `expiresAt`). The admin page reads at most one daily doc per day in range plus one small query.
import { adminDb, isFirebaseAdminConfigured } from "@shilan/firebase/admin";
import { COLLECTIONS } from "@shilan/firebase/collections";
import { headers } from "next/headers";
import { after } from "next/server";
import { ALL_EVENTS, type AnalyticsEventType, type DeviceType, type ServerEventType } from "./events";

const TIME_ZONE = "Asia/Jerusalem";
/** Raw events are only needed for the recent feed; daily counters are kept indefinitely. */
const RAW_EVENT_TTL_DAYS = 90;

export type TrackInput = {
  type: AnalyticsEventType;
  path: string;
  label?: string | null;
  referrer?: string | null;
  device: DeviceType;
  country?: string | null;
  /** Shortened anonymous visitor id (random, generated in the browser). */
  visitor?: string | null;
  /** First event of this visitor today (Israel time) - counts towards daily unique visitors. */
  newToday?: boolean;
  /** Visitor id was just created - counts towards new visitors. */
  newVisitor?: boolean;
};

/* ---------------- Request helpers ---------------- */

const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|mediapartners|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|embedly|whatsapp\/|telegram|curl|wget|python|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy|phantomjs|selenium|puppeteer|playwright/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua || ua.length < 20) return true;
  return BOT_UA.test(ua);
}

export function deviceFromUserAgent(ua: string | null | undefined): DeviceType {
  if (!ua) return "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export function countryFromHeaders(h: Headers): string | null {
  const value = h.get("x-vercel-ip-country")?.trim().toUpperCase();
  return value && /^[A-Z]{2}$/.test(value) ? value : null;
}

/** Path only (no query or hash), limited length and characters, so it is safe as a map key. */
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let path = raw.split(/[?#]/)[0] ?? "";
  try {
    path = decodeURI(path);
  } catch {
    return null;
  }
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (path.length > 120 || /[\u0000-\u001f\\`<>"{}|^]|\.\./.test(path)) return null;
  return path || "/";
}

/** Hostname of an external referrer ("google.com"), or null for internal/empty/invalid values. */
export function referrerHost(raw: unknown, ownHost?: string | null): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const own = ownHost?.toLowerCase().split(":")[0]?.replace(/^www\./, "");
    if (!host || host === own || host.length > 80 || !/^[a-z0-9.-]+$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

/** Short free-text label (link target, placement). Strips control characters. */
export function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
  return value || null;
}

/** YYYY-MM-DD in Israel time. */
export function dayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** The last `days` day keys, oldest first, ending today (Israel time). */
export function dayKeys(days: number, now: Date = new Date()): string[] {
  const today = dayKey(now);
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    // Noon UTC keeps the calendar date stable while stepping back by whole days.
    keys.push(new Date(Date.UTC(y, m - 1, d - i, 12)).toISOString().slice(0, 10));
  }
  return keys;
}

/* ---------------- Writes ---------------- */

export async function recordEvent(input: TrackInput): Promise<void> {
  if (!isFirebaseAdminConfigured()) return;
  const [{ FieldValue, Timestamp }, db] = await Promise.all([
    import("firebase-admin/firestore"),
    adminDb(),
  ]);
  const now = new Date();
  const day = dayKey(now);
  const inc = FieldValue.increment(1);

  const daily: Record<string, unknown> = {
    day,
    updatedAt: Timestamp.fromDate(now),
    events: { [input.type]: inc },
  };
  if (input.newToday) daily.visitors = inc;
  if (input.newVisitor) daily.newVisitors = inc;
  if (input.type === "page_view") {
    daily.pages = { [input.path]: inc };
    daily.referrers = { [input.referrer || "(direct)"]: inc };
    daily.countries = { [input.country || "??"]: inc };
    daily.devices = { [input.device]: inc };
  }

  const raw = {
    type: input.type,
    path: input.path,
    label: input.label ?? null,
    referrer: input.referrer ?? null,
    device: input.device,
    country: input.country ?? null,
    visitor: input.visitor ?? null,
    day,
    ts: Timestamp.fromDate(now),
    expiresAt: Timestamp.fromMillis(now.getTime() + RAW_EVENT_TTL_DAYS * 86_400_000),
  };

  await Promise.all([
    // set+merge treats nested keys literally, so paths like "/services/fx-exchange" are safe keys.
    db.collection(COLLECTIONS.analyticsDaily).doc(day).set(daily, { merge: true }),
    db.collection(COLLECTIONS.analyticsEvents).add(raw),
  ]);
}

/**
 * Records a server-confirmed event (successful contact form, registration, upload) after the
 * response is sent. Never throws and never delays the caller.
 */
export async function trackServerEvent(type: ServerEventType, path: string, label?: string): Promise<void> {
  try {
    if (!isFirebaseAdminConfigured()) return;
    const h = await headers();
    const ua = h.get("user-agent");
    const input: TrackInput = {
      type,
      path,
      label: cleanLabel(label),
      device: deviceFromUserAgent(ua),
      country: countryFromHeaders(h),
    };
    after(() =>
      recordEvent(input).catch((error: unknown) => console.error("[analytics] server event failed", error)),
    );
  } catch (error) {
    console.error("[analytics] could not schedule server event", error);
  }
}

/* ---------------- Reads (admin) ---------------- */

type Counts = Record<string, number>;

type DailyDoc = {
  day?: string;
  visitors?: number;
  newVisitors?: number;
  events?: Counts;
  pages?: Counts;
  referrers?: Counts;
  countries?: Counts;
  devices?: Counts;
};

export type DayPoint = { day: string; views: number; visitors: number };

export type AnalyticsSummary = {
  days: string[];
  visitors: number;
  newVisitors: number;
  events: Record<AnalyticsEventType, number>;
  series: DayPoint[];
  pages: [string, number][];
  referrers: [string, number][];
  countries: [string, number][];
  devices: [string, number][];
};

export type RecentEvent = {
  id: string;
  type: string;
  path: string;
  label: string | null;
  referrer: string | null;
  device: string | null;
  country: string | null;
  at: string;
};

function addInto(target: Counts, source: Counts | undefined) {
  if (!source) return;
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "number") target[key] = (target[key] ?? 0) + value;
  }
}

function top(counts: Counts, limit: number): [string, number][] {
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

export async function loadAnalyticsSummary(days: number): Promise<AnalyticsSummary> {
  const db = await adminDb();
  const keys = dayKeys(days);
  const refs = keys.map((key) => db.collection(COLLECTIONS.analyticsDaily).doc(key));
  const snaps = await db.getAll(...refs);

  const events = Object.fromEntries(ALL_EVENTS.map((e) => [e, 0])) as Record<AnalyticsEventType, number>;
  const pages: Counts = {};
  const referrers: Counts = {};
  const countries: Counts = {};
  const devices: Counts = {};
  let visitors = 0;
  let newVisitors = 0;
  const series: DayPoint[] = [];

  snaps.forEach((snap, i) => {
    const data = (snap.exists ? snap.data() : undefined) as DailyDoc | undefined;
    const dayVisitors = data?.visitors ?? 0;
    visitors += dayVisitors;
    newVisitors += data?.newVisitors ?? 0;
    for (const [key, value] of Object.entries(data?.events ?? {})) {
      if (key in events && typeof value === "number") events[key as AnalyticsEventType] += value;
    }
    addInto(pages, data?.pages);
    addInto(referrers, data?.referrers);
    addInto(countries, data?.countries);
    addInto(devices, data?.devices);
    series.push({ day: keys[i]!, views: data?.events?.page_view ?? 0, visitors: dayVisitors });
  });

  return {
    days: keys,
    visitors,
    newVisitors,
    events,
    series,
    pages: top(pages, 15),
    referrers: top(referrers, 10),
    countries: top(countries, 10),
    devices: top(devices, 5),
  };
}

export async function loadRecentEvents(limit = 40): Promise<RecentEvent[]> {
  const db = await adminDb();
  const snap = await db.collection(COLLECTIONS.analyticsEvents).orderBy("ts", "desc").limit(limit).get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    const ts = data.ts as { toDate?: () => Date } | undefined;
    return {
      id: doc.id,
      type: String(data.type ?? ""),
      path: String(data.path ?? ""),
      label: typeof data.label === "string" ? data.label : null,
      referrer: typeof data.referrer === "string" ? data.referrer : null,
      device: typeof data.device === "string" ? data.device : null,
      country: typeof data.country === "string" ? data.country : null,
      at: ts?.toDate ? ts.toDate().toISOString() : "",
    };
  });
}
