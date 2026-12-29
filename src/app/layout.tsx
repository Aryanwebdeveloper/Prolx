import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
import "./brand.css";
import "./editorial.css";
import "./v3.css";
import { TempoInit } from "@/components/tempo-init";
import { ThemeProvider } from "@/components/theme-provider";
import { PWAInstallPrompt } from "@/components/pwa-install-prompt";
import { CurrencyProvider } from "@/components/currency-context";
import { ProlxMotionProvider } from "@/components/motion/prolx-motion";
import { AuthSessionProvider } from "@/components/auth-session-context";
import { createClient } from "../../supabase/server";
import { brand } from "@/lib/brand";
import {
  CURRENCY_META,
  countryNameFromCode,
  currencyForCountry,
  type RegionInfo,
  type SupportedCurrency,
} from "@/lib/region";

export const metadata: Metadata = {
  robots:
    process.env.PROLX_LOCAL_PREVIEW === "1"
      ? { index: false, follow: false }
      : undefined,
  metadataBase: new URL(brand.origin),
  title: `${brand.name} — Software Development, Products & Business Solutions`,
  description:
    "PROLX (SMC-PRIVATE) LIMITED builds custom business software, SaaS platforms, web and mobile applications, and digital solutions.",
  manifest: "/manifest.json",
  icons: { icon: "/brand/symbol.png", apple: "/icon-192x192.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "PROLX" },
};

export const viewport: Viewport = {
  themeColor: "#007068",
  width: "device-width",
  initialScale: 1,
};

async function detectInitialRegion(): Promise<RegionInfo> {
  try {
    const cookieStore = await cookies();
    const saved = cookieStore.get("prolx_currency")?.value as
      | SupportedCurrency
      | undefined;
    if (saved && saved in CURRENCY_META) {
      return {
        currency: saved,
        countryCode:
          saved === "PKR"
            ? "PK"
            : saved === "GBP"
              ? "GB"
              : saved === "EUR"
                ? "EU"
                : "INTL",
        countryName: CURRENCY_META[saved].regionLabel,
        source: "manual",
      };
    }

    const reqHeaders = await headers();
    const headerCountry =
      reqHeaders.get("x-vercel-ip-country") ||
      reqHeaders.get("cf-ipcountry") ||
      reqHeaders.get("x-country-code");

    if (headerCountry) {
      const currency = currencyForCountry(headerCountry);
      return {
        currency,
        countryCode: headerCountry.toUpperCase(),
        countryName: countryNameFromCode(headerCountry),
        source: "header",
      };
    }

    const acceptLang = reqHeaders.get("accept-language") || "";
    if (/\bur-PK\b|\ben-PK\b/i.test(acceptLang)) {
      return {
        currency: "PKR",
        countryCode: "PK",
        countryName: "Pakistan",
        source: "header",
      };
    }
  } catch {
    // Fallback cleanly during static generation or restricted contexts
  }

  return {
    currency: "USD",
    countryCode: "INTL",
    countryName: "International",
    source: "default",
  };
}

async function detectInitialAuth(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const hasAuthCookie = cookieStore
      .getAll()
      .some((cookie) => cookie.name.startsWith("sb-"));
    if (!hasAuthCookie) return false;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { data: profile } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();
    return profile?.status === "active";
  } catch {
    return false;
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [initialRegion, initialAuthenticated] = await Promise.all([
    detectInitialRegion(),
    detectInitialAuth(),
  ]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
          href="/brand/geist.woff2"
        />
      </head>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          forcedTheme="light"
          disableTransitionOnChange
        >
          <AuthSessionProvider initialAuthenticated={initialAuthenticated}>
            <ProlxMotionProvider>
              <CurrencyProvider initialRegion={initialRegion}>
                {children}
                <PWAInstallPrompt />
              </CurrencyProvider>
            </ProlxMotionProvider>
          </AuthSessionProvider>
        </ThemeProvider>
        <TempoInit />
      </body>
    </html>
  );
}
