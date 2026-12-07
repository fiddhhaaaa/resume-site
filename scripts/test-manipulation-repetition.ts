import assert from "node:assert/strict";

import {
  MANIPULATION_CONFIG,

  detectKeywordStuffing,

  findDuplicateContent,

  detectDuplicateContent,

  calculateSkillRepetition,

  detectRepeatedSkills,

  finalizeManipulationFindings,

  summarizeManipulationFindings,
} from "@/lib/manipulation";

import type {
  ManipulationFinding,

  DuplicateContentLine,

  RecognizedSkillOccurrence,

  SkillRepetitionInput,
} from "@/lib/manipulation";

let passed = 0;
let failed = 0;

function test(
  name: string,
  run: () => void
): void {
  try {
    run();

    passed++;

    console.log(
      "PASS - " + name
    );
  } catch (error) {
    failed++;

    console.error(
      "FAIL - " + name
    );

    console.error(error);
  }
}

function analyzeKeywords(
  text: string,
  reliable = true
) {
  return detectKeywordStuffing({
    text,

    section: "skills",

    extractionReliable: reliable,
  });
}

function duplicateLines(
  count: number
): DuplicateContentLine[] {
  return Array.from(
    { length: count },

    (_, index) => ({
      text:
        "Developed scalable backend services using Python and SQL",

      lineIndex: index,

      section: "experience",
    })
  );
}

function skillInput(
  skillIds: string[]
): SkillRepetitionInput {
  const occurrences:
    RecognizedSkillOccurrence[] =
      skillIds.map(
        (skillId, index) => ({
          skillId,

          sourceId: "esco",

          sectionId: "skills",

          start: index * 10,

          end: index * 10 + 5,
        })
      );

  return {
    sectionId: "skills",

    sectionTokenCount: 40,

    occurrences,

    extractionReliable: true,

    recognitionComplete: true,
  };
}

const repeatedSkills =
  skillInput([
    "python",
    "sql",
    "excel",
    "python",
    "sql",
    "excel",
    "python",
    "sql",
    "excel",
    "python",
    "sql",
    "excel",
  ]);

console.log(
  "\nPOSTING GLOBAL - MANIPULATION REPETITION TESTS\n"
);

// --------------------------------------------------
// KEYWORD STUFFING
// --------------------------------------------------

test(
  "Ordinary resume content is not flagged",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "Developed Python APIs and maintained PostgreSQL databases."
      ),
      []
    );
  }
);

test(
  "Empty content is safe",
  () => {
    assert.deepEqual(
      analyzeKeywords(""),
      []
    );
  }
);

test(
  "Consecutive keyword repetition is detected",
  () => {
    const result =
      analyzeKeywords(
        "Python Python Python Python"
      );

    assert.equal(
      result.length,
      1
    );

    assert.equal(
      result[0].id,
      "consecutive-keyword-repetition"
    );
  }
);

test(
  "Consecutive repetition is observed evidence",
  () => {
    const result =
      analyzeKeywords(
        "SQL SQL SQL SQL"
      );

    assert.equal(
      result[0].evidenceStatus,
      "observed"
    );
  }
);

test(
  "Consecutive repetition does not trigger penalties",
  () => {
    const result =
      analyzeKeywords(
        "Python Python Python Python"
      );

    assert.equal(
      result[0].penaltyEligible,
      false
    );
  }
);

test(
  "Common repeated words are ignored",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "the the the the the the"
      ),
      []
    );
  }
);

test(
  "Numeric repetition is ignored",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "2026 2026 2026 2026"
      ),
      []
    );
  }
);

test(
  "Unreliable extraction blocks keyword findings",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "Python Python Python Python",
        false
      ),
      []
    );
  }
);

test(
  "Truncated input blocks keyword findings",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "Python ".repeat(40000)
      ),
      []
    );
  }
);

test(
  "High nonconsecutive frequency is detected",
  () => {
    const result =
      analyzeKeywords(
        "Python development ".repeat(30)
      );

    assert.ok(
      result.some(
        (item) =>
          item.id ===
          "excessive-keyword-frequency"
      )
    );
  }
);

test(
  "High frequency remains suspected evidence",
  () => {
    const result =
      analyzeKeywords(
        "Python development ".repeat(30)
      );

    assert.equal(
      result[0].evidenceStatus,
      "suspected"
    );

    assert.equal(
      result[0].penaltyEligible,
      false
    );
  }
);

