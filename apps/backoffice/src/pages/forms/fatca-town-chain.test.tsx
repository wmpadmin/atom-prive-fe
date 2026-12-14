import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toFatcaCrs } from "./fatca-crs";
import { toFatcaCrsIndividual } from "./fatca-crs-individual";
import { TownChain, type TownChainValue } from "./fatca-town-chain";

/** Point 7 of 13 Dec 2026: the FATCA/CRS addresses offer the country's states, the state's towns, the town's codes. */
describe("a FATCA/CRS address's town chain", () => {
  const drawn = (value: TownChainValue, optional = false) => renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <TownChain ids={{ country: "a.country", state: "a.state", town: "a.town", postalCode: "a.postalCode" }}
        labels={{ town: "Town/City", postalCode: "Postal/ Zip Code" }} value={value} onChange={() => {}}
        field={() => ({ onBlur: () => {} })} optional={optional} />
    </QueryClientProvider>);

  it("asks country, then state, then town, then postal code, and never insists on the state", () => {
    const html = drawn({ country: "IN", state: "", town: "", postalCode: "" });
    const at = (label: string) => html.indexOf(`>${label}<`);
    expect(at("Country")).toBeGreaterThan(-1);
    expect(at("Country")).toBeLessThan(at("State/Province"));
    expect(at("State/Province")).toBeLessThan(at("Town/City"));
    expect(at("Town/City")).toBeLessThan(at("Postal/ Zip Code"));
    expect(html).toMatch(/<input[^>]*id="a\.town"[^>]*required=""/);
    expect(html).not.toMatch(/<input[^>]*id="a\.state"[^>]*required=""/);
    expect(html).toContain('placeholder="Choose the state first"');
  });

  it("asks nothing of a mailing address left empty", () => {
    expect(drawn({ country: "", state: "", town: "", postalCode: "" }, true)).not.toContain('required=""');
  });

  it("reads a form saved before the state was asked as having none", () => {
    const person = toFatcaCrsIndividual({ holders: [{ holder: { residential: { street: "1 Main St", town: "Noida", country: "IN", postalCode: "201301" } } }] } as never);
    expect(person.holders[0]!.holder.residential.state).toBe("");
    expect(person.holders[0]!.holder.mailing.state).toBe("");
    const entity = toFatcaCrs({ entity: { name: "Acme", town: "Dubai" } } as never);
    expect(entity.entity.state).toBe("");
    expect(entity.entity.mailingState).toBe("");
  });
});
