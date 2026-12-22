import type { MoveLegRequest, PlannedLeg } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { carriedOut, figure, named, netted, overItsBand } from "./money-words";

function money(amount: number, currency: string | null) {
  return `${currency ?? ""} ${amount.toLocaleString("en-US", { minimumFractionDigits: 2,
    maximumFractionDigits: 2 })}`.trim();
}

/**
 * What a proposal would move, leg by leg: out of one line of the portfolio and into another.
 *
 * <p>Written out rather than described, because this is what approving the proposal carries out. A reader
 * answering one is answering these rows and nothing else.
 */
export function ProposalLegs({ legs, currency }: { legs: MoveLegRequest[]; currency: string | null }) {
  // The legs are not a list somebody browses — they are the parts of one instruction, read together or
  // not at all: what leaves, what it lands in, and what each line is left holding have to add up in front
  // of whoever approves them. A page break through the middle of that hides half the sum.
  if (legs.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        This proposal doesn't say where the money would go. It was written before a proposal carried its own
        moves, so there is nothing here to carry out.
      </p>
    );
  }
  // Every leg, not the page's worth. The figure somebody weighs before agreeing is the whole of what would
  // move, and a total that counted the page would say a proposal moves less than it moves.
  const total = legs.reduce((sum, leg) => sum + leg.amount, 0);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Each leg: where the money leaves, where it lands, and how much moves.</caption>
          <thead>
            <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="py-3 pr-4">
                Out of
              </th>
              <th scope="col" className="px-4 py-3">
                Into
              </th>
              <th scope="col" className="py-3 pl-4 text-right">
                Amount
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {legs.map((leg, at) => (
              <tr key={at}>
                <th scope="row" className="py-3 pr-4 text-left font-medium text-ink">
                  {named(leg.fromSubClass ?? null, leg.fromAssetClass, leg.fromSubSubClass)}
                </th>
                <td className="px-4 py-3 text-ink">
                  {named(leg.toSubClass ?? null, leg.toAssetClass, leg.toSubSubClass)}
                </td>
                <td className="py-3 pl-4 text-right tabular-nums whitespace-nowrap">
                  {money(leg.amount, currency)}
                </td>
              </tr>
            ))}
          </tbody>
          {/* What the whole thing comes to, because that is the figure somebody answering it weighs. */}
          {legs.length > 1 && (
            <tfoot>
              <tr className="border-t border-line font-semibold text-ink">
                <th scope="row" colSpan={2} className="py-3 pr-4 text-left">
                  In all
                </th>
                <td className="py-3 pl-4 text-right tabular-nums whitespace-nowrap">{money(total, currency)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}


/**
 * The line money lands on while nobody has decided where it is really going.
 *
 * <p>A rebalance sells and nothing else. The proceeds have to sit somewhere between the selling and the
 * placing, and this is where — but naming it to the person answering would say a decision had been made
 * that has not. Written here as the one place that knows both halves: the server moves it into this line,
 * and this table says what that means.
 */
const WAITING_TO_BE_PLACED = { assetClass: "CASH", subClass: "Uninvested cash" };

function waitingToBePlaced(leg: PlannedLeg) {
  return leg.toAssetClass === WAITING_TO_BE_PLACED.assetClass
    && leg.toSubClass === WAITING_TO_BE_PLACED.subClass
    && (leg.toSubSubClass === null || leg.toSubSubClass === "");
}

/**
 * What a proposal would move and what it would leave, in one table.
 *
 * <p>They were two: the legs above, the lines below, and the reader joining them up themselves. The
 * question being answered is both at once — this much leaves this line, and this is what the line is left
 * holding — so a reader who has to hold five rows in their head to ask it is a reader doing the screen's
 * arithmetic.
 *
 * <p>Holds now and would hold are said of the line the money LEAVES, which is the line the amount beside
 * them comes out of. Where two legs draw on one line, both rows report what that line is finally left
 * with rather than each doing half the sum.
 */
const regionNames = new Intl.DisplayNames(["en-GB"], { type: "region" });

function placeOf(kind: string, what: string) {
  if (kind !== "COUNTRY") return what;
  try {
    return regionNames.of(what) ?? what;
  } catch {
    return what;
  }
}

/**
 * What the line the money lands in holds that the client excluded on their risk questionnaire, or that nothing
 * in it says where it is. Nothing where there is nothing to say.
 */
function LandingNote({ leg }: { leg: PlannedLeg }) {
  const note = leg.landingExclusion;
  if (!note) return null;
  if (note.unchecked) {
    return (
      <span className="mt-1 block text-xs font-normal text-ink-muted">
        The client excludes some countries and sectors. Nothing in this line says where it is, so it can't be checked.
      </span>
    );
  }
  const reasons = [...new Set(note.holdings.map((one) => placeOf(one.kind, one.what)))];
  const named = note.holdings.map((one) => `${one.name}, ${figure(one.value)}`).join("; ");
  return (
    <span className="mt-1 block rounded-lg bg-access-none-soft px-2.5 py-1.5 text-xs font-normal text-access-none-ink">
      <strong className="font-semibold">The client excludes {reasons.join(", ")}.</strong> {note.holdings.length} of the {note.heldInLine}{" "}
      {note.heldInLine === 1 ? "holding" : "holdings"} in this line {note.holdings.length === 1 ? "is" : "are"} there ({named}). Money placed in
      this line could go there too.
    </span>
  );
}

export function ProposalMoves({ legs, currency, moved = false }: {
  legs: PlannedLeg[];
  currency: string | null;
  /** Whether the money has moved: the lines are then said as they were before and after it, with nothing left to warn of. */
  moved?: boolean;
}) {
  const done = moved ? carriedOut(legs) : null;
  if (done?.every((line) => line.before === null)) {
    return <ProposalLegs legs={legs} currency={currency} />;
  }
  const said = (amount: number | null) => (amount === null ? "—" : figure(amount));
  // All three read the whole list, and have to. Netting is what lets two legs drawing on one line each
  // report what that line is finally left with, and a page of legs would net only against itself.
  const leaves = moved ? [] : netted(legs);
  const byName = new Map(leaves.map((line) => [line.name, line]));
  const total = legs.reduce((sum, leg) => sum + leg.amount, 0);
  return (
    <>
      {/* On a phone, one card per move: the same figures and warnings, without five columns to scroll (S64). */}
      <ul className="divide-y divide-line sm:hidden">
        {legs.map((leg, at) => {
          const from = named(leg.fromSubClass, leg.fromAssetClass, leg.fromSubSubClass);
          const source = byName.get(from);
          const into = byName.get(named(leg.toSubClass, leg.toAssetClass, leg.toSubSubClass));
          const past = into === undefined ? 0 : overItsBand(into);
          return (
            <li key={at} className="py-3">
              <div className="flex justify-between gap-3">
                <p className="min-w-0 font-semibold text-ink">
                  {from} →{" "}
                  {waitingToBePlaced(leg) ? <span className="font-normal text-ink-muted">Nothing decided yet</span> : named(leg.toSubClass, leg.toAssetClass, leg.toSubSubClass)}
                </p>
                <p className="shrink-0 font-semibold tabular-nums">{money(leg.amount, currency)}</p>
              </div>
              <p className="text-sm text-ink-muted tabular-nums">
                {done ? "Held before" : "Holds now"} {said(done ? done[at].before : leg.heldNow)} · {done ? "held after" : "would hold"}{" "}
                <span className={source !== undefined && overItsBand(source) > 0 ? "font-semibold text-amber-700" : undefined}>
                  {said(done ? done[at].after : source?.wouldHold ?? leg.heldNow - leg.amount)}
                </span>
              </p>
              {source?.heldWhenRaised != null && (
                <p className="text-sm text-amber-700">{from} held {figure(source.heldWhenRaised)} when this was written</p>
              )}
              {past > 0 && <p className="text-sm text-amber-700">{figure(past)} past the {figure(into?.mayHold ?? 0)} allowed</p>}
              {into !== undefined && into.askedByOthers >= 1 && (
                <p className="text-sm text-amber-700">another waiting ask would add {figure(into.askedByOthers)} here too</p>
              )}
              {!moved && <LandingNote leg={leg} />}
            </li>
          );
        })}
        {legs.length > 1 && (
          <li className="flex justify-between py-3 font-semibold text-ink">
            <span>In all</span>
            <span className="tabular-nums">{money(total, currency)}</span>
          </li>
        )}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="min-w-full text-sm">
          <caption className="sr-only">
            {moved
              ? "Each leg: where the money left, where it landed, what that line held before, how much moved and what it held after."
              : "Each leg: where the money leaves, where it lands, what that line holds now, how much moves and what it would be left holding."}
          </caption>
          <thead>
            <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="py-3 pr-4">Out of</th>
              <th scope="col" className="px-4 py-3">Into</th>
              <th scope="col" className="px-4 py-3 text-right">{moved ? "Held before" : "Holds now"}</th>
              <th scope="col" className="px-4 py-3 text-right">Amount</th>
              <th scope="col" className="py-3 pl-4 text-right">{moved ? "Held after" : "Would hold"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {legs.map((leg, at) => {
              const from = named(leg.fromSubClass, leg.fromAssetClass, leg.fromSubSubClass);
              const source = byName.get(from);
              const into = byName.get(named(leg.toSubClass, leg.toAssetClass, leg.toSubSubClass));
              const past = into === undefined ? 0 : overItsBand(into);
              return (
                <tr key={at} className="align-top">
                  <th scope="row" className="py-3 pr-4 text-left font-medium text-ink">
                    {from}
                    {/* Said against the line, because it is the line whose figure has moved under this. */}
                    {source?.heldWhenRaised != null && (
                      <span className="mt-0.5 block text-xs font-normal text-amber-700">
                        held {figure(source.heldWhenRaised)} when this was written
                      </span>
                    )}
                  </th>
                  <td className="px-4 py-3 text-ink">
                    {waitingToBePlaced(leg) ? (
                      <span className="text-ink-muted">Nothing decided yet</span>
                    ) : (
                      named(leg.toSubClass, leg.toAssetClass, leg.toSubSubClass)
                    )}
                    {/* The half a reader could not ask before: agreeing to this would take the line the
                        money lands in past the most the model lets it hold. */}
                    {past > 0 && (
                      <span className="mt-0.5 block text-xs font-normal text-amber-700">
                        {figure(past)} past the {figure(into?.mayHold ?? 0)} allowed
                      </span>
                    )}
                    {into !== undefined && into.askedByOthers >= 1 && (
                      <span className="mt-0.5 block text-xs font-normal text-amber-700">
                        another waiting ask would add {figure(into.askedByOthers)} here too
                      </span>
                    )}
                    {!moved && <LandingNote leg={leg} />}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-ink-muted">
                    {said(done ? done[at].before : leg.heldNow)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {money(leg.amount, currency)}
                  </td>
                  <td className={cn("py-3 pl-4 text-right tabular-nums whitespace-nowrap",
                    source !== undefined && overItsBand(source) > 0
                      ? "font-semibold text-amber-700" : "text-ink")}>
                    {said(done ? done[at].after : source?.wouldHold ?? leg.heldNow - leg.amount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {/* What the whole thing comes to, because that is the figure somebody answering it weighs. */}
          {legs.length > 1 && (
            <tfoot>
              <tr className="border-t border-line font-semibold text-ink">
                <th scope="row" colSpan={3} className="py-3 pr-4 text-left">In all</th>
                <td className="py-3 pl-4 text-right tabular-nums whitespace-nowrap">
                  {money(total, currency)}
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}