test(
  "Short nonconsecutive content is not flagged",
  () => {
    assert.deepEqual(
      analyzeKeywords(
        "Python development ".repeat(8)
      ),
      []
    );
  }
);

test(
  "Consecutive repetition is not reported twice",
  () => {
    const result =
      analyzeKeywords(
        "Python ".repeat(60)
      );

    assert.equal(
      result.length,
      1
    );
  }
);

test(
  "Keyword findings do not expose raw repeated words",
  () => {
    const result =
      analyzeKeywords(
        "PrivateIdentifier ".repeat(10)
      );

    assert.equal(
      JSON.stringify(result)
        .includes("PrivateIdentifier"),
      false
    );
  }
);

// --------------------------------------------------
// DUPLICATE CONTENT
// --------------------------------------------------

test(
  "Three identical statements are detected",
  () => {
    const groups =
      findDuplicateContent(
        duplicateLines(3)
      );

    assert.equal(
      groups.length,
      1
    );

    assert.equal(
      groups[0].count,
      3
    );
  }
);

test(
  "Two repeated statements remain below threshold",
  () => {
    assert.deepEqual(
      findDuplicateContent(
        duplicateLines(2)
      ),
      []
    );
  }
);

test(
  "Short repeated headings are ignored",
  () => {
    const lines =
      duplicateLines(5).map(
        (line) => ({
          ...line,
          text: "Technical Skills",
        })
      );

    assert.deepEqual(
      findDuplicateContent(lines),
      []
    );
  }
);

test(
  "Duplicate matching ignores case",
  () => {
    const lines =
      duplicateLines(3);

    lines[1].text =
      lines[1].text.toUpperCase();

    assert.equal(
      findDuplicateContent(lines)
        .length,
      1
    );
  }
);

test(
  "Duplicate matching ignores bullet markers",
  () => {
    const lines =
      duplicateLines(3);

    lines[1].text =
      "• " + lines[1].text;

    lines[2].text =
      "- " + lines[2].text;

    assert.equal(
      findDuplicateContent(lines)
        .length,
      1
    );
  }
);

test(
  "Different sections are analyzed separately",
  () => {
    const lines =
      duplicateLines(3);

    lines[1].section =
      "projects";

    lines[2].section =
      "education";

    assert.deepEqual(
      findDuplicateContent(lines),
      []
    );
  }
);

test(
  "Repeated physical line identifiers are counted once",
  () => {
    const lines =
      duplicateLines(3).map(
        (line) => ({
          ...line,
          lineIndex: 0,
        })
      );

    assert.deepEqual(
      findDuplicateContent(lines),
      []
    );
  }
);

test(
  "Duplicate evidence preserves line positions",
  () => {
    const groups =
      findDuplicateContent(
        duplicateLines(3)
      );

    assert.deepEqual(
      groups[0].lineIndices,
      [0, 1, 2]
    );
  }
);

test(
  "Unreliable extraction blocks duplicate findings",
  () => {
    assert.deepEqual(
      detectDuplicateContent(
        duplicateLines(3),
        false
      ),
      []
    );
  }
);

test(
  "Duplicate content produces observed evidence",
  () => {
    const result =
      detectDuplicateContent(
        duplicateLines(3),
        true
      );

    assert.equal(
      result[0].evidenceStatus,
      "observed"
    );
  }
);

test(
  "Duplicate findings do not apply penalties",
  () => {
    const result =
      detectDuplicateContent(
        duplicateLines(3),
        true
      );

    assert.equal(
      result[0].penaltyEligible,
      false
    );
  }
);

test(
  "Duplicate findings do not contain original statements",
  () => {
    const result =
      detectDuplicateContent(
        duplicateLines(3),
        true
      );

    assert.equal(
      JSON.stringify(result)
        .includes(
          "Developed scalable backend services"
        ),
      false
    );
  }
);

test(
  "Duplicate analysis does not mutate input",
  () => {
    const lines =
      duplicateLines(3);

    const before =
      JSON.stringify(lines);

    findDuplicateContent(lines);

    assert.equal(
      JSON.stringify(lines),
      before
    );
  }
);

test(
  "Excessive line counts are rejected",
  () => {
    assert.deepEqual(
      findDuplicateContent(
        duplicateLines(
          MANIPULATION_CONFIG.limits
            .maximumLines + 1
        )
      ),
      []
    );
  }
);

