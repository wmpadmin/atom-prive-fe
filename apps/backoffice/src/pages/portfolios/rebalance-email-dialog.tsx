import type { ManagerToEmail } from "@atomprive/api-client/backoffice";
import { Button, Dialog, Field, SelectInput, TextArea, TextInput } from "@atomprive/ui";
import { Check, Copy, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate } from "../../lib/labels";
import { Segments } from "../client-workspace/client-review-parts";
import { emailText, hasAlert, managerFor, type Checked, type Outside, type RebalanceEmail } from "./rebalance-lines";

/** The email a client's recommendations make (29 Dec 2026, the user's card), to be copied: the platform sends nothing from here. */
export function RebalanceEmailDialog({ clientName, currency, model, lines, outside, email, managers = [], from, onChange, onClose }: {
  clientName: string;
  currency: string;
  model: string;
  lines: Checked[];
  outside: Outside[];
  email: RebalanceEmail;
  /** The client's relationship managers, one of whom an internal email goes to. */
  managers?: ManagerToEmail[];
  /** Whoever is signed in, whose name the email ends with. */
  from: string;
  onChange: (email: RebalanceEmail) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  // Once the dialog has opened, which puts the cursor on its close button.
  useEffect(() => document.getElementById("rebalance-to")?.focus(), []);
  const who = email.audience;
  const alerts = lines.filter(hasAlert).length;
  const ready = lines.length - (email.withoutAlerts ? alerts : 0);
  const manager = who === "INTERNAL" ? managerFor(email, managers) : null;
  const to = (manager?.email ?? email.to[who]).trim();
  // The greeting follows whoever is picked, unless it has been written over.
  const pick = (next: ManagerToEmail) => onChange({
    ...email, to: { ...email.to, INTERNAL: next.email },
    greeting: { ...email.greeting, INTERNAL: ["", manager?.name].includes(email.greeting.INTERNAL.trim()) ? next.name : email.greeting.INTERNAL },
  });
  const set = (part: "to" | "cc" | "greeting", value: string) => onChange({ ...email, [part]: { ...email[part], [who]: value } });
  const subject = `Recommendation · ${clientName} · ${formatDate(new Date().toISOString())}`;

  if (text != null) {
    const copy = () => void navigator.clipboard.writeText(`${subject}\n\n${text}`)
      .then(() => { setCopied(true); setWrong(null); }, () => setWrong("The email couldn't be copied. Select the text and copy it."));
    return (
      <Dialog open size="lg" title={subject} onClose={onClose}
        description={[who === "INTERNAL" ? "Internal email" : "Client email", to && `To ${to}`, email.cc[who].trim() && `CC ${email.cc[who].trim()}`].filter(Boolean).join(" · ")}
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setText(null); setCopied(false); setWrong(null); }}>Back</Button>
            <Button onClick={copy}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? "Copied" : "Copy email"}</Button>
          </div>
        )}>
        <Field id="rebalance-email" label="Email" error={wrong ?? undefined}>
          <TextArea id="rebalance-email" rows={15} value={text} onChange={(event) => { setText(event.target.value); setCopied(false); }} />
        </Field>
      </Dialog>
    );
  }

  return (
    <Dialog open size="lg" title="Recommendation email" description={`${clientName} · ${model}`} onClose={onClose}
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <b>{ready}</b> {ready === 1 ? "recommendation" : "recommendations"} ready
            {email.withoutAlerts && alerts > 0 && ` · ${alerts} with an alert left out`}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Add another</Button>
            <Button disabled={ready === 0} onClick={() => setText(emailText({ client: clientName, currency, model, lines, outside, email, from }))}>
              <Mail aria-hidden="true" />
              Generate email
            </Button>
          </div>
        </div>
      )}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <Segments label="Who the email is for" options={[["CLIENT", "To client"], ["INTERNAL", "Internal (RM / IC)"]] as const} value={who} onPick={(audience) => onChange({ ...email, audience })} />
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" className="size-4 rounded border-line text-primary-600" checked={email.withoutAlerts} onChange={(event) => onChange({ ...email, withoutAlerts: event.target.checked })} />
          Leave lines with an alert out of the email
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="rebalance-to" label="To">
          {manager ? (
            <SelectInput id="rebalance-to" value={manager.id} onChange={(event) => pick(managers.find((one) => one.id === event.target.value) ?? manager)}>
              {managers.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
            </SelectInput>
          ) : (
            <TextInput id="rebalance-to" type="email" autoComplete="off" placeholder={who === "CLIENT" ? "Client email" : "RM email"} value={email.to[who]} onChange={(event) => set("to", event.target.value)} />
          )}
        </Field>
        <Field id="rebalance-cc" label="CC">
          <TextInput id="rebalance-cc" autoComplete="off" placeholder="Investment desk" value={email.cc[who]} onChange={(event) => set("cc", event.target.value)} />
        </Field>
        <Field id="rebalance-greeting" label="Greeting">
          <TextInput id="rebalance-greeting" autoComplete="off" maxLength={200} value={email.greeting[who]} onChange={(event) => set("greeting", event.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
