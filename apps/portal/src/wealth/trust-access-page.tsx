import { Alert, Button, Dialog } from "@atomprive/ui";
import { useState } from "react";
import { writeMoment } from "../lib/display";
import { initialsOf } from "../lib/money";
import { consentsWaiting, useSignConsent, useTrustAccess, type TrustAccess, type TrustPerson } from "../lib/trusts";
import { NOT_SIGNED, SignatureChoice, signatureOf } from "./signature-choice";

const MAY = {
  ACT: ["Can approve and sign", "bg-access-full-soft text-access-full-ink"],
  LOOK: ["Can look", "bg-access-view-soft text-access-view-ink"],
  LOOK_WITH_CONSENT: ["Can look", "bg-access-view-soft text-access-view-ink"],
} as const;

function Pill({ tone, children }: { tone: string; children: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${tone}`}>{children}</span>;
}

/**
 * Trust access (29 Dec 2026, from the clickable mockup): who may open the trust on the portal, and each beneficiary's
 * consent, which one signatory signs and any signatory takes back.
 */
export function TrustAccessPage() {
  const access = useTrustAccess();
  const [signing, setSigning] = useState<TrustPerson>();
  const [done, setDone] = useState<string>();
  const open = (person: TrustPerson) => {
    setDone(undefined);
    setSigning(person);
  };
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[1.625rem] font-bold text-balance text-ink">Trust access</h1>
      </header>
      <div role="status" className="empty:hidden">{done && <Alert tone="success">{done}</Alert>}</div>
      {access.isError ? (
        <Alert tone="danger">{access.error.message}</Alert>
      ) : !access.data ? (
        <div className="h-60 animate-pulse rounded-2xl bg-white/60" />
      ) : (
        <>
          {consentsWaiting(access.data).map((one) => (
            <div key={one.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-600/40 bg-primary-50 px-5 py-4">
              <p className="text-sm text-ink">Atom Privé asked for consent for <b>{one.name}</b></p>
              <Button size="sm" onClick={() => open(one)}>Read and sign</Button>
            </div>
          ))}
          <section className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                  {["Name", "Role", "On the portal", "Consent"].map((heading) => <th key={heading} scope="col" className="px-5 py-3">{heading}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {access.data.people.map((one) => (
                  <tr key={one.id}>
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3 font-semibold text-ink">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">{initialsOf(one.name)}</span>
                        {one.name}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-ink-soft">{one.role}</td>
                    <td className="px-5 py-3">
                      {one.may ? <Pill tone={MAY[one.may][1]}>{MAY[one.may][0]}</Pill> : <Pill tone="bg-canvas text-ink-muted">No access</Pill>}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {one.needsConsent && <Consent person={one} canSign={access.data.canSign} onSign={() => open(one)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {signing?.paper && (
            <ConsentDialog key={signing.id} access={access.data} person={signing} paper={signing.paper} onClose={() => setSigning(undefined)}
              onSigned={(said) => { setSigning(undefined); setDone(said); }} />
          )}
        </>
      )}
    </div>
  );
}

function Consent({ person, canSign, onSign }: { person: TrustPerson; canSign: boolean; onSign: () => void }) {
  const { consent } = person;
  if (consent?.state === "ASKED") {
    return <Pill tone="bg-amber-50 text-amber-800">{canSign ? "Waiting for you" : "Waiting for a signatory"}</Pill>;
  }
  if (!consent) return canSign ? <Button size="sm" onClick={onSign}>Give consent</Button> : null;
  return (
    <span className="flex items-center gap-4">
      <span className="font-semibold text-ink">
        Signed by {consent.signedBy}
        {consent.signedAt && <span className="block text-xs font-normal text-ink-muted">{writeMoment(consent.signedAt)}</span>}
      </span>
      {canSign && <button type="button" onClick={onSign} className="text-sm font-semibold text-red-700 hover:underline">Withdraw</button>}
    </span>
  );
}

/** The wording, a signature and one tick; the same for giving a consent and for taking it back. */
function ConsentDialog({ access, person, paper, onClose, onSigned }: {
  access: TrustAccess;
  person: TrustPerson;
  paper: NonNullable<TrustPerson["paper"]>;
  onClose: () => void;
  onSigned: (said: string) => void;
}) {
  const giving = person.consent?.state !== "SIGNED";
  const [made, setMade] = useState(NOT_SIGNED);
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const sign = useSignConsent(person, giving ? "consent" : "withdraw",
    () => onSigned(giving ? `Consent signed. ${person.name} can look at the trust.` : `Consent withdrawn. ${person.name} sees nothing now.`));
  const signature = signatureOf(made);

  return (
    <Dialog open title={giving ? "Give consent" : "Withdraw consent"} onClose={onClose}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (signature && agreed) sign.mutate({ signatureKind: made.how, signature, agreed });
        }}
      >
        <section className="rounded-xl border border-line bg-canvas p-4 text-sm text-ink">
          {paper.draft && <p className="mb-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">Draft wording</p>}
          <p>{paper.text}</p>
          {paper.terms.length > 0 && (
            <dl className="mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
              {paper.terms.map((one) => (
                <div key={one.name} className="contents">
                  <dt className="text-ink-muted">{one.name}</dt>
                  <dd className="font-semibold">{one.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
        <div>
          <SignatureChoice made={made} onChange={setMade} disabled={sign.isPending}
            error={tried && !signature ? (made.how === "TYPED" ? "Type your full name" : "Draw your signature") : undefined} />
        </div>
        <div>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input type="checkbox" checked={agreed} aria-invalid={tried && !agreed ? true : undefined}
              onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 size-4 accent-primary-600" />
            I sign for {access.signsFor}
          </label>
          {tried && !agreed && <p className="mt-1 text-xs text-red-600">Tick this to sign</p>}
        </div>
        {sign.isError && <Alert tone="danger">{sign.error.message}</Alert>}
        <div className="flex justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose} disabled={sign.isPending}>Cancel</Button>
          <Button type="submit" variant={giving ? "primary" : "danger"} disabled={sign.isPending}>
            {sign.isPending ? "Signing…" : giving ? "Sign consent" : "Sign and withdraw"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
