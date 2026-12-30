import { getListStakeholderChoicesQueryKey, type StakeholderChoice } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { choicesFor, PickedDialog } from "./picked-stakeholders";
import { FIRST_ROLES, personPicked, type TrustPerson } from "./trust-roles";

const choice = (fullName: string, code: string, more: Partial<StakeholderChoice> = {}): StakeholderChoice =>
  ({ clientId: code, prospectId: null, fullName, code, company: false, directors: [], ...more });
const CHOICES = [choice("Meera Iyer", "C1014"), choice("Rohan Mehta", "C1097"),
  choice("Falcon Holdings", "P-0051", { clientId: null, prospectId: "p1", company: true, directors: ["Samir Walk"] })];

const names = (sought: string) => choicesFor(CHOICES, sought).map((group) => [group.title, ...group.people.map((one) => one.fullName)]);

function shown(picks: TrustPerson[], adding = true) {
  const client = new QueryClient();
  client.setQueryData(getListStakeholderChoicesQueryKey(), CHOICES);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PickedDialog picks={picks} onPicks={() => {}} from={adding ? { already: [], onNew: () => {} } : undefined} roles={FIRST_ROLES}
        onSave={async () => {}} onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("a trust's stakeholders picked from the list (30 Dec 2026)", () => {
  it("finds by name or ID, the clients apart from the prospective clients", () => {
    expect(names("")).toEqual([["Clients", "Meera Iyer", "Rohan Mehta"], ["Prospective clients · World-Check approved", "Falcon Holdings"]]);
    expect(names("c1097")).toEqual([["Clients", "Rohan Mehta"]]);
    expect(names("holdings p-0051")).toEqual([["Prospective clients · World-Check approved", "Falcon Holdings"]]);
    expect(names("nobody")).toEqual([]);
  });

  it("asks each one's role, and which of a company trustee's directors sign", () => {
    const meera = personPicked(CHOICES[0]!);
    const falcon = { ...personPicked(CHOICES[2]!), roles: ["TRUSTEE"] };
    const page = shown([meera, falcon]);
    expect(page).toContain("Role in trust of Meera Iyer");
    expect(page).toContain("Samir Walk: Signatory");
    expect(page).toContain("Add 2 stakeholders");
    expect(page).toContain("Not in the list? Add a new person");
    expect(shown([{ ...falcon, roles: [] }])).not.toContain("Samir Walk");
  });

  it("changes only the roles of somebody already added", () => {
    const page = shown([{ ...personPicked(CHOICES[0]!), roles: ["SETTLOR"] }], false);
    expect(page).toContain("Edit stakeholder");
    expect(page).toContain("Save changes");
    expect(page).not.toContain("Not in the list?");
    expect(page).not.toContain("Take off");
  });
});
