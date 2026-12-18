"use client";

import {
  useEffect,
  useRef,
} from "react";

import { usePathname } from "next/navigation";

const PUBLIC_PAGES = new Set([
  "/",
  "/resume-checker",
  "/pricing",
  "/contact",
  "/privacy",
  "/terms",
]);

export default function WebsiteVisitTracker() {
  const pathname = usePathname();

  const inFlight = useRef(false);

  useEffect(() => {
    if (!PUBLIC_PAGES.has(pathname)) {
      return;
    }

    async function track() {
      if (
        inFlight.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      inFlight.current = true;

      try {
        await fetch(
          "/api/analytics/visit",
          {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            keepalive: true,
          }
        );
      } catch {
        // Analytics must never interrupt
        // the customer experience.
      } finally {
        inFlight.current = false;
      }
    }

    void track();

    function onVisibilityChange() {
      if (
        document.visibilityState ===
        "visible"
      ) {
        void track();
      }
    }

    document.addEventListener(
      "visibilitychange",
      onVisibilityChange
    );

    return () => {
      document.removeEventListener(
        "visibilitychange",
        onVisibilityChange
      );
    };
  }, [pathname]);

  return null;
}