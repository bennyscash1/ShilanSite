import { isFirebaseAdminConfigured } from "@shilan/firebase/admin";
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/session";
import {
  ALL_EVENTS,
  DEVICE_LABELS,
  EVENT_LABELS,
  type AnalyticsEventType,
  type DeviceType,
} from "@/lib/analytics/events";
import {
  loadAnalyticsSummary,
  loadRecentEvents,
  type AnalyticsSummary,
  type DayPoint,
  type RecentEvent,
} from "@/lib/analytics/store";
import { adminPanel } from "../admin-styles";

export const metadata: Metadata = { title: "אנליטיקות" };

const VERCEL_ANALYTICS_URL = "https://vercel.com/bennys-projects-d5c8c092/shilan-site/analytics";

const RANGES = [
  { days: 1, label: "היום" },
  { days: 7, label: "7 ימים" },
  { days: 30, label: "30 ימים" },
  { days: 90, label: "90 ימים" },
] as const;

const PLACEMENT_LABELS: Record<string, string> = {
  floating: "כפתור צף",
  header: "כותרת עליונה",
  footer: "כותרת תחתונה",
  content: "גוף העמוד",
  password: "אימייל וסיסמה",
  google: "חשבון Google",
};

const numberFormat = new Intl.NumberFormat("he-IL");
const fmt = (n: number) => numberFormat.format(n);

