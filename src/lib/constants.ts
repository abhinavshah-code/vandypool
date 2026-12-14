export const CLASS_YEARS = [
  { value: "freshman", label: "Freshman" },
  { value: "sophomore", label: "Sophomore" },
  { value: "junior", label: "Junior" },
  { value: "senior", label: "Senior" },
  { value: "grad", label: "Grad / professional" },
] as const;

export const GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "nonbinary", label: "Non-binary" },
  { value: "undisclosed", label: "Prefer not to say" },
] as const;

export type ClassYear = (typeof CLASS_YEARS)[number]["value"];
export type Gender = (typeof GENDERS)[number]["value"];

export function isVanderbiltEmail(email: string) {
  return /^[^@\s]+@vanderbilt\.edu$/i.test(email.trim());
}

/** Turns "(615) 555-0123" or "615.555.0123" into "+16155550123". Returns null if it isn't a US number. */
export function normalizePhone(input: string) {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return digits.length === 10 ? `+1${digits}` : null;
}

export function formatPhone(e164: string) {
  const d = e164.replace(/^\+1/, "");
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export const PAY_METHODS = [
  { value: "venmo", label: "Venmo", placeholder: "Jordan-Kim", hint: "Your Venmo username" },
  { value: "zelle", label: "Zelle", placeholder: "(615) 555-0123 or you@email.com", hint: "The phone or email your Zelle uses" },
  { value: "cashapp", label: "Cash App", placeholder: "JordanKim", hint: "Your $cashtag" },
] as const;
export type PayMethod = (typeof PAY_METHODS)[number]["value"];

/** Cleans up a payment handle, or returns null if it doesn't look right. */
export function normalizePayHandle(method: string, input: string): string | null {
  const v = input.trim();
  if (method === "venmo") {
    const h = v.replace(/^@/, "");
    return /^[A-Za-z0-9_-]{5,30}$/.test(h) ? h : null;
  }
  if (method === "cashapp") {
    const h = v.replace(/^\$/, "");
    return /^[A-Za-z][A-Za-z0-9]{0,19}$/.test(h) ? h : null;
  }
  if (method === "zelle") {
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return v.toLowerCase();
    return normalizePhone(v);
  }
  return null;
}
