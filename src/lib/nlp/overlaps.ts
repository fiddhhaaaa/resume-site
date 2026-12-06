import type {
  VocabularyMatch,
  VocabularyResult,
} from "./vocabulary";

export interface OverlapResolutionResult {
  vocabulary: VocabularyResult;
  removedMatches: number;
  removedSkillReferences: number;
}

function overlaps(
  first: VocabularyMatch,
  second: VocabularyMatch
): boolean {
  return (
    first.phrase.section ===
      second.phrase.section &&
    first.phrase.start <
      second.phrase.end &&
    second.phrase.start <
      first.phrase.end
  );
}

function comparePriority(
  first: VocabularyMatch,
  second: VocabularyMatch
): number {
  return (
    second.phrase.wordCount -
      first.phrase.wordCount ||
    (
      second.phrase.end -
      second.phrase.start
    ) -
      (
        first.phrase.end -
        first.phrase.start
      ) ||
    first.phrase.start -
      second.phrase.start ||
    first.phrase.end -
      second.phrase.end
  );
}

export function resolveVocabularyOverlaps(
  vocabulary: VocabularyResult
): OverlapResolutionResult {
  const sorted = [
    ...vocabulary.matches,
  ].sort(comparePriority);

  const retained: VocabularyMatch[] = [];

  let removedMatches = 0;
  let removedSkillReferences = 0;

  for (const candidate of sorted) {
    const acceptedSkills =
      candidate.matches.filter(
        (skill) => {
          const duplicate =
            retained.some(
              (existing) =>
                overlaps(
                  existing,
                  candidate
                ) &&
                existing.matches.some(
                  (item) =>
                    item.id === skill.id
                )
            );

          if (duplicate) {
            removedSkillReferences++;
          }

          return !duplicate;
        }
      );

    if (
      acceptedSkills.length === 0
    ) {
      removedMatches++;
      continue;
    }

    retained.push({
      phrase: candidate.phrase,
      matches: acceptedSkills,
    });
  }

  retained.sort(
    (first, second) =>
      first.phrase.start -
        second.phrase.start ||
      second.phrase.wordCount -
        first.phrase.wordCount ||
      first.phrase.end -
        second.phrase.end
  );

  return {
    vocabulary: {
      ...vocabulary,
      matches: retained,
    },

    removedMatches,

    removedSkillReferences,
  };
}