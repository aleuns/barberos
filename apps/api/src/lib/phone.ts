export function normalizePhone(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D+/g, '');
  return digits.length >= 6 ? digits : null;
}