// --------------------------------------------------
// RECOGNIZED SKILL REPETITION
// --------------------------------------------------

test(
  "Skill occurrence count is correct",
  () => {
    const result =
      calculateSkillRepetition(
        repeatedSkills
      );

    assert.equal(
      result?.totalOccurrences,
      12
    );
  }
);

test(
  "Unique skills are counted correctly",
  () => {
    const result =
      calculateSkillRepetition(
        repeatedSkills
      );

    assert.equal(
      result?.uniqueSkills,
      3
    );
  }
);

test(
  "Repeated skill occurrences are counted correctly",
  () => {
    const result =
      calculateSkillRepetition(
        repeatedSkills
      );

    assert.equal(
      result?.repeatedOccurrences,
      9
    );
  }
);

test(
  "Skill repetition ratio is correct",
  () => {
    const result =
      calculateSkillRepetition(
        repeatedSkills
      );

    assert.equal(
      result?.repetitionRatio,
      0.75
    );
  }
);

test(
  "Maximum skill frequency is correct",
  () => {
    const result =
      calculateSkillRepetition(
        repeatedSkills
      );

    assert.equal(
      result?.maximumOccurrences,
      4
    );
  }
);

test(
  "Excessive recognized skill repetition is detected",
  () => {
    assert.equal(
      detectRepeatedSkills(
        repeatedSkills
      ).length,
      1
    );
  }
);

test(
  "Unique skill lists are not flagged",
  () => {
    assert.deepEqual(
      detectRepeatedSkills(
        skillInput([
          "python",
          "sql",
          "excel",
          "java",
          "html",
          "css",
          "git",
          "react",
          "docker",
          "linux",
        ])
      ),
      []
    );
  }
);

test(
  "Incomplete recognition blocks findings",
  () => {
    assert.deepEqual(
      detectRepeatedSkills({
        ...repeatedSkills,

        recognitionComplete: false,
      }),
      []
    );
  }
);

test(
  "Unreliable extraction blocks skill findings",
  () => {
    assert.deepEqual(
      detectRepeatedSkills({
        ...repeatedSkills,

        extractionReliable: false,
      }),
      []
    );
  }
);

test(
  "Mixed source occurrences are rejected",
  () => {
    const input =
      structuredClone(
        repeatedSkills
      );

    const occurrences =
      input.occurrences.map(
        (item, index) => ({
          ...item,

          sourceId:
            index === 0
              ? "onet"
              : item.sourceId,
        })
      );

    assert.equal(
      calculateSkillRepetition({
        ...input,
        occurrences,
      }),
      null
    );
  }
);

test(
  "Duplicate physical spans are counted once",
  () => {
    const result =
      calculateSkillRepetition({
        ...repeatedSkills,

        occurrences: [
          ...repeatedSkills.occurrences,

          repeatedSkills.occurrences[0],
        ],
      });

    assert.equal(
      result?.totalOccurrences,
      12
    );
  }
);

test(
  "Invalid skill spans are rejected",
  () => {
    const input =
      skillInput(["python"]);

    assert.equal(
      calculateSkillRepetition({
        ...input,

        occurrences: [
          {
            ...input.occurrences[0],

            start: -1,
          },
        ],
      }),
      null
    );
  }
);

test(
  "Cross-section occurrences are rejected",
  () => {
    const input =
      skillInput(["python"]);

    assert.equal(
      calculateSkillRepetition({
        ...input,

        occurrences: [
          {
            ...input.occurrences[0],

            sectionId: "experience",
          },
        ],
      }),
      null
    );
  }
);

test(
  "Short sections are not flagged",
  () => {
    assert.deepEqual(
      detectRepeatedSkills({
        ...repeatedSkills,

        sectionTokenCount: 15,
      }),
      []
    );
  }
);

test(
  "Empty recognized skill evidence is safe",
  () => {
    const result =
      calculateSkillRepetition(
        skillInput([])
      );

    assert.equal(
      result?.repetitionRatio,
      0
    );
  }
);

test(
  "Skill findings remain advisory",
  () => {
    const result =
      detectRepeatedSkills(
        repeatedSkills
      );

    assert.equal(
      result[0].penaltyEligible,
      false
    );

    assert.equal(
      result[0].evidenceStatus,
      "suspected"
    );
  }
);

