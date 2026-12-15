import { RequiredMark, SelectInput, TextInput, cn } from "@atomprive/ui";
import { Building2, FileText, GraduationCap, Mail, PenLine, Plus, ShieldAlert, Users, Wallet, type LucideIcon } from "lucide-react";
import { CountriesPicker, CountrySelect } from "../../components/country-select";
import { countryName } from "../../lib/countries";
import type { AgreementValues } from "./agreement-docx";
import { COUNTRIES_BOXES, COUNTRY_BOXES } from "./agreement-fill";
import { asCountries, asCountry } from "./agreement-to-onboarding";
import { numberMark, openList, type FormItem, type Opened } from "./agreement-form-read";

/**
 * One page's blanks as a form; each change goes to `onChange`, which keeps it and writes it on the page too. Each box is
 * marked with its key (`data-form-key`), so "Go to first blank" can find it (14 Dec 2026).
 */
export function AgreementForm({ items, values, editable, must, fixed = NO_KEYS, opened, onOpen, onChange, onFocus }: {
  items: FormItem[];
  values: AgreementValues;
  editable: boolean;
  /**
   * The boxes the Forms tab fills (15 Dec 2026, the user: "if any details is comig from forms dont let the rm /op change
   * it as it is appr by comp", "just how them in blue color what all are selected in view only"): read only, what is
   * picked or written in them in blue.
   */
  fixed?: ReadonlySet<string>;
  /** The boxes that must be filled, marked * (13 Dec 2026, "Same as Onboard details"). */
  must: ReadonlySet<string>;
  /** How far Add row and Add name have opened each list, and the way to open more. */
  opened: Opened;
  onOpen: (id: string, count: number) => void;
  onChange: (key: string, value: string | boolean) => void;
  /** The field last typed in, marked when the page is shown. */
  onFocus: (key: string) => void;
}) {
  const text = (key: string) => String(values[key] ?? "");
  const box = (key: string, said: string, className?: string) => {
    if (fixed.has(key)) {
      return (
        <TextInput aria-label={said} value={text(key)} readOnly tabIndex={-1}
          className={cn("cursor-default border-primary-100 bg-primary-50 font-semibold text-primary-700", className)} />
      );
    }
    // A country box (13 Dec 2026, "country bhi dropdown do"): picked from the country list and kept by its name. What was
    // typed before that the list cannot read ("Dubai") stays a typed box, so it is never hidden.
    const held = text(key);
    // A box of several countries (15 Dec 2026, Country of business): picked one after another and kept by their names
    // with commas between. What was typed that the list cannot read stays a typed box, as for one country.
    const several = COUNTRIES_BOXES.has(key) ? (held.trim() === "" ? [] : asCountries(held)) : null;
    if (several) {
      return (
        <div className={className} onFocusCapture={() => onFocus(key)}>
          <CountriesPicker id={`agreement-${key}`} aria-label={said} value={several} disabled={!editable}
            onChange={(codes) => onChange(key, codes.map(countryName).join(", "))} />
        </div>
      );
    }
    const code = held.trim() === "" ? null : asCountry(held);
    if (COUNTRY_BOXES.has(key) && (held.trim() === "" || code)) {
      return (
        <div className={className} onFocusCapture={() => onFocus(key)}>
          <CountrySelect id={`agreement-${key}`} aria-label={said} value={code} disabled={!editable}
            onChange={(picked) => onChange(key, picked ? countryName(picked) : "")} />
        </div>
      );
    }
    return (
      <TextInput aria-label={said} value={held} disabled={!editable} className={className}
        onFocus={() => onFocus(key)} onChange={(event) => onChange(key, event.target.value)} />
    );
  };
  // A box with a set list (the date's Day and Month, 13 Dec 2026): picked from a dropdown. Anything typed before it was
  // one stays in the list, so it is never lost.
  const pick = (key: string, choices: string[], said: string) => (
    <SelectInput aria-label={said} value={text(key)} disabled={!editable}
      onFocus={() => onFocus(key)} onChange={(event) => onChange(key, event.target.value)}>
      <option value="">Choose</option>
      {text(key) !== "" && !choices.includes(text(key)) && <option value={text(key)}>{text(key)}</option>}
      {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
    </SelectInput>
  );
  const render = (item: FormItem, at: number) => {
        if (item.kind === "heading") {
          // A heading too long for a card's band (a clause, a question), or one straight under another: a line in the card.
          return <p key={`h${at}`} className="text-sm font-bold text-ink md:col-span-2">{item.text}</p>;
        }
        if (item.kind === "text") {
          return (
            // A long label, and the signing line ("SIGNED by", 13 Dec 2026: "signed by ko full elnght krdo"), take the full width.
            <label key={item.key} data-form-key={item.key} className={cn("block", (item.label.length > 70 || /^signed by/i.test(item.label)) && "md:col-span-2")}>
              <span className="mb-1.5 block text-sm font-semibold text-ink">{item.label}{must.has(item.key) && <RequiredMark />}</span>
              {box(item.key, item.label)}
            </label>
          );
        }
        if (item.kind === "sentence") {
          return (
            <div key={item.keys[0]} className="md:col-span-2">
              <p className="mb-3 text-sm text-ink-soft">{item.text}</p>
              {/* Each box named over it (13 Dec 2026, "Name every box"): "① Day", the number alone when no name is known.
                  In the form's own two columns, so these boxes line up with the rest ("Two columns everywhere"). */}
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
                {item.keys.map((key, place) => (
                  <label key={key} data-form-key={key} className="block">
                    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink">
                      <span className="text-sm font-bold text-primary-700" aria-hidden="true">{numberMark(place)}</span>
                      {item.names[place]}
                      {must.has(key) && <RequiredMark />}
                    </span>
                    {item.choices[place]
                      ? pick(key, item.choices[place], `${item.names[place]} (${numberMark(place)} in: ${item.text})`)
                      : box(key, item.names[place] ? `${item.names[place]} (${numberMark(place)} in: ${item.text})` : `${numberMark(place)} in: ${item.text}`)}
                  </label>
                ))}
              </div>
            </div>
          );
        }
        if (item.kind === "ticks") {
          return (
            <fieldset key={item.boxes[0]!.key} className={cn(item.boxes.length > 3 || item.question.length > 70 ? "md:col-span-2" : "")}>
              {item.question && (
                <legend className="mb-2 text-sm font-semibold text-ink">
                  {item.question}
                  {item.boxes.some((one) => must.has(one.key)) && <RequiredMark />}
                </legend>
              )}
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {item.boxes.map((one) => {
                  const locked = fixed.has(one.key);
                  const picked = values[one.key] === true;
                  return (
                    <label key={one.key} data-form-key={one.key}
                      className={cn("inline-flex items-center gap-2 text-sm", locked && picked && "font-semibold text-primary-700")}>
                      <input type="checkbox" className="size-4 accent-primary-600" checked={picked} disabled={!editable || locked}
                        onFocus={() => onFocus(one.key)} onChange={(event) => onChange(one.key, event.target.checked)} />
                      {one.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        }
        const list = openList(item, values, opened);
        const cell = (row: (typeof item.rows)[number], cells: (typeof item.rows)[number]["cells"], index: number) => cells.map((one, place) => (
          <td key={place} data-form-key={"key" in one ? one.key : undefined} className="py-1 pr-2 align-top">
            {"key" in one ? box(one.key, `${row.label || index + 1} · ${item.columns[place + 1] ?? ""}`, "h-9")
              : <span className="text-ink-soft">{one.text}</span>}
          </td>
        ));
        const add = (label: string, onClick: () => void) => (
          <button type="button" onClick={onClick}
            className="inline-flex items-center gap-1 rounded-md py-1 text-xs font-semibold text-primary-700 hover:text-primary-800 hover:underline">
            <Plus className="size-3.5" aria-hidden /> {label}
          </button>
        );
        return (
          <div key={`g${at}`} className="overflow-x-auto md:col-span-2">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                  {item.columns.map((column, index) => <th key={index} className="pr-2 pb-1 font-semibold">{column}</th>)}
                </tr>
              </thead>
              {list ? (
                // A line under each row (13 Dec 2026, "koi line lgao k pta chale yeh khtab hai"), its further lines inside it.
                list.records.map((record, index) => (
                  <tbody key={record.id} className="border-b border-line">
                    <tr>
                      <td className="w-10 py-1 pr-2 align-top leading-9 font-semibold text-ink-muted">{record.row.label}</td>
                      {cell(record.row, record.row.cells, index)}
                    </tr>
                    {record.more.map((line, place) => (
                      <tr key={place}>
                        <td />
                        {cell(line, line.cells, index)}
                      </tr>
                    ))}
                    {editable && record.left && (
                      <tr>
                        <td />
                        {(record.more[0] ?? item.rows.find((row) => row.label === "") ?? record.row).cells.map((one, place) => (
                          <td key={place} className="pb-1">{"key" in one && add("Add name", () => onOpen(record.id, record.open + 1))}</td>
                        ))}
                      </tr>
                    )}
                  </tbody>
                ))
              ) : (
                <tbody>
                  {item.rows.map((row, index) => (
                    <tr key={index}>
                      <td className="w-10 py-1 pr-2 font-semibold text-ink-muted">{row.label}</td>
                      {cell(row, row.cells, index)}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {list && editable && list.left && <div className="mt-1.5">{add("Add row", () => onOpen(list.id, list.open + 1))}</div>}
          </div>
        );
  };
  // Each section of the page in a card under its heading (13 Dec 2026, the user's picture: "esa ca krdo"; mockup
  // approved: "Yes, build it"), the heading on a tinted band with an icon for what it is about.
  return (
    <div className="space-y-4">
      {sectionsOf(items).map((section, index) => {
        const Icon = section.title ? iconOf(section.title) : null;
        return (
          <section key={index} className="overflow-hidden rounded-xl border border-line bg-white">
            {section.title && Icon && (
              <h4 className="flex items-center gap-2 border-b border-primary-100 bg-primary-50 px-4 py-2.5 text-sm font-semibold text-primary-800">
                <Icon aria-hidden="true" className="size-4 shrink-0 text-primary-600" />{section.title}
              </h4>
            )}
            <div className="grid grid-cols-1 gap-x-5 gap-y-4 p-4 md:grid-cols-2">
              {section.items.map(({ item, at }) => render(item, at))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const NO_KEYS: ReadonlySet<string> = new Set();

/** A heading short enough to stand on a card's band; a longer one (a clause, a question) is a line inside the card. */
const BAND_LONGEST = 90;

/** The page's items in sections: a new one at each short heading, unless the one before has nothing in it yet. */
function sectionsOf(items: FormItem[]) {
  const sections: { title: string | null; items: { item: FormItem; at: number }[] }[] = [];
  items.forEach((item, at) => {
    const open = sections.at(-1);
    if (item.kind === "heading" && item.text.length <= BAND_LONGEST && (!open || open.items.length > 0)) {
      sections.push({ title: item.text, items: [] });
    } else if (open) open.items.push({ item, at });
    else sections.push({ title: null, items: [{ item, at }] });
  });
  return sections;
}

/** The icon on a section's band, by what its heading is about; a page of the agreement otherwise. */
const ICONS: [RegExp, LucideIcon][] = [
  [/risk|leverag|circumstance|jurisdiction|sector|excluded/i, ShieldAlert],
  [/experience|knowledge|education|qualification|understanding/i, GraduationCap],
  [/wealth|income|fee|asset|expense/i, Wallet],
  [/declaration|agree|sign/i, PenLine],
  [/e-?mail|notice|contact/i, Mail],
  [/director|shareholder|signator|partner|owner|individual|person/i, Users],
  [/company|entity|corporate|business/i, Building2],
];
const iconOf = (title: string): LucideIcon => ICONS.find(([words]) => words.test(title))?.[1] ?? FileText;
