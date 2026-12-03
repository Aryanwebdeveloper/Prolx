"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { CURRENCY_META, type RegionInfo, type SupportedCurrency } from "@/lib/region";

interface CurrencyContextValue {
  currency: SupportedCurrency;
  countryCode: string;
  countryName: string;
  source: "header" | "manual" | "default";
  setCurrency: (next: SupportedCurrency) => void;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: "USD",
  countryCode: "INTL",
  countryName: "International",
  source: "default",
  setCurrency: () => {},
});

const STORAGE_KEY = "prolx_currency_pref";
const COOKIE_KEY = "prolx_currency";

export function CurrencyProvider({
  initialRegion,
  children,
}: {
  initialRegion: RegionInfo;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<RegionInfo>(initialRegion);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as SupportedCurrency | null;
      if (saved && saved in CURRENCY_META && saved !== state.currency) {
        setState({
          currency: saved,
          countryCode: saved === "PKR" ? "PK" : saved === "GBP" ? "GB" : saved === "EUR" ? "EU" : "INTL",
          countryName: CURRENCY_META[saved].regionLabel,
          source: "manual",
        });
      }
    } catch {
      // Ignore storage access errors in restricted environments
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setCurrency = (next: SupportedCurrency) => {
    const meta = CURRENCY_META[next];
    setState({
      currency: next,
      countryCode: next === "PKR" ? "PK" : next === "GBP" ? "GB" : next === "EUR" ? "EU" : "INTL",
      countryName: meta.regionLabel,
      source: "manual",
    });
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.cookie = `${COOKIE_KEY}=${next}; path=/; max-age=2592000; SameSite=Lax`;
    } catch {
      // Ignore storage access errors
    }
  };

  return (
    <CurrencyContext.Provider
      value={{
        currency: state.currency,
        countryCode: state.countryCode,
        countryName: state.countryName,
        source: state.source,
        setCurrency,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

export function CurrencySelector({ compact = false }: { compact?: boolean }) {
  const { currency, setCurrency, countryName, source } = useCurrency();
  const currencies: SupportedCurrency[] = ["PKR", "USD", "EUR", "GBP"];

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Select display currency"
        className="inline-flex items-center rounded-lg border border-[#DFE8E7] bg-white p-0.5 shadow-xs"
      >
        {currencies.map((code) => {
          const active = currency === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => setCurrency(code)}
              aria-pressed={active}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007068] ${
                active
                  ? "bg-[#007068] text-white shadow-xs"
                  : "text-[#52696B] hover:text-[#101B1D] hover:bg-[#F5F8F8]"
              }`}
            >
              {code}
            </button>
          );
        })}
      </div>
      {!compact && (
        <span className="text-xs text-[#52696B]">
          {source === "header" ? `Region: ${countryName}` : `Display: ${CURRENCY_META[currency].regionLabel}`}
        </span>
      )}
    </div>
  );
}

