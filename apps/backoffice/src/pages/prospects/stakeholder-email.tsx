import { http } from "@atomprive/api-client";
import type { PartiesView } from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, TextInput } from "@atomprive/ui";
import { useState, type FormEvent } from "react";
import { noErrors, toFormErrors } from "../../lib/api-errors";
import type { TrustPortalPerson } from "./trust-portal";

/** Somebody around a trust whose email is put right: a stakeholder, or a company trustee's director. */
export type EmailOf = { id: string; fullName: string; email: string };

/** Until their login is sent: from then on they sign in with that email. Nobody while the logins aren't read yet. */
export const emailOpen = (id: string | null, people: TrustPortalPerson[] | undefined) =>
  id !== null && people !== undefined && !people.some((one) => one.id === id && one.login !== null);

/** The one thing about a stakeholder the RM and the Admin still change once a trust's agreement is signed (29 Dec 2026). */
export function StakeholderEmailDialog({ prospectId, of, onSaved, onClose }: {
  prospectId: string;
  of: EmailOf;
  onSaved: (view: PartiesView) => void;
  onClose: () => void;
}) {
  const [email, setEmail] = useState(of.email);
  const [errors, setErrors] = useState(noErrors);
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors(noErrors);
    try {
      onSaved(await http<PartiesView>(`/api/backoffice/prospects/${prospectId}/parties/${of.id}/email`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      }));
      onClose();
    } catch (caught) {
      setErrors(toFormErrors(caught));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`${of.fullName}'s email`}>
      <form noValidate onSubmit={(event) => void save(event)} className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="stakeholder-email" label="Email" required error={errors.fields.email}>
          <TextInput id="stakeholder-email" type="email" value={email} aria-invalid={Boolean(errors.fields.email) || undefined}
            onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
