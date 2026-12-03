export type SupportedCurrency = "PKR" | "USD" | "EUR" | "GBP";

export interface RegionInfo {
  countryCode: string;
  countryName: string;
  currency: SupportedCurrency;
  source: "header" | "manual" | "default";
}

const EU_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR",
  "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
  "PL", "PT", "RO", "SK", "SI", "ES", "SE",
]);

export const CURRENCY_META: Record<
  SupportedCurrency,
  { symbol: string; code: SupportedCurrency; label: string; regionLabel: string; estimatedRateFromUsd: number }
> = {
  PKR: {
    symbol: "PKR",
    code: "PKR",
    label: "Pakistani Rupee (PKR)",
    regionLabel: "Pakistan",
    estimatedRateFromUsd: 278,
  },
  USD: {
    symbol: "$",
    code: "USD",
    label: "US Dollar (USD)",
    regionLabel: "International",
    estimatedRateFromUsd: 1,
  },
  EUR: {
    symbol: "€",
    code: "EUR",
    label: "Euro (EUR)",
    regionLabel: "Europe",
    estimatedRateFromUsd: 0.92,
  },
  GBP: {
    symbol: "£",
    code: "GBP",
    label: "British Pound (GBP)",
    regionLabel: "United Kingdom",
    estimatedRateFromUsd: 0.79,
  },
};

export const BUDGET_OPTIONS: Record<SupportedCurrency, string[]> = {
  PKR: [
    "Under PKR 75,000",
    "PKR 75,000 – 200,000",
    "PKR 200,000 – 500,000",
    "PKR 500,000 – 1,500,000",
    "PKR 1,500,000+",
    "Flexible budget",
    "Not sure yet",
    "Request a custom quote",
  ],
  USD: [
    "Under $500",
    "$500 – $2,000",
    "$2,000 – $5,000",
    "$5,000 – $15,000",
    "$15,000+",
    "Flexible budget",
    "Not sure yet",
    "Request a custom quote",
  ],
  EUR: [
    "Under €500",
    "€500 – €2,000",
    "€2,000 – €5,000",
    "€5,000 – €15,000",
    "€15,000+",
    "Flexible budget",
    "Not sure yet",
    "Request a custom quote",
  ],
  GBP: [
    "Under £400",
    "£400 – £1,600",
    "£1,600 – £4,000",
    "£4,000 – £12,000",
    "£12,000+",
    "Flexible budget",
    "Not sure yet",
    "Request a custom quote",
  ],
};

export function currencyForCountry(countryCode?: string | null): SupportedCurrency {
  const code = (countryCode || "").trim().toUpperCase();
  if (code === "PK") return "PKR";
  if (code === "GB" || code === "UK") return "GBP";
  if (EU_COUNTRIES.has(code)) return "EUR";
  return "USD";
}

export function countryNameFromCode(countryCode?: string | null): string {
  const code = (countryCode || "").trim().toUpperCase();
  if (code === "PK") return "Pakistan";
  if (code === "GB" || code === "UK") return "United Kingdom";
  if (EU_COUNTRIES.has(code)) return "European Union";
  if (code === "US") return "United States";
  if (code === "AE") return "United Arab Emirates";
  if (code === "SA") return "Saudi Arabia";
  return "International";
}

export function formatPlanPrice(
  plan: { price_usd?: string | null; price_pkr?: string | null },
  currency: SupportedCurrency
): { display: string; isEstimate: boolean; note?: string } {
  const rawUsd = (plan.price_usd || "").trim();
  const rawPkr = (plan.price_pkr || "").trim();

  if (currency === "PKR") {
    if (!rawPkr) return { display: "Custom proposal", isEstimate: false };
    return { display: `PKR ${rawPkr}`, isEstimate: false };
  }

  if (currency === "USD") {
    if (!rawUsd) return { display: "Custom proposal", isEstimate: false };
    return { display: `$${rawUsd.replace(/^\$/, "")}`, isEstimate: false };
  }

  // EUR or GBP estimated conversion from approved USD base price
  const numeric = Number.parseFloat(rawUsd.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(numeric)) {
    return { display: "Custom proposal", isEstimate: false };
  }
  const hasPlus = rawUsd.includes("+");
  const meta = CURRENCY_META[currency];
  const converted = Math.round((numeric * meta.estimatedRateFromUsd) / 5) * 5;
  return {
    display: `~${meta.symbol}${converted.toLocaleString("en-US")}${hasPlus ? "+" : ""}`,
    isEstimate: true,
    note: `Estimated from $${rawUsd} USD; final quotation issued in agreed currency.`,
  };
}

