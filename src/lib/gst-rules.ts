export const VALID_GST_RATES = [2.5, 9] as const;

export const TOLERANCE_PASS = 1;
export const TOLERANCE_WARN = 5;

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const FSSAI_REGEX = /^[0-9]{14}$/;

// Valid Indian state codes for GSTIN (01-38)
const VALID_STATE_CODES = new Set(
  Array.from({ length: 38 }, (_, i) =>
    String(i + 1).padStart(2, "0")
  )
);

export function isValidGstRate(rate: number): boolean {
  return VALID_GST_RATES.includes(rate as 2.5 | 9);
}

export function isValidGstinFormat(gstin: string): boolean {
  if (!GSTIN_REGEX.test(gstin)) return false;
  const stateCode = gstin.substring(0, 2);
  return VALID_STATE_CODES.has(stateCode);
}

export function isValidFssai(fssai: string): boolean {
  return FSSAI_REGEX.test(fssai);
}
