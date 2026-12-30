import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { DocumentsDueAlert } from "./documents-due-alert";

const line = (n: number, due = "DUE_SOON") => ({ customerId: `id${n}`, clientName: `Client ${n}`, clientCode: `C100${n}`, clientType: "INDIVIDUAL",
  model: "BALANCED", howOften: "ONCE_A_YEAR", lastApproved: "2025-01-05", dueOn: "2026-01-05", due, rms: [], operations: [], reminded: [] });

function shown(lines?: unknown[]) {
  const client = new QueryClient();
  if (lines) client.setQueryData(["/api/backoffice/dashboard/documents-due"], lines);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}><MemoryRouter><DocumentsDueAlert /></MemoryRouter></QueryClientProvider>,
  );
}

describe("client documents due again, across the top of a dashboard (30 Dec 2026)", () => {
  it("draws nothing when none are due, or before the list is read", () => {
    expect(shown([])).toBe("");
    expect(shown()).toBe("");
  });

  it("names each client with the date, the days and a way to open their file", () => {
    const page = shown([line(1, "OVERDUE"), line(2)]);
    expect(page).toContain("Client documents due again (2)");
    expect(page).toContain("C1001");
    expect(page).toContain("Due 5 Jan 2026");
    expect(page).toContain('href="/kyc/id1?from=dashboard"');
    expect(page).not.toContain("Show all");
  });

  it("shows the five soonest, and the rest when asked", () => {
    const page = shown([1, 2, 3, 4, 5, 6, 7].map((n) => line(n)));
    expect(page).toContain("Client documents due again (7)");
    expect(page).toContain("Show all 7");
    expect(page).toContain("Client 5");
    expect(page).not.toContain("Client 6");
  });
});
