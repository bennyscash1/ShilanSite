"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { ClientEventType } from "@/lib/analytics/events";

/**
 * First-party analytics for the admin "אנליטיקות" tab. Renders nothing.
 * Page views come from route changes; clicks and form submits from one document-level listener
 * each (event delegation), so no site component needs to know about tracking.
 * Never runs on /admin, and every failure is swallowed.
 */

const ENDPOINT = "/api/track";
const VISITOR_KEY = "shilan_vid";
const VISITOR_DAY_KEY = "shilan_vday";

type Payload = {
  type: ClientEventType;
  path: string;
  label?: string | null;
  referrer?: string | null;
};

// Visitor flags are attached to the first event sent after they are computed.
let visitorState: { vid: string | null; newToday: boolean; newVisitor: boolean } | null = null;

function israelDay(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function loadVisitor() {
  if (visitorState) return visitorState;
  visitorState = { vid: null, newToday: false, newVisitor: false };
  try {
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid || !/^[A-Za-z0-9-]{8,64}$/.test(vid)) {
      vid = randomId();
      localStorage.setItem(VISITOR_KEY, vid);
      visitorState.newVisitor = true;
    }
    const today = israelDay();
    if (localStorage.getItem(VISITOR_DAY_KEY) !== today) {
      localStorage.setItem(VISITOR_DAY_KEY, today);
      visitorState.newToday = true;
    }
    visitorState.vid = vid;
  } catch {
    // Storage blocked (private mode, disabled cookies): track without a visitor id.
  }
  return visitorState;
}

function isTrackable(): boolean {
  if (typeof window === "undefined") return false;
  if (navigator.webdriver) return false;
  const path = window.location.pathname;
  return !(path === "/admin" || path.startsWith("/admin/"));
}

function send(payload: Payload) {
  try {
    if (!isTrackable()) return;
    const visitor = loadVisitor();
    const body = JSON.stringify({
      ...payload,
      vid: visitor.vid,
      newToday: visitor.newToday || undefined,
      newVisitor: visitor.newVisitor || undefined,
    });
    visitor.newToday = false;
    visitor.newVisitor = false;
    // text/plain keeps the beacon a "simple" request in every browser.
    const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
    if (navigator.sendBeacon?.(ENDPOINT, blob)) return;
    void fetch(ENDPOINT, { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch {
    // Tracking must never affect the site.
  }
}

function placement(el: Element): string {
  try {
    if (getComputedStyle(el).position === "fixed") return "floating";
  } catch {
    // ignore
  }
  if (el.closest("header")) return "header";
  if (el.closest("footer")) return "footer";
  return "content";
}

function linkText(el: Element): string {
  const text = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
  return text.slice(0, 60);
}

/** Maps a clicked link to an analytics event, or null when the click is not interesting. */
function classifyLink(a: HTMLAnchorElement): { type: ClientEventType; label: string | null } | null {
  const explicit = a.dataset.track;
  if (explicit) return { type: explicit as ClientEventType, label: a.dataset.trackLabel ?? linkText(a) };

  const raw = a.getAttribute("href") ?? "";
  if (/^tel:/i.test(raw)) return { type: "click_call", label: placement(a) };
  if (/^mailto:/i.test(raw)) return { type: "click_email", label: placement(a) };
  if (/^whatsapp:/i.test(raw)) return { type: "click_whatsapp", label: placement(a) };

  let url: URL;
  try {
    url = new URL(a.href, window.location.href);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (host === "wa.me" || host.endsWith("whatsapp.com")) return { type: "click_whatsapp", label: placement(a) };
  if (host.endsWith("iforms.co.il")) return { type: "click_lead_form", label: linkText(a) || host };
  if (host === "maps.google.com" || (host.endsWith("google.com") && url.pathname.startsWith("/maps"))) {
    return { type: "click_map", label: placement(a) };
  }
  if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|youtube\.com)$/.test(host)) {
    return { type: "click_social", label: host };
  }

  if (url.origin !== window.location.origin) return null;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (url.hash === "#contact") return { type: "click_contact_cta", label: placement(a) };
  if (path === "/register" || path === "/signup" || path.startsWith("/signup/")) {
    return { type: "click_signup_cta", label: path };
  }
  if (path === "/login") return { type: "click_login", label: placement(a) };
  return null;
}

function onClick(event: MouseEvent) {
  try {
    const target = event.target instanceof Element ? event.target : null;
    const a = target?.closest("a[href]");
    if (!(a instanceof HTMLAnchorElement)) return;
    const match = classifyLink(a);
    if (match) send({ type: match.type, path: window.location.pathname, label: match.label });
  } catch {
    // ignore
  }
}

function onSubmit(event: SubmitEvent) {
  try {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    let type: ClientEventType | null = null;
    if (form.querySelector('[name="phone"]') && form.querySelector('[name="message"]')) {
      type = "contact_form_submit";
    } else if (form.querySelector('[name="confirmPassword"]') && form.querySelector('[name="username"]')) {
      type = "register_submit";
    }
    if (type) send({ type, path: window.location.pathname });
  } catch {
    // ignore
  }
}

export function SiteTracker() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);
  const firstView = useRef(true);

  useEffect(() => {
    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("submit", onSubmit, { capture: true });
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("submit", onSubmit, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!pathname || pathname === lastPath.current) return;
    lastPath.current = pathname;
    // Only the landing page view carries the external referrer.
    const referrer = firstView.current ? document.referrer || null : null;
    firstView.current = false;
    send({ type: "page_view", path: pathname, referrer });
    const service = /^\/services\/([^/]+)/.exec(pathname)?.[1] ?? (pathname === "/business" ? "business" : null);
    if (service) send({ type: "service_view", path: pathname, label: service });
  }, [pathname]);

  return null;
}