const timeFormat = new Intl.DateTimeFormat("he-IL", {
  timeZone: "Asia/Jerusalem",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

let regionNames: Intl.DisplayNames | null = null;
function countryName(code: string): string {
  if (code === "??") return "לא ידוע";
  try {
    regionNames ??= new Intl.DisplayNames(["he"], { type: "region" });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function shortDay(day: string): string {
  const [, m, d] = day.split("-");
  return `${d}/${m}`;
}

type Props = { searchParams: Promise<{ range?: string }> };

export default async function AdminAnalyticsPage({ searchParams }: Props) {
  await requireAdmin();
  const { range } = await searchParams;
  const days = RANGES.find((r) => String(r.days) === range)?.days ?? 7;
  const configured = isFirebaseAdminConfigured();

  let summary: AnalyticsSummary | null = null;
  let recent: RecentEvent[] = [];
  let loadError = false;
  if (configured) {
    try {
      [summary, recent] = await Promise.all([loadAnalyticsSummary(days), loadRecentEvents(40)]);
    } catch (error) {
      console.error("[admin] Could not load analytics", error);
      loadError = true;
    }
  }

  const e = (type: AnalyticsEventType) => summary?.events[type] ?? 0;

  return (
    <main id="main" className="container-content py-16 md:py-24">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h3 font-bold">אנליטיקות</h1>
        <nav aria-label="טווח תאריכים" className="flex flex-wrap gap-1 rounded-control bg-white p-1 shadow-card">
          {RANGES.map((r) => {
            const active = r.days === days;
            return (
              <Link
                key={r.days}
                href={`/admin/analytics?range=${r.days}`}
                aria-current={active ? "page" : undefined}
                className={`rounded-control px-3 py-1.5 text-body ${
                  active ? "bg-green-900 font-bold text-white" : "hover:bg-green-900/5"
                }`}
              >
                {r.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <p className="mt-6 rounded-control bg-green-900/5 p-4 text-body">
        הנתונים כאן נאספים באתר עצמו (צפיות, לחיצות וטפסים). נתוני Vercel Web Analytics ו-Speed Insights
        (מהירות טעינה וחוויית משתמש) זמינים ב
        <a
          href={VERCEL_ANALYTICS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold underline underline-offset-2"
        >
          לוח הבקרה של Vercel
        </a>
        .
      </p>

      {!configured && (
        <p role="alert" className="mt-6 rounded-control bg-gold-500/10 p-4 text-body">
          Firebase לא מחובר בסביבה הזו, ולכן אין נתוני מעקב להצגה.
        </p>
      )}
      {loadError && (
        <p role="alert" className="mt-6 rounded-control bg-red-50 p-4 text-body text-red-800">
          טעינת הנתונים נכשלה. רעננו את העמוד או נסו שוב בעוד כמה דקות.
        </p>
      )}

      {summary && (
        <>
          <section aria-label="מדדים עיקריים" className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi
              title="מבקרים ייחודיים"
              value={summary.visitors}
              hint={`משוער · ${fmt(summary.newVisitors)} חדשים`}
            />
            <Kpi title="צפיות בעמודים" value={e("page_view")} hint={`${fmt(e("service_view"))} בעמודי שירות`} />
            <Kpi title="לחיצות חיוג" value={e("click_call")} />
            <Kpi title="לחיצות וואטסאפ" value={e("click_whatsapp")} />
            <Kpi
              title="שליחת טפסים"
              value={e("contact_form_success")}
              hint={`מתוך ${fmt(e("contact_form_submit"))} ניסיונות שליחה`}
            />
            <Kpi
              title="הרשמות/לידים"
              value={e("signup_complete") + e("document_upload")}
              hint={`${fmt(e("signup_complete"))} הרשמות · ${fmt(e("document_upload"))} מסמכים`}
            />
          </section>

          <section className={`${adminPanel} mt-6`}>
            <h2 className="text-title font-bold">מגמה יומית</h2>
            <TrendChart series={summary.series} />
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <RankTable title="עמודים מובילים" rows={summary.pages} ltrKeys />
            <RankTable
              title="מקורות הפניה"
              rows={summary.referrers.map(([k, n]) => [k === "(direct)" ? "כניסה ישירה" : k, n])}
              ltrKeys
            />
            <RankTable title="מדינות" rows={summary.countries.map(([k, n]) => [countryName(k), n])} />
            <RankTable
              title="מכשירים"
              rows={summary.devices.map(([k, n]) => [DEVICE_LABELS[k as DeviceType] ?? k, n])}
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <RankTable
              title="כל האירועים"
              rows={ALL_EVENTS.map((type) => [EVENT_LABELS[type], e(type)] as [string, number])}
              keepZero
            />
            <RecentFeed events={recent} />
          </div>
        </>
      )}
    </main>
  );
}

function Kpi({ title, value, hint }: { title: string; value: number; hint?: string }) {
  return (
    <div className="rounded-card border border-green-900/10 bg-white p-4 shadow-card">
      <p className="text-caption font-bold opacity-75">{title}</p>
      <p className="mt-1 text-h3 font-bold">{fmt(value)}</p>
      {hint && <p className="mt-1 text-caption opacity-70">{hint}</p>}
    </div>
  );
}

function TrendChart({ series }: { series: DayPoint[] }) {
  const max = Math.max(1, ...series.map((p) => Math.max(p.views, p.visitors)));
  const slot = 10;
  const bar = series.length > 45 ? 3.5 : 4;
  const height = 100;
  const total = series.reduce((sum, p) => sum + p.views, 0);
  const middle = series[Math.floor(series.length / 2)];

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap gap-4 text-caption">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-green-900" />
          צפיות בעמודים
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-gold-500" />
          מבקרים ייחודיים
        </span>
      </div>
      {total === 0 ? (
        <p className="py-8 text-center text-body opacity-75">אין עדיין נתונים לתקופה הזו.</p>
      ) : (
        // Time runs left to right, like most dashboards, even on this RTL page.
        <div dir="ltr">
          <svg
            viewBox={`0 0 ${series.length * slot} ${height}`}
            preserveAspectRatio="none"
            className="block h-48 w-full"
            role="img"
            aria-label="צפיות ומבקרים לפי יום"
          >
            {series.map((p, i) => {
              const x = i * slot + (slot - bar * 2) / 2;
              const vh = (p.views / max) * (height - 2);
              const uh = (p.visitors / max) * (height - 2);
              return (
                <g key={p.day}>
                  <title>{`${shortDay(p.day)}: ${fmt(p.views)} צפיות, ${fmt(p.visitors)} מבקרים`}</title>
                  <rect x={x} y={height - vh} width={bar} height={vh} className="fill-green-900" />
                  <rect x={x + bar} y={height - uh} width={bar} height={uh} className="fill-gold-500" />
                </g>
              );
            })}
          </svg>
          <div className="mt-1 flex justify-between text-caption opacity-70">
            <span>{series[0] && shortDay(series[0].day)}</span>
            {series.length > 2 && middle && <span>{shortDay(middle.day)}</span>}
            {series.length > 1 && <span>{shortDay(series[series.length - 1]!.day)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function RankTable({
  title,
  rows,
  ltrKeys = false,
  keepZero = false,
}: {
  title: string;
  rows: [string, number][];
  ltrKeys?: boolean;
  keepZero?: boolean;
}) {
  const visible = keepZero ? rows : rows.filter(([, n]) => n > 0);
  const max = Math.max(1, ...visible.map(([, n]) => n));
  return (
    <section className={adminPanel}>
      <h2 className="text-title font-bold">{title}</h2>
      {visible.length === 0 ? (
        <p className="mt-4 text-body opacity-75">אין נתונים.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {visible.map(([key, n]) => (
            <li key={key} className="relative overflow-hidden rounded-control px-3 py-1.5 text-body">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 start-0 bg-green-900/8"
                style={{ width: `${(n / max) * 100}%` }}
              />
              <span className="relative flex items-center justify-between gap-3">
                <span className="min-w-0 truncate" dir={ltrKeys ? "ltr" : undefined}>
                  {key}
                </span>
                <span className="shrink-0 font-bold tabular-nums">{fmt(n)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentFeed({ events }: { events: RecentEvent[] }) {
  return (
    <section className={adminPanel}>
      <h2 className="text-title font-bold">פעילות אחרונה</h2>
      {events.length === 0 ? (
        <p className="mt-4 text-body opacity-75">אין עדיין פעילות.</p>
      ) : (
        <ul className="mt-4 flex max-h-[32rem] flex-col divide-y divide-green-900/10 overflow-y-auto">
          {events.map((ev) => {
            const label = ev.label ? (PLACEMENT_LABELS[ev.label] ?? ev.label) : null;
            const details = [
              ev.device ? (DEVICE_LABELS[ev.device as DeviceType] ?? ev.device) : null,
              ev.country ? countryName(ev.country) : null,
              ev.referrer ? `מ-${ev.referrer}` : null,
            ].filter(Boolean);
            return (
              <li key={ev.id} className="py-2 text-body">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold">
                    {EVENT_LABELS[ev.type as AnalyticsEventType] ?? ev.type}
                    {label && <span className="font-normal opacity-75"> · {label}</span>}
                  </span>
                  <time dateTime={ev.at} className="text-caption opacity-70 tabular-nums">
                    {ev.at ? timeFormat.format(new Date(ev.at)) : ""}
                  </time>
                </div>
                <p className="text-caption opacity-75">
                  <span dir="ltr">{ev.path}</span>
                  {details.length > 0 && <> · {details.join(" · ")}</>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
