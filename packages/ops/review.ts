import {
  feasibilityFlag,
  gateReason,
  indexResearch,
  type RecordCheck,
  rejectLine,
} from "@repo/synthesis/gate";
import type {
  Candidate,
  CandidateScore,
  CurrentStateMap,
  SystemResearch,
} from "@repo/synthesis/schema";
import type { SynthesisRecord } from "@repo/synthesis/types";

// One synthesis round as the reviewer reads it, from the outputs each step
// saved (syntheses.steps) and the final result. The gate is re-applied here
// with the same code synthesis used, so each candidate shows whether it
// passed and, if not, the first rule it broke.

export interface ReviewedCandidate {
  candidate: Candidate;
  /** A low feasibility score the rubric doesn't explain: check it. */
  flag: string | null;
  /** Null when it passed the feasibility gate. */
  gate: string | null;
  /** Its line in the round's rejected list, if it was not proposed. */
  rejection: string | null;
  score: CandidateScore | null;
}

export interface RoundReview {
  candidates: ReviewedCandidate[];
  check: RecordCheck | null;
  map: CurrentStateMap | null;
  research: SystemResearch[];
}

export const reviewRound = (synthesis: SynthesisRecord): RoundReview => {
  const steps = synthesis.steps;
  const research =
    synthesis.researchSources.length > 0
      ? synthesis.researchSources
      : Object.entries(steps)
          .filter(([key]) => key.startsWith("research/"))
          .map(([, value]) => value as SystemResearch);
  const index = indexResearch(research);
  const candidates =
    (steps.candidates as { candidates: Candidate[] } | undefined)?.candidates ??
    [];
  const scores = new Map(
    (
      (steps.score as { candidates: CandidateScore[] } | undefined)
        ?.candidates ?? []
    ).map((s) => [s.id, s])
  );
  const rejections = new Map(
    synthesis.rejectedCandidates.map((r) => [r.id, r.reason])
  );
  return {
    check: (steps.record as RecordCheck | undefined) ?? null,
    map: (steps.map as CurrentStateMap | undefined) ?? null,
    research,
    candidates: candidates.map((candidate) => {
      const score = scores.get(candidate.id) ?? null;
      const broken = score ? gateReason({ candidate, score }, index) : null;
      return {
        candidate,
        score,
        flag: score ? feasibilityFlag({ candidate, score }, index) : null,
        gate: broken ? rejectLine(broken.reason, broken.detail) : null,
        rejection: rejections.get(candidate.id) ?? null,
      };
    }),
  };
};
