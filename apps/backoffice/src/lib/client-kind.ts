import { createContext } from "react";

/**
 * Trust beside Individual and Entity (27 Dec 2026, the user: "make trust also as an option to create new client same as
 * it is for enity"): an entity in every step, with a mark that only changes what it is called. Read by cast until the
 * API client is next generated.
 */
export function isTrust(one: object | null | undefined): boolean {
  const given = one as { trust?: boolean | null; clientType?: string | null } | null | undefined;
  return given?.trust === true || given?.clientType === "TRUST";
}

/** What kind of client a prospect or client is, as every list and heading says it. */
export function kindOfClient(one: { clientType: string }): "Individual" | "Entity" | "Trust" {
  if (isTrust(one)) return "Trust";
  return one.clientType === "ENTITY" ? "Entity" : "Individual";
}

/** What the stakeholder screens call the client the people belong to: "the entity", or "the trust". */
export const OwnedWord = createContext<"entity" | "trust">("entity");
