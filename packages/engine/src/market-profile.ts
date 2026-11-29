import type { BookConfig } from "./types";

export interface MarketProfile {
  name: string;
  currency: string;
  currencySymbol: string;
  minorUnitsPerMajor: number;
  tickSize: number;
  lotSize: number;
  openMinute: number;
  closeMinute: number;
  timeZone: string;
}

export const NSE_EQUITY_PROFILE: MarketProfile = {
  name: "NSE equities",
  currency: "INR",
  currencySymbol: "₹",
  minorUnitsPerMajor: 100,
  tickSize: 5,
  lotSize: 1,
  openMinute: 9 * 60 + 15,
  closeMinute: 15 * 60 + 30,
  timeZone: "Asia/Kolkata",
};

export function toBookConfig(profile: MarketProfile): BookConfig {
  return { tickSize: profile.tickSize, lotSize: profile.lotSize };
}

export function formatMoney(
  profile: MarketProfile,
  minorUnits: number,
): string {
  const rounded = Math.round(minorUnits);
  const sign = rounded < 0 ? "-" : "";
  const absolute = Math.abs(rounded);
  const major = Math.floor(absolute / profile.minorUnitsPerMajor);
  const minor = absolute % profile.minorUnitsPerMajor;
  const digits = String(profile.minorUnitsPerMajor - 1).length;
  return `${sign}${profile.currencySymbol}${groupIndian(major)}.${String(minor).padStart(digits, "0")}`;
}

function groupIndian(value: number): string {
  const digits = String(value);
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${lastThree}`;
}
