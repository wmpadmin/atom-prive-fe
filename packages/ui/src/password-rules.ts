/**
 * The firm's password rule, the same as StrongPassword.java on the server: at least 8 characters of any kind, with
 * a capital letter, a small letter, a number and a symbol among them (29 Dec 2026).
 */
export const passwordRules = [
  { label: "At least 8 characters", isMet: (password: string) => [...password].length >= 8 },
  { label: "One capital letter (A–Z)", isMet: (password: string) => /\p{Lu}/u.test(password) },
  { label: "One small letter (a–z)", isMet: (password: string) => /\p{Ll}/u.test(password) },
  { label: "One number (0–9)", isMet: (password: string) => /\p{Nd}/u.test(password) },
  { label: "One symbol, such as @ # ! $", isMet: (password: string) => /[^\p{L}\p{Nd}\s]/u.test(password) },
];

export function isStrongPassword(password: string) {
  return passwordRules.every((rule) => rule.isMet(password));
}
