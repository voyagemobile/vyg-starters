"use client";

import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

declare global {
  interface Window {
    vyg?: Array<unknown[]>;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

interface VygPixelProps {
  siteKey: string;
  /** Skip loading when Global Privacy Control (GPC) is active in the browser. */
  respectGpc?: boolean;
}

function VygRouteObserver({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedRef = useRef<string>("");

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return;
    }
    const query = searchParams?.toString();
    const url = query ? `${pathname}?${query}` : pathname;
    if (lastTrackedRef.current === url) {
      return;
    }
    lastTrackedRef.current = url;
    window.vyg = window.vyg || [];
    window.vyg.push(["track", "page_viewed", { path: pathname, query: query || "" }]);
  }, [enabled, pathname, searchParams]);

  return null;
}

/**
 * Mounts the VYG Web Pixel (https://cdp.vyg.app/cdp/vyg.js) with zero API keys
 * on the frontend, respecting Global Privacy Control (navigator.globalPrivacyControl)
 * and tracking App Router soft navigations safely inside a Suspense boundary.
 */
export function VygPixel({ siteKey, respectGpc = true }: VygPixelProps) {
  const gpcActive =
    typeof navigator !== "undefined" && navigator.globalPrivacyControl === true;
  const shouldLoad = Boolean(siteKey) && !(respectGpc && gpcActive);

  if (!shouldLoad) {
    return null;
  }

  return (
    <>
      <Script
        src="https://cdp.vyg.app/cdp/vyg.js"
        data-site-key={siteKey}
        strategy="afterInteractive"
      />
      <Suspense fallback={null}>
        <VygRouteObserver enabled={shouldLoad} />
      </Suspense>
    </>
  );
}
