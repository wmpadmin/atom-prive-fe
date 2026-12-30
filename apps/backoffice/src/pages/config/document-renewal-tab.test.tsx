import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { documentRenewalKey } from "../kyc/document-renewals";
import { DocumentRenewalTab } from "./document-renewal-tab";

describe("how often documents are asked again, by model (30 Dec 2026)", () => {
  it("has a row and a choice for each model and for no model, with how many clients are on it", () => {
    const client = new QueryClient();
    client.setQueryData(documentRenewalKey, { models: [
      { model: "CONSERVATIVE", howOften: "ONCE_IN_2_YEARS", clients: 13 }, { model: "BALANCED", howOften: "THREE_TIMES_A_YEAR", clients: 3 },
      { model: "AGGRESSIVE", howOften: "ONCE_A_YEAR", clients: 8 }, { model: "NO_MODEL", howOften: "EVERY_QUARTER", clients: 14 },
    ] });
    const page = renderToStaticMarkup(<QueryClientProvider client={client}><DocumentRenewalTab /></QueryClientProvider>);
    for (const text of ["Conservative", ">Low<", "Balanced", ">Medium<", "Aggressive", ">High<", "No model yet", ">13<", ">14<",
      "How often for Conservative", "How often for No model yet", "Twice a year"]) {
      expect(page).toContain(text);
    }
  });
});
