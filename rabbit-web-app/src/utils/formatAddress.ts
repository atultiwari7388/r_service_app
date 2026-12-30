/**
 * Address & location formatting utilities.
 * Ensures consistent US-friendly Title Case formatting such as:
 * "100 Training Only Street, Fresno, CA, USA"
 */

const UPPERCASE_WORDS = new Set([
  "USA",
  "US",
  "UK",
  "UAE",
  "PO",
  "NE",
  "NW",
  "SE",
  "SW",
]);

const US_CA_STATE_CODES = new Set([
  "AL",
  "AK",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "HI",
  "ID",
  "IL",
  "IN",
  "IA",
  "KS",
  "KY",
  "LA",
  "ME",
  "MD",
  "MA",
  "MI",
  "MN",
  "MS",
  "MO",
  "MT",
  "NE",
  "NV",
  "NH",
  "NJ",
  "NM",
  "NY",
  "NC",
  "ND",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VT",
  "VA",
  "WA",
  "WV",
  "WI",
  "WY",
  "DC",
  "AB",
  "BC",
  "MB",
  "NB",
  "NL",
  "NS",
  "NT",
  "NU",
  "ON",
  "PE",
  "QC",
  "SK",
  "YT",
]);

function formatWord(word: string): string {
  if (!word) return "";

  const upper = word.toUpperCase();
  if (UPPERCASE_WORDS.has(upper)) {
    return upper;
  }

  // Ordinal street numbers like "1st", "2nd", "3rd", "4th"
  if (/^\d+(st|nd|rd|th)$/i.test(word)) {
    return word.toLowerCase();
  }

  // Handle hyphenated parts like "5066-5098" or "Winston-Salem"
  if (word.includes("-")) {
    return word
      .split("-")
      .map((part) => formatWord(part))
      .join("-");
  }

  // Capitalize first alphabetic character and lowercase the rest
  const firstAlphaIdx = word.search(/[A-Za-z]/);
  if (firstAlphaIdx === -1) return word;

  const prefix = word.slice(0, firstAlphaIdx);
  const rest = word.slice(firstAlphaIdx);
  return (
    prefix +
    rest.charAt(0).toUpperCase() +
    rest.slice(1).toLowerCase()
  );
}

function formatSegment(segment: string): string {
  const trimmed = segment.trim();
  if (!trimmed) return "";

  const upper = trimmed.toUpperCase();
  if (US_CA_STATE_CODES.has(upper) || UPPERCASE_WORDS.has(upper)) {
    return upper;
  }

  // Match "CA 93722" or "ca 93722-1234" or Canadian "ON M5V 2T6"
  const stateZipMatch = trimmed.match(
    /^([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d)$/
  );
  if (stateZipMatch && US_CA_STATE_CODES.has(stateZipMatch[1].toUpperCase())) {
    return `${stateZipMatch[1].toUpperCase()} ${stateZipMatch[2].toUpperCase()}`;
  }

  return trimmed.split(/\s+/).map(formatWord).join(" ");
}

/**
 * Formats an address string into consistent Title Case while preserving
 * 2-letter state codes (e.g. CA, TX) and country codes (e.g. USA).
 * Example: "100 training only street, fresno, ca, usa" -> "100 Training Only Street, Fresno, CA, USA"
 */
export function formatAddress(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  // Preserve GPS / Lat coordinate fallbacks intact
  if (/^(GPS|Lat):/i.test(trimmed)) {
    return trimmed;
  }

  return trimmed
    .split(",")
    .map((seg) => formatSegment(seg))
    .filter(Boolean)
    .join(", ");
}

export function formatCity(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/).map(formatWord).join(" ");
}

export function formatState(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase();
  if (US_CA_STATE_CODES.has(upper) || trimmed.length <= 2) {
    return upper;
  }
  return trimmed.split(/\s+/).map(formatWord).join(" ");
}

export function formatCountry(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase();
  if (UPPERCASE_WORDS.has(upper)) {
    return upper;
  }
  return trimmed.split(/\s+/).map(formatWord).join(" ");
}

export function composeFormattedAddress(parts: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
}): string {
  return [
    formatAddress(parts.address),
    formatCity(parts.city),
    formatState(parts.state),
    formatCountry(parts.country),
  ]
    .filter(Boolean)
    .join(", ");
}
