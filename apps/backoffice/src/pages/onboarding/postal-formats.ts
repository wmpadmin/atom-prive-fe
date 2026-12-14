/**
 * The shape of a postal code, by country (13 Dec 2026, the user: "put validation on postal zip code or either it should
 * come directly from the city they choose", then "Lookup + format check" on the Self-Certification Form and Onboard
 * details). A country not listed is not checked. Where the post office mostly delivers to boxes (the Gulf) a P.O. box
 * is taken too; the UAE and Qatar have no postal codes at all, so they are not listed and anything is taken.
 *
 * <p>The server reads the same table (`PostalCodes.java` beside `OnboardingReview.java`): change both together.
 */
interface PostalFormat {
  pattern: RegExp;
  /** What the code is, as the message says it: "a 6-digit PIN code". */
  say: string;
  example: string;
  /** A P.O. box is taken in place of the code. */
  poBox?: boolean;
}

const digits = (count: number, name = "postal code") => `a ${count}-digit ${name}`;

export const POSTAL_FORMATS: Readonly<Record<string, PostalFormat>> = {
  IN: { pattern: /^[1-9]\d{5}$/, say: digits(6, "PIN code"), example: "110001" },
  US: { pattern: /^\d{5}(-\d{4})?$/, say: "a 5-digit ZIP code, or ZIP+4", example: "10001 or 10001-1234" },
  GB: { pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/, say: "a UK postcode", example: "SW1A 1AA" },
  CA: { pattern: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/, say: "a Canadian postal code", example: "K1A 0B1" },
  AU: { pattern: /^\d{4}$/, say: digits(4), example: "2000" },
  NZ: { pattern: /^\d{4}$/, say: digits(4), example: "1010" },
  SG: { pattern: /^\d{6}$/, say: digits(6), example: "018956" },
  MY: { pattern: /^\d{5}$/, say: digits(5), example: "50450" },
  TH: { pattern: /^\d{5}$/, say: digits(5), example: "10110" },
  ID: { pattern: /^\d{5}$/, say: digits(5), example: "10110" },
  PH: { pattern: /^\d{4}$/, say: digits(4), example: "1000" },
  VN: { pattern: /^\d{6}$/, say: digits(6), example: "100000" },
  CN: { pattern: /^\d{6}$/, say: digits(6), example: "100000" },
  JP: { pattern: /^\d{3}-?\d{4}$/, say: "a Japanese postal code", example: "100-0001" },
  KR: { pattern: /^\d{5}$/, say: digits(5), example: "03187" },
  PK: { pattern: /^\d{5}$/, say: digits(5), example: "44000" },
  BD: { pattern: /^\d{4}$/, say: digits(4), example: "1000" },
  LK: { pattern: /^\d{5}$/, say: digits(5), example: "00100" },
  NP: { pattern: /^\d{5}$/, say: digits(5), example: "44600" },
  SA: { pattern: /^\d{5}(-\d{4})?$/, say: digits(5), example: "11564", poBox: true },
  KW: { pattern: /^\d{5}$/, say: digits(5), example: "13001", poBox: true },
  BH: { pattern: /^\d{3,4}$/, say: "a 3- or 4-digit postal code", example: "317", poBox: true },
  OM: { pattern: /^\d{3}$/, say: digits(3), example: "112", poBox: true },
  IL: { pattern: /^\d{7}$/, say: digits(7), example: "6100000" },
  TR: { pattern: /^\d{5}$/, say: digits(5), example: "34000" },
  EG: { pattern: /^\d{5}$/, say: digits(5), example: "11511" },
  ZA: { pattern: /^\d{4}$/, say: digits(4), example: "8001" },
  KE: { pattern: /^\d{5}$/, say: digits(5), example: "00100" },
  NG: { pattern: /^\d{6}$/, say: digits(6), example: "100001" },
  DE: { pattern: /^\d{5}$/, say: digits(5), example: "10115" },
  FR: { pattern: /^\d{5}$/, say: digits(5), example: "75001" },
  IT: { pattern: /^\d{5}$/, say: digits(5), example: "00118" },
  ES: { pattern: /^\d{5}$/, say: digits(5), example: "28001" },
  PT: { pattern: /^\d{4}-\d{3}$/, say: "a Portuguese postal code", example: "1000-001" },
  NL: { pattern: /^\d{4} ?[A-Z]{2}$/, say: "a Dutch postcode", example: "1012 AB" },
  BE: { pattern: /^\d{4}$/, say: digits(4), example: "1000" },
  LU: { pattern: /^\d{4}$/, say: digits(4), example: "1009" },
  CH: { pattern: /^\d{4}$/, say: digits(4), example: "8001" },
  AT: { pattern: /^\d{4}$/, say: digits(4), example: "1010" },
  DK: { pattern: /^\d{4}$/, say: digits(4), example: "1050" },
  NO: { pattern: /^\d{4}$/, say: digits(4), example: "0150" },
  SE: { pattern: /^\d{3} ?\d{2}$/, say: "a Swedish postal code", example: "111 22" },
  FI: { pattern: /^\d{5}$/, say: digits(5), example: "00100" },
  IE: { pattern: /^[A-Z]\d[\dW] ?[A-Z\d]{4}$/, say: "an Eircode", example: "D02 X285" },
  RU: { pattern: /^\d{6}$/, say: digits(6), example: "101000" },
  BR: { pattern: /^\d{5}-?\d{3}$/, say: "a Brazilian CEP", example: "01001-000" },
  MX: { pattern: /^\d{5}$/, say: digits(5), example: "06000" },
};

const PO_BOX = /^(P\.? ?O\.? ?)?BOX\.? ?\d+$|^P\.? ?O\.? ?B\.? ?\d+$/;

/**
 * What is wrong with a postal code for its country, or null: nothing typed, a country not listed and a code of the
 * right shape are all fine. Spaces at the ends and doubled spaces are not held against it, nor small letters.
 */
export function postalCodeProblem(country: string | null | undefined, code: string | null | undefined): string | null {
  const format = country ? POSTAL_FORMATS[country] : undefined;
  const typed = (code ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  if (!format || typed === "") return null;
  if (format.pattern.test(typed) || (format.poBox && PO_BOX.test(typed))) return null;
  return `Enter ${format.say}${format.poBox ? " or a P.O. box" : ""}, such as ${format.example}.`;
}
