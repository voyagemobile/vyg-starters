import type { ReactNode } from "react";
import { VygPixel } from "../components/vyg-pixel";

export default function RootLayout({ children }: { children: ReactNode }) {
  const siteKey = process.env.NEXT_PUBLIC_VYG_SITE_KEY ?? "yourdomain.com";
  const isProduction = process.env.NEXT_PUBLIC_VERCEL_ENV === "production";

  return (
    <html lang="en">
      <body>
        {children}
        {isProduction ? <VygPixel siteKey={siteKey} respectGpc /> : null}
      </body>
    </html>
  );
}
