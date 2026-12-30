import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { ClientRenewal } from "./document-renewals";
import { DueAgainTab } from "./due-again-tab";
import type { FreshCopy } from "./fresh-copies";

const client = (clientName: string, more: Partial<ClientRenewal> = {}): ClientRenewal => ({
  customerId: clientName, clientName, clientCode: "C1", clientType: "INDIVIDUAL", model: "AGGRESSIVE", howOften: "ONCE_A_YEAR",
  lastApproved: "2025-01-05", dueOn: "2026-01-05", due: "OVERDUE", rms: ["Priya"], operations: ["Clara"], reminded: ["2025-12-06", "2026-01-05"], ...more,
});
const paper: FreshCopy = {
  customerId: "p", clientName: "Paper Client", clientCode: "C9", clientType: "INDIVIDUAL", paperId: "x", paper: "Bank statement",
  frequency: "QUARTERLY", lastApproved: "2025-01-01", dueOn: "2025-04-01", due: "OVERDUE", rms: [], operations: ["Dan"], reminded: [],
};

const shown = (props: Parameters<typeof DueAgainTab>[0]) =>
  renderToStaticMarkup(<MemoryRouter><DueAgainTab {...props} /></MemoryRouter>);

describe("the Due again tab, a line for each client (30 Dec 2026)", () => {
  it("names the model with how high it is, how often, and who looks after the client", () => {
    const page = shown({ papers: [], clients: [client("Anjali"), client("Meera", { model: "NO_MODEL", howOften: "ONCE_IN_2_YEARS" })] });
    for (const text of ["Aggressive", ">High<", "Once a year", "No model yet", "Once in 2 years", "Priya", "Clara", "6 Dec 2025", "5 Jan 2026"]) {
      expect(page).toContain(text);
    }
    expect(page).toContain('href="/kyc/Anjali"');
    expect(page.match(/<tr/g)).toHaveLength(3);
  });

  it("keeps a paper Compliance ask for on its own, named under its client, in order of the date", () => {
    const page = shown({ papers: [paper], clients: [client("Anjali")] });
    expect(page).toContain("Bank statement");
    expect(page).toContain("Every quarter");
    expect(page.indexOf("Paper Client")).toBeLessThan(page.indexOf("Anjali"));
  });

  it("says nothing is due only once both lists are read", () => {
    expect(shown({ papers: [], clients: [] })).toContain("Nothing is due again in the next 30 days.");
    expect(shown({ papers: [], clients: undefined })).toContain("Reading what is due again");
    const half = shown({ papers: undefined, clients: [client("Anjali")], failed: "Something went wrong." });
    expect(half).toContain("Something went wrong.");
    expect(half).toContain("Anjali");
    expect(shown({ papers: [], clients: undefined, failed: "Something went wrong." })).not.toContain("Nothing is due");
  });
});
