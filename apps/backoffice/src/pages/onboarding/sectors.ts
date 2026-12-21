import type { Offered } from "../../components/suggest-input";

/**
 * What the Sector / Industry box of Professional details offers (19 Dec 2026, the user: "can we have dropdown here?").
 * Offered, not enforced: a sector that is not here is typed in, and one typed before this list was made stays as it is.
 *
 * <p>Not the risk questionnaire's excludable sectors, which name what a client will not invest in.
 */
export const SECTORS: Offered[] = [
  "Agriculture",
  "Automotive",
  "Aviation",
  "Banking and finance",
  "Construction",
  "Consulting and professional services",
  "Education",
  "Energy, oil and gas",
  "Food and beverage",
  "Government and public sector",
  "Healthcare",
  "Hospitality and tourism",
  "Information technology",
  "Insurance",
  "Jewellery and precious metals",
  "Legal services",
  "Logistics and transport",
  "Manufacturing",
  "Media and entertainment",
  "Mining and metals",
  "Pharmaceuticals",
  "Real estate",
  "Retail and e-commerce",
  "Telecommunications",
  "Textiles and apparel",
  "Trading, import and export",
  "Utilities",
].map((value) => ({ value }));
