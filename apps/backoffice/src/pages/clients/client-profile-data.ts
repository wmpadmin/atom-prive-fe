import type { ApiError } from "@atomprive/api-client";
import {
  useGetProspect,
  useGetProspectWealth,
  useListProspectHolders,
  type CustomerDetail,
  type HolderRow,
  type ProspectDetail,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { useMemo } from "react";
import { formatDate } from "../../lib/labels";
import { formatMobileNumber } from "../../lib/mobile-numbers";
import { oneLine } from "./client-labels";
import { holderName, toForm, type FormApplication, type FormHolder } from "../onboarding/application";
import { summarySections, type Row } from "../onboarding/summary-sections";
import { bandNames, profileNames, riskProfileGiven, riskScores, type FormRiskProfile } from "../onboarding/risk-profiling";
import { profileWord, useProspectForms, type FormsView } from "../prospects/prospect-forms-api";
import { wealthOf } from "../prospects/wealth-and-agreement";

/**
 * The Client profile with everything filled in while they were a prospect (12 Dec 2026, the user: "client profile should
 * have all the info i filled in PC client time"; mockup approved, "Yes, use them"): who they were as a prospect, then each
 * holder's onboarding details in the paper's sections, their total net worth from the approved wealth table, their risk
 * questionnaire and self-certification, and a joint account's signing. A joint account has a tab for each holder, opening
 * on the one whose file this is. The onboarding details' own words and sections, as the case's summary shows them; this
 * client's email, mobile and address as their file now holds them, since Edit changes those.
 */

const usd = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

const norm = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

function ageOn(birth: string, today: Date) {
  const born = new Date(birth);
  let age = today.getFullYear() - born.getFullYear();
  if (today.getMonth() < born.getMonth() || (today.getMonth() === born.getMonth() && today.getDate() < born.getDate())) age -= 1;
  return age;
}

/** A section as drawn: its heading and its lines. */
export type ProfileSection = { id: string; title: string; rows: Row[] };

/** A tab of the Client profile: one holder of the account, or the whole entity. */
export type ProfileTab = { key: string; name: string; code: string | null; own: boolean; sections: ProfileSection[] };

/** Every address on one line, as the client's own is (12 Dec 2026, mockup approved). */
function oneLineAddresses(section: ProfileSection): ProfileSection {
  return { ...section, rows: section.rows.map(([label, value]): Row =>
    [label, /address/i.test(label) && typeof value === "string" ? value.split(/\n+/).map((part) => part.trim()).filter(Boolean).join(", ") : value]) };
}

/** The section's heading without the holder it belongs to ("Client 1 · Personal details" is "Personal details" on its tab). */
function bare(title: string) {
  const parts = title.split(" · ");
  return parts.length > 1 ? parts.slice(1).join(" · ") : title;
}

function riskRows(profile: FormRiskProfile | undefined, forms: FormsView | undefined): Row[] | null {
  if (!profile || !riskProfileGiven(profile)) return null;
  const scores = riskScores(profile);
  // The account's model as Compliance's approval of the forms set it (11 Dec 2026): the model picked, else its profile;
  // before then, the profile this questionnaire scores.
  const pick = forms?.model ?? null;
  const model = pick?.pickedAt && pick.models.length === 1 ? pick.models[0]!.name
    : pick?.profile ? profileWord[pick.profile]
      : scores.profile ? profileNames[scores.profile] : null;
  return [
    ["Risk ability", scores.abilityBand ? `${bandNames[scores.abilityBand]} · ${scores.ability}` : null],
    ["Risk tolerance", scores.toleranceBand ? `${bandNames[scores.toleranceBand]} · ${scores.tolerance}` : null],
    ["Model", model],
  ];
}

/**
 * The Client profile's tabs for a client: everything from their onboarding details and the prospect they came from that
 * the reader may open. `clientRows` gives a client's own lines kept by their file (the download password), put in the
 * Client section of their tab: every holder's own on a joint account (13 Dec 2026, the user: "Yes, show it"), since each
 * holder's papers open with their own date of birth.
 */
export function useProfileTabs(detail: CustomerDetail, clientRows: (customerId: string) => Row[]): ProfileTab[] {
  const { client, family } = detail;
  // Read by shape until the API client is next generated.
  const prospectId = (detail as { onboardedFrom?: string | null }).onboardedFrom ?? "";
  const quiet = { query: { enabled: Boolean(prospectId), retry: false } };
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId, quiet).data;
  const holders = useListProspectHolders<HolderRow[], ApiError>(prospectId, quiet).data ?? [];
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId, quiet).data;
  const forms = useProspectForms(prospectId, Boolean(prospectId)).data;
  const application = useMemo<FormApplication | null>(() => (detail.application ? toForm(detail.application) : null), [detail.application]);
  const today = new Date();

  const memberOf = (holder: FormHolder) =>
    family.find((one) => norm(one.email) !== "" && norm(one.email) === norm(holder.email))
    ?? family.find((one) => norm(one.fullName) === norm(holder.fullName));

  // Who they were as a prospect, the same for every holder but their own passport.
  const prospectRows = (passport: string | null | undefined): Row[] => (prospect ? [
    ["Prospect", [prospect.prospect.reference, prospect.convertedAt ? `converted ${formatDate(prospect.convertedAt)}` : null].filter(Boolean).join(" · ")],
    ["Expected AUM", prospect.prospect.expectedAum !== null && prospect.prospect.expectedAum !== undefined
      ? `${prospect.prospect.expectedCurrency ?? ""} ${usd.format(prospect.prospect.expectedAum)}`.trim() : null],
    ...(passport !== undefined ? ([["Passport number", passport]] as Row[]) : []),
  ] : []);
  const kind = (client as { clientType?: "INDIVIDUAL" | "JOINT" | "ENTITY" | "TRUST" }).clientType;
  const kindWord = kind === "JOINT" ? "Joint" : kind === "TRUST" ? "Trust" : kind === "ENTITY" || client.type === "ENTITY" ? "Entity" : "Individual";
  const netWorth = (customerId: string | null, primary: boolean): Row[] => {
    const theirs = wealth && customerId ? wealthOf(wealth, { customerId, primary }) : undefined;
    // In the currency their wealth table is typed in (12 Dec 2026).
    return theirs && theirs.periods.length > 0 ? [["Total net worth", `${theirs.currency} ${usd.format(theirs.totals.netWorth)}`]] : [];
  };

  // Not onboarded on the platform's form (a client from before it, say): the lines their file holds.
  if (!application) {
    return [{
      key: client.id, name: client.fullName, code: client.code, own: true,
      sections: [{
        id: "client", title: "Client", rows: [
          ["Full name", client.fullName], ["Client code", client.code], ["Client type", kindWord],
          ...prospectRows(prospect?.passportNumber ?? null),
          ["Email", client.email], ["Mobile", formatMobileNumber(client.phone)], ["Address", oneLine(client.address)],
          ...clientRows(client.id),
        ],
      }],
    }];
  }

  const { sections, certSections, signingSection } = summarySections(application, undefined, false);
  const find = (id: string) => sections.find((one) => one.id === id);

  if (application.clientType === "ENTITY") {
    const risk = riskRows(application.riskProfiles[0], forms);
    return [{
      key: client.id, name: client.fullName, code: client.code, own: true,
      sections: [
        { id: "client", title: "Client", rows: [["Client code", client.code], ["Client type", kindWord], ...prospectRows(undefined),
          ...netWorth(client.id, true), ...clientRows(client.id)] },
        ...sections.filter((one) => one.id !== "client"),
        ...(risk ? [{ id: "risk", title: "Risk profile", rows: risk }] : []),
        ...certSections,
      ],
    }];
  }

  const ownIndex = Math.max(0, application.holders.findIndex((holder) => memberOf(holder)?.id === client.id));
  return application.holders.map((holder, index): ProfileTab => {
    const member = memberOf(holder);
    const own = index === ownIndex;
    const customerId = own ? client.id : member?.id ?? null;
    const passport = index === 0 ? prospect?.passportNumber ?? null
      : (holders.find((one) => norm(one.email) !== "" && norm(one.email) === norm(holder.email))
        ?? holders.find((one) => norm(one.fullName) === norm(holder.fullName)))?.passportNumber ?? null;
    const named = (id: string, title?: string): ProfileSection[] => {
      const found = find(id);
      return found ? [{ ...found, title: title ?? bare(found.title) }] : [];
    };
    // This client's email, mobile and address as their file holds them now (Edit changes them); the form's for the rest.
    const contact = named(`holder-${index}-address`).map((section) => (own ? {
      ...section,
      rows: section.rows.map(([label, value]): Row => (label === "Email" && client.email ? [label, client.email]
        : label === "Telephone" && client.phone ? [label, formatMobileNumber(client.phone)]
          : label === "Permanent address" && oneLine(client.address) ? [label, oneLine(client.address)] : [label, value])),
    } : section));
    const personal = named(`holder-${index}-name`, "Personal details").map((section) => ({
      ...section,
      rows: section.rows
        // A spouse is asked only of someone married.
        .filter(([label, value]) => !(label === "Spouse name" && !value))
        .map(([label, value]): Row => (label === "Date of birth" && value && holder.dateOfBirth
          ? [label, `${value as string} (${ageOn(holder.dateOfBirth, today)} years)`] : [label, value])),
    }));
    const work = find(`holder-${index}-work`);
    const pep = find(`holder-${index}-pep`);
    const wealthSection = named(`holder-${index}-wealth`);
    const worth = netWorth(customerId, index === 0);
    const risk = riskRows(application.riskProfiles[index], forms);
    const cert = certSections.find((one) => one.id === `holdercert-${index}-identification`);
    // Two cards to a row, paired by size (13 Dec 2026, layout C, mockup approved): Client with Address and contact,
    // Personal details with Wealth and income, Professional with Business, Experience with Self-certification, then
    // Risk profile with Joint account.
    const tab: ProfileSection[] = [
      {
        id: "client", title: "Client", rows: [
          ["Client code", own ? client.code : member?.code ?? null],
          ["Client type", kindWord],
          ...prospectRows(passport),
          ...(customerId ? clientRows(customerId) : []),
        ],
      },
      ...contact,
      ...personal,
      ...(wealthSection.length > 0 ? wealthSection.map((section) => ({ ...section, rows: [...section.rows, ...worth] }))
        : worth.length > 0 ? [{ id: `holder-${index}-wealth`, title: "Wealth and income", rows: worth }] : []),
      ...(work || pep ? [{ id: `holder-${index}-work`, title: "Professional details", rows: [...(work?.rows ?? []), ...(pep?.rows ?? [])] }] : []),
      ...named(`holder-${index}-business`),
      ...named(`holder-${index}-experience`),
      ...(cert && cert.rows.some(([, value]) => value) ? [{ ...cert, title: "Self-certification" }] : []),
      ...(risk ? [{ id: `risk-${index}`, title: "Risk profile", rows: risk }] : []),
      ...(signingSection ? [{ ...signingSection, title: "Joint account" }] : []),
    ];
    return { key: String(index), name: holderName(holder, index), code: own ? client.code : member?.code ?? null, own, sections: tab.map(oneLineAddresses) };
  });
}
