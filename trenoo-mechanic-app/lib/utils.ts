import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatUSPhoneNumber(input: string): string {
  const digits = input.replace(/\D/g, "");
  // Strip leading 1 if US country code is included
  const raw = digits.startsWith("1") && digits.length > 10 ? digits.slice(1) : digits;
  if (raw.length <= 3) return raw;
  if (raw.length <= 6) return `(${raw.slice(0, 3)}) ${raw.slice(3)}`;
  return `(${raw.slice(0, 3)}) ${raw.slice(3, 6)}-${raw.slice(6, 10)}`;
}

/**
 * Normalizes city/region names into clean Title Case (e.g. "FRESNO" -> "Fresno",
 * "north america" -> "North America") regardless of stored database casing.
 */
export function formatLocationTitleCase(value?: string | null): string {
  const cleaned = (value || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned.replace(/\S+/g, (word) => {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

export function normalizeCountryKey(country?: string | null): string {
  const cleaned = (country || "").trim().replace(/\s+/g, " ").toLowerCase();
  if (!cleaned) return "";
  if (
    cleaned === "us" ||
    cleaned === "usa" ||
    cleaned === "u.s." ||
    cleaned === "u.s.a." ||
    cleaned === "united states" ||
    cleaned === "united states of america"
  ) {
    return "usa";
  }
  if (cleaned === "ca" || cleaned === "can" || cleaned === "canada") {
    return "canada";
  }
  if (cleaned === "mx" || cleaned === "mex" || cleaned === "mexico") {
    return "mexico";
  }
  if (
    cleaned === "uk" ||
    cleaned === "gb" ||
    cleaned === "u.k." ||
    cleaned === "united kingdom" ||
    cleaned === "great britain"
  ) {
    return "uk";
  }
  if (cleaned === "au" || cleaned === "aus" || cleaned === "australia") {
    return "australia";
  }
  return cleaned;
}

export function normalizeStateKey(state?: string | null): string {
  return (state || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function buildOperatingCityKey(
  city?: string | null,
  state?: string | null,
  country?: string | null
): string {
  const cityFormatted = formatLocationTitleCase(city);
  if (!cityFormatted) return "";
  return `${cityFormatted.toLowerCase()}|${normalizeStateKey(state)}|${normalizeCountryKey(country)}`;
}
