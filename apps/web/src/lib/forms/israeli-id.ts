/**
 * Israeli ID number (מספר זהות): up to 9 digits, padded with leading zeros, Luhn-style check digit.
 * Safe for client and server.
 */

/** Digits only, padded to 9. Returns "" when the input is not 1-9 digits (spaces and dashes are ignored). */
export function normalizeIsraeliId(value: string): string {
  const digits = value.replace(/[\s-]/g, "");
  if (!/^\d{1,9}$/.test(digits)) return "";
  return digits.padStart(9, "0");
}

export function isValidIsraeliId(value: string): boolean {
  const id = normalizeIsraeliId(value);
  if (!id || /^0+$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let step = Number(id[i]) * ((i % 2) + 1);
    if (step > 9) step -= 9;
    sum += step;
  }
  return sum % 10 === 0;
}
