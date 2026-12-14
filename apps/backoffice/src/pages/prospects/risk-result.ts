import {
  abilityQuestions,
  abilityRanges,
  bandNames,
  profileNames,
  riskScores,
  toleranceQuestions,
  toleranceRanges,
  type FormRiskProfile,
  type RiskQuestion,
} from "../onboarding/risk-profiling";

/** One scored part of the questionnaire as its card shows it: the score so far, out of the most it can be, and its band. */
export type PartResult = {
  score: number;
  outOf: number;
  /** The band's name once every question of the part is answered, else null. */
  band: string | null;
  /** The band's range, such as "25-34". */
  range: string | null;
  /** Questions of the part not answered yet. */
  left: number;
};

export type RiskResult = {
  ability: PartResult;
  tolerance: PartResult;
  /** The profile the firm's matrix gives once both parts are answered. */
  profile: string | null;
  /** The client's answer to the declaration: agrees, doesn't (with the profile they prefer), or not said. */
  agrees: boolean | null;
  preferred: string | null;
};

const most = (questions: RiskQuestion[]) =>
  questions.reduce((sum, question) => sum + Math.max(0, ...question.options.map((one) => one.score)), 0);

const unanswered = (questions: RiskQuestion[], answers: Record<string, string>) =>
  questions.filter((question) => !question.options.some((one) => one.value === answers[question.id])).length;

/**
 * The three cards on top of a holder's Risk Profiling Questionnaire on the Forms tab (13 Dec 2026, the user: "upar card
 * ho client ki risk matrix, k card ho = Your risk ability / Your risk tolerance / Risk profile and client declaration";
 * mockup approved "Point 5 mockup is fine, build it"). Read off the same scoring as the questionnaire and its print.
 */
export function riskResult(profile: FormRiskProfile): RiskResult {
  const scores = riskScores(profile);
  return {
    ability: {
      score: scores.ability,
      outOf: most(abilityQuestions),
      band: scores.abilityBand ? bandNames[scores.abilityBand] : null,
      range: scores.abilityBand ? abilityRanges[scores.abilityBand] : null,
      left: unanswered(abilityQuestions, profile.answers),
    },
    tolerance: {
      score: scores.tolerance,
      outOf: most(toleranceQuestions),
      band: scores.toleranceBand ? bandNames[scores.toleranceBand] : null,
      range: scores.toleranceBand ? toleranceRanges[scores.toleranceBand] : null,
      left: unanswered(toleranceQuestions, profile.answers),
    },
    profile: scores.profile ? profileNames[scores.profile] : null,
    agrees: profile.agrees,
    preferred: profile.agrees === false ? profile.preferredProfile?.trim() || null : null,
  };
}
