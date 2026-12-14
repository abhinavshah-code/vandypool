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