test(
  "Skill analysis does not mutate input",
  () => {
    const before =
      JSON.stringify(
        repeatedSkills
      );

    calculateSkillRepetition(
      repeatedSkills
    );

    detectRepeatedSkills(
      repeatedSkills
    );

    assert.equal(
      JSON.stringify(
        repeatedSkills
      ),
      before
    );
  }
);

// --------------------------------------------------
// FINDING AGGREGATION
// --------------------------------------------------

const baseFindings = [
  ...analyzeKeywords(
    "Python Python Python Python"
  ),

  ...detectDuplicateContent(
    duplicateLines(3),
    true
  ),

  ...detectRepeatedSkills(
    repeatedSkills
  ),
];

test(
  "Findings are aggregated correctly",
  () => {
    assert.equal(
      finalizeManipulationFindings(
        baseFindings
      ).length,
      3
    );
  }
);

test(
  "Duplicate finding identifiers are removed",
  () => {
    assert.equal(
      finalizeManipulationFindings([
        ...baseFindings,
        ...baseFindings,
      ]).length,
      3
    );
  }
);

test(
  "Finding limits are enforced",
  () => {
    assert.equal(
      finalizeManipulationFindings(
        baseFindings,
        2
      ).length,
      2
    );
  }
);

test(
  "Invalid finding limits are rejected",
  () => {
    assert.throws(
      () =>
        finalizeManipulationFindings(
          baseFindings,
          0
        )
    );
  }
);

test(
  "Warnings appear before informational findings",
  () => {
    const result =
      finalizeManipulationFindings(
        baseFindings
      );

    assert.equal(
      result[0].severity,
      "warning"
    );

    assert.equal(
      result[2].severity,
      "informational"
    );
  }
);

test(
  "Aggregation disables unsupported penalties",
  () => {
    const unsafe:
      ManipulationFinding = {
        ...baseFindings[0],

        penaltyEligible: true,
      };

    const result =
      finalizeManipulationFindings([
        unsafe,
      ]);

    assert.equal(
      result[0].penaltyEligible,
      false
    );
  }
);

test(
  "Evidence output is bounded",
  () => {
    const result =
      finalizeManipulationFindings([
        {
          ...baseFindings[0],

          evidence:
            Array.from(
              { length: 20 },

              () => ({
                type: "test",

                count: 1,

                section: null,

                lineIndices: [
                  0, 1, 2, 3, 4,
                  5, 6, 7, 8, 9,
                ],
              })
            ),
        },
      ]);

    assert.equal(
      result[0].evidence.length,
      5
    );

    assert.equal(
      result[0].evidence[0]
        .lineIndices.length,
      5
    );
  }
);

test(
  "Finding summary counts are correct",
  () => {
    const result =
      summarizeManipulationFindings(
        baseFindings
      );

    assert.equal(
      result.findingCount,
      3
    );

    assert.equal(
      result.warningCount,
      2
    );

    assert.equal(
      result.informationalCount,
      1
    );

    assert.equal(
      result.observedCount,
      2
    );

    assert.equal(
      result.suspectedCount,
      1
    );

    assert.equal(
      result.penaltyEligibleCount,
      0
    );
  }
);

test(
  "Empty finding summary is safe",
  () => {
    assert.equal(
      summarizeManipulationFindings([])
        .findingCount,
      0
    );
  }
);

test(
  "Finding aggregation does not mutate input",
  () => {
    const before =
      JSON.stringify(
        baseFindings
      );

    finalizeManipulationFindings(
      baseFindings
    );

    assert.equal(
      JSON.stringify(
        baseFindings
      ),
      before
    );
  }
);

test(
  "Finding aggregation is deterministic",
  () => {
    assert.deepEqual(
      finalizeManipulationFindings(
        baseFindings
      ),

      finalizeManipulationFindings(
        [...baseFindings].reverse()
      )
    );
  }
);

console.log(
  "\n========================================"
);

console.log(
  "MANIPULATION REPETITION TEST SUMMARY"
);

console.log(
  "Total tests: " +
    (passed + failed)
);

console.log(
  "Passed: " + passed
);

console.log(
  "Failed: " + failed
);

console.log(
  "Status: " +
    (
      failed === 0
        ? "SUCCESS"
        : "FAILED"
    )
);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}