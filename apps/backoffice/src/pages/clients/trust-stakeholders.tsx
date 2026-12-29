import { Chip, TrustParties } from "../prospects/trust-parties";
import { useTrustPortal } from "../prospects/trust-portal";
import { useTrustPeople, type TrustFile } from "./trust-people";

/**
 * A trust client's Stakeholders tab (29 Dec 2026, the user: "Fix Trust findings"), in place of a family it doesn't have:
 * everybody its prospect's own tab lists, read only. A desk that reads no prospects (the portfolio manager, IT) has their
 * names, roles and emails, which is what any desk that opens the client may read of them.
 */
export function TrustStakeholders({ trust }: { trust: TrustFile }) {
  const { listed } = useTrustPeople(trust);
  return (
    <section className="rounded-2xl border border-line bg-white px-6 py-5">
      {listed ? <TrustParties prospectId={trust.prospectId!} mayChange={false} /> : <NamesAndRoles clientId={trust.clientId} />}
    </section>
  );
}

function NamesAndRoles({ clientId }: { clientId: string }) {
  const people = useTrustPortal(clientId);
  if (people.isError) return <p className="text-sm text-red-700">The stakeholders couldn't be loaded.</p>;
  if (!people.data) return <p className="text-sm text-ink-muted">Loading the stakeholders…</p>;
  if (people.data.length === 0) return <p className="text-sm text-ink-muted">Opens once the agreement is signed</p>;
  return (
    <section className="space-y-3">
      <h3 className="text-2xs font-bold tracking-wider text-ink-muted uppercase">Stakeholders</h3>
      <ul className="divide-y divide-line border-y border-line">
        {people.data.map((one) => (
          <li key={one.id} className="py-3 text-sm">
            <p className="font-semibold text-ink">{one.name}</p>
            <div className="mt-1 flex flex-wrap gap-1">{one.role.split(" · ").filter(Boolean).map((role) => <Chip key={role}>{role}</Chip>)}</div>
            {one.email && <p className="mt-1 text-xs break-words text-ink-muted">{one.email}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
