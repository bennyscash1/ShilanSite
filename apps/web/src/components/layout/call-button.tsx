import type { SVGProps } from "react";
import { contact } from "@/content/site";
import { uiStrings } from "@/content/ui-strings";

function PhoneGlyph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path
        fill="currentColor"
        d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"
      />
    </svg>
  );
}

/**
 * Fixed click-to-call control, stacked directly above the WhatsApp button
 * (same 56px size, 12px gap) at the physical bottom-right, so it stays clear
 * of the Nagishli accessibility bar at the bottom-left.
 */
export function CallButton() {
  return (
    <a
      href={contact.phoneHref}
      aria-label={uiStrings.callButton}
      className="floating-contact fixed z-50 flex h-14 w-14 items-center justify-center rounded-full bg-green-900 text-white shadow-[0_2px_10px_rgb(0_0_0/0.25)] ring-2 ring-gold-500 transition hover:bg-green-700 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#f3d27a] print:hidden"
      style={{
        bottom:
          "calc(max(20px, env(safe-area-inset-bottom)) + 3.5rem + 12px + var(--floating-actions-offset, 0px))",
        right: "max(20px, env(safe-area-inset-right))",
      }}
    >
      <PhoneGlyph className="h-7 w-7" />
    </a>
  );
}
