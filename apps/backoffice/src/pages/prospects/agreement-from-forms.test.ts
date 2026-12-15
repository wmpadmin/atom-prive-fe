import { describe, expect, it } from "vitest";
import { newApplication } from "../onboarding/application";
import { abilityQuestions, riskScores, toleranceQuestions } from "../onboarding/risk-profiling";
import { fromForms } from "./agreement-fill";

describe("the agreement's risk profile from the Forms tab (15 Dec 2026)", () => {
  const answered = () => {
    const application = newApplication();
    const profile = application.riskProfiles[0]!;
    for (const question of [...abilityQuestions, ...toleranceQuestions]) profile.answers[question.id] = question.options[2]!.value;
    return application;
  };

  it("ticks each answer, each band and the profile, and writes the totals", () => {
    const application = answered();
    application.riskProfiles[0]!.agrees = true;
    const scores = riskScores(application.riskProfiles[0]!);
    const values = fromForms(application, false);
    expect(values.c192).toBe(true);
    expect(values.c190).toBe(false);
    expect(values.t218).toBe(String(scores.ability));
    expect(values.t219).toBe(String(scores.tolerance));
    const ability = ["c219", "c220", "c221", "c222", "c223"].filter((key) => values[key] === true);
    expect(ability).toHaveLength(1);
    expect(["c254", "c255", "c256"].filter((key) => values[key] === true)).toHaveLength(1);
    expect(values.c257).toBe(true);
    expect(values.c258).toBe(false);
    expect(values.t223).toMatch(/^(Conservative|Balanced|Aggressive)$/);
  });

  it("writes the profile the client prefers when they don't agree", () => {
    const application = answered();
    application.riskProfiles[0]!.agrees = false;
    application.riskProfiles[0]!.preferredProfile = "Conservative";
    const values = fromForms(application, false);
    expect(values.c258).toBe(true);
    expect(values.t223).toBe("Conservative");
  });

  it("gives every box, so nothing typed before stays: unanswered is blank and unticked", () => {
    const values = fromForms(newApplication(), false);
    expect(values.t218).toBe("");
    expect(values.c219).toBe(false);
    expect(values.c190).toBe(false);
    expect(values.t215).toBe("");
  });

  it("leaves out what an individual's questionnaire doesn't ask: the Word file's third question and the exclusions", () => {
    const individual = fromForms(newApplication(), false);
    expect(Object.keys(individual)).not.toContain("c200");
    expect(Object.keys(individual)).not.toContain("t220");
    expect(Object.keys(fromForms(newApplication(), true))).toEqual(expect.arrayContaining(["c200", "t220"]));
  });
});
