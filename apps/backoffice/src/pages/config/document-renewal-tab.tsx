import { ApiError } from "@atomprive/api-client";
import { Alert, SelectInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  MODEL_GROUP,
  RENEWAL_OFTEN,
  changeDocumentRenewal,
  documentRenewalKey,
  useDocumentRenewal,
  type ModelGroup,
  type RenewalOften,
} from "../kyc/document-renewals";

/**
 * How often a client's documents are asked for again, by the model the client is on (30 Dec 2026, the user: "this types
 * of reminder can be setup by admin"). Each choice is saved as it is picked, and every client on that model is due by it.
 */
export function DocumentRenewalTab() {
  const queryClient = useQueryClient();
  const settings = useDocumentRenewal();
  const [saving, setSaving] = useState<ModelGroup>();
  const [problem, setProblem] = useState<string>();

  async function choose(model: ModelGroup, howOften: RenewalOften) {
    setSaving(model);
    setProblem(undefined);
    try {
      queryClient.setQueryData(documentRenewalKey, await changeDocumentRenewal(model, howOften));
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "The choice couldn't be saved. Try again.");
    } finally {
      setSaving(undefined);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-white" aria-labelledby="document-renewal-title">
      <h2 id="document-renewal-title" className="px-5 pt-5 text-sm font-bold">How often a client&apos;s documents are asked again</h2>
      {(problem ?? settings.error) && (
        <div className="px-5 pt-4"><Alert tone="danger">{problem ?? settings.error?.message}</Alert></div>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="py-3 pr-4 pl-5">Client&apos;s model</th>
              <th scope="col" className="px-4 py-3">Clients</th>
              <th scope="col" className="py-3 pr-5 pl-4">How often</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {settings.isPending && (
              <tr><td colSpan={3} className="px-5 py-10 text-center text-ink-muted">Loading…</td></tr>
            )}
            {settings.data?.models.map((one) => {
              const { name, level, tone } = MODEL_GROUP[one.model];
              return (
                <tr key={one.model}>
                  <td className="py-3 pr-4 pl-5 font-semibold whitespace-nowrap">
                    {name}
                    {level && <span className={cn("ml-2.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold", tone)}>{level}</span>}
                  </td>
                  <td className="px-4 py-3">{one.clients}</td>
                  <td className="py-3 pr-5 pl-4">
                    <SelectInput aria-label={`How often for ${name}`} value={one.howOften} disabled={saving !== undefined} className="w-56"
                      onChange={(event) => void choose(one.model, event.target.value as RenewalOften)}>
                      {Object.entries(RENEWAL_OFTEN).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </SelectInput>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
