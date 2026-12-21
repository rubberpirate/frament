const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// 7+ digits with common separators, optionally starting with "+"; avoids masking short numbers like counts or years.
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;

/** Replaces emails and phone numbers in strings, recursively, before values reach logs, traces or audit rows. */
export function maskPii<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(EMAIL, "[email]").replace(PHONE, "[phone]") as T;
  }
  if (Array.isArray(value)) return value.map(maskPii) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskPii(v)])) as T;
  }
  return value;
}
