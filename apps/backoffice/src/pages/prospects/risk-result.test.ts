import { describe, expect, it } from "vitest";
import { abilityQuestions, emptyRiskProfile, toleranceQuestions, type FormRiskProfile } from "../onboarding/risk-profiling";
import { riskResult } from "./risk-result";

/** Every question of the parts answered with the option at the same place, first or last. */
function answered(pick: "first" | "last", parts = [...abilityQuestions, ...toleranceQuestions]): Record<string, string> {
  return Object.fromEntries(parts.map((question) => [question.id,
    (pick === "first" ? question.options[0] : question.options[question.options.length - 1])!.value]));
}

describe("riskResult", () => {
  it("shows nothing worked out on a blank questionnaire, with every answer left", () => {
    const result = riskResult(emptyRiskProfile());
    expect(result.ability).toMatchObject({ score: 0, band: null, range: null, left: abilityQuestions.length });
    expect(result.tolerance).toMatchObject({ score: 0, band: null, left: toleranceQuestions.length });
    expect(result.ability.outOf).toBe(50);
    expect(result.tolerance.outOf).toBe(25);
    expect(result.profile).toBeNull();
    expect(result.agrees).toBeNull();
  });

  it("gives the band once a part is answered, and the profile once both are", () => {
    const partly: FormRiskProfile = { ...emptyRiskProfile(), answers: answered("last", abilityQuestions) };
    const half = riskResult(partly);
    expect(half.ability).toMatchObject({ score: 50, band: "High", range: "45-50", left: 0 });
    expect(half.tolerance.band).toBeNull();
    expect(half.profile).toBeNull();

    const low = riskResult({ ...emptyRiskProfile(), answers: answered("first"), agrees: true });
    expect(low.ability.band).toBe("Low");
    expect(low.tolerance.band).toBe("Low");
    expect(low.profile).toBe("Conservative");
    expect(low.agrees).toBe(true);
    expect(low.preferred).toBeNull();
  });

  it("names the profile the client prefers after a No", () => {
    const result = riskResult({ ...emptyRiskProfile(), answers: answered("last"), agrees: false, preferredProfile: "Balanced" });
    expect(result.profile).toBe("Aggressive");
    expect(result).toMatchObject({ agrees: false, preferred: "Balanced" });
  });
});
