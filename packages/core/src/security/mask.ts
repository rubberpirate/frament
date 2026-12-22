const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
// 7+ digits with common separators, optionally starting with "+"; avoids masking short numbers like counts or years.
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;

const LEAD_FIELDS: Record<string, string> = {
  email: "[REDACTED:email]",
  phone: "[REDACTED:phone]",
  name: "[REDACTED:name]",
  company: "[REDACTED:company]",
  contact: "[REDACTED:contact]",
};

function maskString(value: string): string {
  return value
    .replace(EMAIL, "[REDACTED:email]")
    .replace(IPV4, "[REDACTED:ip]")
    .replace(PHONE, "[REDACTED:phone]");
}

/**
 * Masks string attributes on an OpenTelemetry span in place.
 * AI SDK 7 stores prompts on `gen_ai.*` keys; Langfuse's mask only covers `langfuse.*`.
 */
export function maskSpanAttributes(attributes: Record<string, unknown>): void {
  for (const key of Object.keys(attributes)) {
    const value = attributes[key];
    if (typeof value === "string") attributes[key] = maskPii(value);
    else if (Array.isArray(value)) {
      attributes[key] = value.map((item) => (typeof item === "string" ? maskPii(item) : item));
    }
  }
}

/** Replaces emails, phones, IPs and known lead fields before values reach logs, traces or audit rows. */
export function maskPii<T>(value: T): T {
  if (typeof value === "string") return maskString(value) as T;
  if (Array.isArray(value)) return value.map(maskPii) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => {
        const token = LEAD_FIELDS[key.toLowerCase()];
        if (token && typeof nested === "string" && nested.length > 0) return [key, token];
        return [key, maskPii(nested)];
      }),
    ) as T;
  }
  return value;
}
