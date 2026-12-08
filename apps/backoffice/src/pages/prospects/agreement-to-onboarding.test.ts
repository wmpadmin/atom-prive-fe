import { describe, expect, it } from "vitest";
import * as onboarding from "../onboarding/application";
import { newApplication } from "../onboarding/application";
import { AGREEMENT_COPIES } from "./agreement-copies";
import { asCountry, asDate, copyIntoOnboarding, type Copy } from "./agreement-to-onboarding";

describe("copying the agreement into the onboarding forms", () => {
  it("reads a date however it was typed", () => {
    expect(asDate("12/03/2020")).toBe("2020-03-12");
    expect(asDate("12-Mar-2020")).toBe("2020-03-12");
    expect(asDate("12 March 2020")).toBe("2020-03-12");
    expect(asDate("2020-03-12")).toBe("2020-03-12");
    expect(asDate("31/02/2020")).toBeNull();
    expect(asDate("soon")).toBeNull();
  });

  it("reads a country by its name, its code or how people say it", () => {
    expect(asCountry("India")).toBe("IN");
    expect(asCountry("ae")).toBe("AE");
    expect(asCountry("UAE")).toBe("AE");
    expect(asCountry("Narnia")).toBeNull();
  });

  it("fills what the agreement holds, leaves blanks alone and says what it could not read", () => {
    const start = newApplication();
    start.entity.legalName = "Kept Ltd";
    start.entity.company.phone = "+971500000000";
    const copies: Copy[] = [
      { key: "t1", word: "Registered name", to: "entity.legalName", as: "text" },
      { key: "t2", word: "Telephone", to: "entity.company.phone", as: "text" },
      { key: "t3", word: "Date of incorporation", to: "entity.dateOfIncorporation", as: "date" },
      { key: "t4", word: "Country of incorporation", to: "entity.countryOfIncorporation", as: "country" },
      // Written in, as the paper's line is (29 Nov 2026).
      { key: "t5", word: "Legal form", to: "entity.company.form", as: "text" },
      { key: "c1", word: "Business activity: Commercial", to: "entity.company.activities", as: "add", value: "COMMERCIAL" },
      { key: "c2", word: "Business activity: Holding", to: "entity.company.activities", as: "add", value: "HOLDING" },
      { key: "t6", word: "Owner 2 surname", to: "beneficialOwners[1].surname", as: "text" },
    ];
    const { application, copied, unread } = copyIntoOnboarding(start, {
      t1: "Agreement Ltd", t2: "  ", t3: "1st of never", t4: "UAE", t5: "Corporate-Private", c1: true, c2: false, t6: "Khan",
    }, copies);
    expect(application.entity.legalName).toBe("Agreement Ltd");
    expect(application.entity.company.phone).toBe("+971500000000");
    expect(application.entity.dateOfIncorporation).toBeNull();
    expect(application.entity.countryOfIncorporation).toBe("AE");
    expect(application.entity.company.form).toBe("Corporate-Private");
    expect(application.entity.company.activities).toEqual(["COMMERCIAL"]);
    expect(application.beneficialOwners).toHaveLength(2);
    expect(application.beneficialOwners[1]!.surname).toBe("Khan");
    expect(copied).toBe(5);
    expect(unread).toEqual(["Date of incorporation"]);
    // The onboarding details handed in are not changed: the copy is a new draft.
    expect(start.entity.legalName).toBe("Kept Ltd");
  });
});

/**
 * Whether a path is somewhere the onboarding details have: every name on the way is one a new application already
 * holds, a list of people or questionnaires may grow to reach an item, and only a map that starts empty (a
 * questionnaire's answers) takes a name it does not hold yet.
 */
function reaches(path: string): boolean {
  let at: unknown = newApplication();
  const way = path.split(".").flatMap((part) => {
    const [name, ...indexes] = part.split(/[[\]]/).filter((one) => one !== "");
    return [name!, ...indexes.map(Number)];
  });
  for (const [n, step] of way.entries()) {
    if (typeof step === "number") {
      if (!Array.isArray(at)) return false;
      if (step >= at.length) {
        const list = String(way[n - 1]);
        if (["holders", "beneficialOwners", "riskProfiles"].includes(list)) at = at[0];
        else if (list === "owners") at = { owner: null, education: null, qualification: null };
        else return n === way.length - 1;
        continue;
      }
      at = at[step];
      continue;
    }
    if (!at || typeof at !== "object" || Array.isArray(at)) return false;
    const holds = at as Record<string, unknown>;
    if (!(step in holds)) return n === way.length - 1 && Object.keys(holds).length === 0;
    at = holds[step];
  }
  return true;
}

describe("the agreement's fields", () => {
  for (const kind of ["ENTITY", "INDIVIDUAL"] as const) {
    it(`each fill an onboarding field the form has (${kind})`, () => {
      for (const copy of AGREEMENT_COPIES[kind]) {
        expect(reaches(copy.to), `${copy.key} (${copy.word}) → ${copy.to}`).toBe(true);
        if (copy.as === "label") {
          expect((onboarding as unknown as Record<string, unknown>)[copy.labels], `${copy.key}: ${copy.labels}`).toBeTypeOf("object");
        }
      }
    });

    it(`take each agreement field once, a tick box aside (${kind})`, () => {
      const typed = AGREEMENT_COPIES[kind].filter((copy) => copy.as !== "pick" && copy.as !== "add").map((copy) => copy.key);
      expect(typed.filter((key, at) => typed.indexOf(key) !== at)).toEqual([]);
    });
  }
});
