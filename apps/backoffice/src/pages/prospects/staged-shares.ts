import { ApiError } from "@atomprive/api-client";
import type { PartyRequest, PartyRow } from "@atomprive/api-client/backoffice";
import { addUp } from "../../lib/figures";

function refused(fields: Record<string, string>): never {
  throw new ApiError(400, { status: 400, detail: "Some fields need attention.", errors: fields });
}

/** What the server asks of a stakeholder, asked here of one added before the prospect itself is saved. */
export function checkStaged(body: PartyRequest, id: string, rows: PartyRow[]) {
  const wrong: Record<string, string> = {};
  if (!body.fullName.trim()) wrong.fullName = "Enter their name.";
  const person = body.kind === "PERSON";
  if (person && !(body.email ?? "").trim()) wrong.email = "Enter their email.";
  if (person && !(body.phone ?? "").trim()) wrong.phone = "Enter their phone number.";
  if (person && !body.director && !body.owner && !body.ubo && !body.signatory) wrong.roles = "Choose at least one role.";
  // Blank or 0% for anyone, a trust or company included (10 Dec 2026), as the server allows.
  if (body.sharePercent != null && (body.sharePercent < 0 || body.sharePercent > 100)) wrong.sharePercent = "A share is from 0% to 100%.";
  if (body.ownedThrough) {
    let up: string | null = body.ownedThrough;
    while (up) {
      if (up === id) { wrong.ownedThrough = `That would have ${body.fullName.trim()} owning a share of itself.`; break; }
      up = rows.find((one) => one.id === up)?.ownedThrough ?? null;
    }
  }
  if (body.sharePercent != null && !wrong.sharePercent && !wrong.ownedThrough) {
    const taken = addUp(rows.filter((one) => one.id !== id && (one.ownedThrough ?? null) === (body.ownedThrough ?? null))
      .map((one) => one.sharePercent ?? 0));
    if (addUp([taken, body.sharePercent]) > 100) {
      const of = body.ownedThrough ? rows.find((one) => one.id === body.ownedThrough)?.fullName : "the entity";
      wrong.sharePercent = `Only ${+(100 - taken).toFixed(2)}% of ${of} is left to own.`;
    }
  }
  if (Object.keys(wrong).length) refused(wrong);
}
