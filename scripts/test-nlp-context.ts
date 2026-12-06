import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import {
  NLP_CONFIG,
  analyzeResumeSection,
  splitEvidenceStatements,
  extractActionVerbs,
  extractNumericEvidence,
  tokenizeResumeText,
  matchSectionVocabulary,
  resolveVocabularyOverlaps,
  analyzeSectionContext,
} from "@/lib/nlp";

import type {
  NLPSection,
  EvidenceContext,
  VocabularyLookup,
  SkillEvidence,
} from "@/lib/nlp";

import type {
  SkillMatch,
} from "@/lib/knowledge";

let passed = 0;
let failed = 0;

async function test(
  name: string,
  run: () => void | Promise<void>
): Promise<void> {
  try {
    await run();

    passed++;

    console.log("PASS - " + name);
  } catch (error) {
    failed++;

    console.error("FAIL - " + name);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

function mockSkill(
  label: string,
  id: string
): SkillMatch {
  return {
    id,
    source_id: "test-source",
    external_id: id,
    label,

    normalized_label:
      label.toLowerCase(),

    skill_type: "skill",
    reuse_level: null,
    description: null,
    status: "active",
    metadata: {},
    matched_alias: label,
    match_type: "preferred",
    match_priority: 100,
  };
}

const powerBI =
  mockSkill("Power BI", "bi-1");

const skills = new Map<
  string,
  SkillMatch[]
>([
  [
    "python",
    [mockSkill("Python", "python-1")],
  ],
  [
    "sql",
    [mockSkill("SQL", "sql-1")],
  ],
  [
    "javascript",
    [
      mockSkill(
        "JavaScript",
        "javascript-1"
      ),
    ],
  ],
  [
    "c++",
    [mockSkill("C++", "cpp-1")],
  ],
  [
    "power bi",
    [powerBI],
  ],
  [
    "microsoft power bi",
    [powerBI],
  ],
  [
    "project management",
    [
      mockSkill(
        "Project Management",
        "pm-1"
      ),
    ],
  ],
]);

const lookup: VocabularyLookup =
  async (terms) =>
    terms.map((term) => ({
      normalizedTerm: term,
      matches: skills.get(term) ?? [],
    }));

async function analyze(
  text: string,
  section: NLPSection = "experience"
) {
  return analyzeResumeSection(
    {
      text,
      section,
    },
    lookup
  );
}

async function getEvidence(
  text: string,
  section: NLPSection,
  term: string = "python"
): Promise<SkillEvidence> {
  const result = await analyze(
    text,
    section
  );

  const evidence =
    result.context.evidence.find(
      (item) =>
        item.phrase.normalized === term
    );

  assert.ok(
    evidence,
    "Expected evidence for " + term
  );

  return evidence;
}

async function expectContext(
  text: string,
  section: NLPSection,
  expected: EvidenceContext,
  term: string = "python"
): Promise<void> {
  const evidence = await getEvidence(
    text,
    section,
    term
  );

  assert.equal(
    evidence.evidence.context,
    expected
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - NLP CONTEXT TESTS\n"
  );

  await test(
    "Listed skill recognition",
    async () => {
      await expectContext(
        "Python, SQL",
        "skills",
        "listed"
      );
    }
  );

  await test(
    "Demonstrated experience",
    async () => {
      await expectContext(
        "Developed applications using Python.",
        "experience",
        "demonstrated"
      );
    }
  );

  await test(
    "Demonstrated project experience",
    async () => {
      await expectContext(
        "Built applications using Python.",
        "projects",
        "demonstrated"
      );
    }
  );

  await test(
    "Volunteer practical experience",
    async () => {
      await expectContext(
        "Created reports using Python.",
        "volunteer",
        "demonstrated"
      );
    }
  );

  await test(
    "Education evidence",
    async () => {
      await expectContext(
        "Python programming",
        "education",
        "studied"
      );
    }
  );

  await test(
    "Certification evidence",
    async () => {
      await expectContext(
        "Python certification",
        "certifications",
        "studied"
      );
    }
  );

  await test(
    "Training evidence",
    async () => {
      await expectContext(
        "Completed training in Python.",
        "training",
        "studied"
      );
    }
  );

  await test(
    "Learning in experience section",
    async () => {
      await expectContext(
        "Completed a course in Python.",
        "experience",
        "studied"
      );
    }
  );

  await test(
    "Current learning recognition",
    async () => {
      await expectContext(
        "Currently learning Python.",
        "summary",
        "studied"
      );
    }
  );

  await test(
    "Aspirational learning",
    async () => {
      await expectContext(
        "Interested in learning Python.",
        "summary",
        "aspirational"
      );
    }
  );

  await test(
    "Future learning intention",
    async () => {
      await expectContext(
        "Plan to learn Python.",
        "summary",
        "aspirational"
      );
    }
  );

  await test(
    "Willingness to learn",
    async () => {
      await expectContext(
        "Willing to learn Python.",
        "summary",
        "aspirational"
      );
    }
  );

  await test(
    "No experience negation",
    async () => {
      await expectContext(
        "No experience with Python.",
        "experience",
        "negated"
      );
    }
  );

  await test(
    "Never used negation",
    async () => {
      await expectContext(
        "Never used Python.",
        "experience",
        "negated"
      );
    }
  );

  await test(
    "Lack of knowledge negation",
    async () => {
      await expectContext(
        "Lack of knowledge of Python.",
        "summary",
        "negated"
      );
    }
  );

  await test(
    "Unfamiliar skill negation",
    async () => {
      await expectContext(
        "Unfamiliar with Python.",
        "summary",
        "negated"
      );
    }
  );

  await test(
    "Negation overrides skills section",
    async () => {
      await expectContext(
        "No experience with Python.",
        "skills",
        "negated"
      );
    }
  );

  await test(
    "Incidental team reference",
    async () => {
      await expectContext(
        "Collaborated with the Python development team.",
        "experience",
        "incidental"
      );
    }
  );

  await test(
    "Observation is incidental",
    async () => {
      await expectContext(
        "Observed Python developers.",
        "experience",
        "incidental"
      );
    }
  );

  await test(
    "Claimed proficiency",
    async () => {
      await expectContext(
        "Proficient in Python.",
        "summary",
        "listed"
      );
    }
  );

  await test(
    "Unknown evidence context",
    async () => {
      await expectContext(
        "Python",
        "unknown",
        "unknown"
      );
    }
  );

  await test(
    "No action does not demonstrate experience",
    async () => {
      await expectContext(
        "Python",
        "experience",
        "unknown"
      );
    }
  );

  await test(
    "Negation does not cross sentences",
    async () => {
      await expectContext(
        "No experience with SQL. Developed applications using Python.",
        "experience",
        "demonstrated"
      );
    }
  );

  await test(
    "Negation does not cross contrast boundary",
    async () => {
      await expectContext(
        "No experience with SQL but developed applications using Python.",
        "experience",
        "demonstrated"
      );
    }
  );

  await test(
    "Negation does not cross lines",
    async () => {
      await expectContext(
        "No experience with SQL\nDeveloped applications using Python.",
        "experience",
        "demonstrated"
      );
    }
  );

  await test(
    "Negation flag retained",
    async () => {
      const item = await getEvidence(
        "Never used Python.",
        "experience"
      );

      assert.equal(
        item.evidence.negated,
        true
      );
    }
  );

  await test(
    "Action verb extraction",
    () => {
      const result = tokenizeResumeText(
        "Developed and implemented systems."
      );

      assert.deepEqual(
        extractActionVerbs(
          result.tokens
        ),
        [
          "developed",
          "implemented",
        ]
      );
    }
  );

  await test(
    "Repeated action verbs deduplicated",
    () => {
      const result = tokenizeResumeText(
        "Developed and developed systems."
      );

      assert.deepEqual(
        extractActionVerbs(
          result.tokens
        ),
        ["developed"]
      );
    }
  );

  await test(
    "Technical term is not split into sentences",
    () => {
      const statements =
        splitEvidenceStatements({
          section: "experience",
          text:
            "Developed Node.js applications. Built APIs.",
        });

      assert.equal(
        statements.length,
        2
      );

      assert.ok(
        statements[0].text.includes(
          "Node.js"
        )
      );
    }
  );

  await test(
    "Percentage achievement candidate",
    async () => {
      const item = await getEvidence(
        "Used Python and reduced processing time by 30%.",
        "experience"
      );

      assert.ok(
        item.numericEvidence.some(
          (number) =>
            number.text === "30%" &&
            number.achievementCandidate
        )
      );
    }
  );

  await test(
    "Currency achievement candidate",
    async () => {
      const item = await getEvidence(
        "Used Python and saved $50,000.",
        "experience"
      );

      assert.ok(
        item.numericEvidence.some(
          (number) =>
            number.text === "$50,000" &&
            number.achievementCandidate
        )
      );
    }
  );

  await test(
    "Numeric expression without outcome is not achievement",
    async () => {
      const item = await getEvidence(
        "Used Python in 5 projects.",
        "experience"
      );

      assert.ok(
        item.numericEvidence.some(
          (number) =>
            number.text === "5"
        )
      );

      assert.ok(
        item.numericEvidence.every(
          (number) =>
            !number.achievementCandidate
        )
      );
    }
  );

  await test(
    "Calendar years excluded",
    async () => {
      const item = await getEvidence(
        "Used Python in 2025.",
        "experience"
      );

      assert.equal(
        item.numericEvidence.length,
        0
      );
    }
  );

  await test(
    "Full dates excluded",
    async () => {
      const item = await getEvidence(
        "Used Python on 2026-12-06.",
        "experience"
      );

      assert.equal(
        item.numericEvidence.length,
        0
      );
    }
  );

  await test(
    "Experience duration is not achievement",
    async () => {
      const item = await getEvidence(
        "Used Python for 3 years.",
        "experience"
      );

      assert.ok(
        item.numericEvidence.some(
          (number) =>
            number.text === "3 years" &&
            !number.achievementCandidate
        )
      );
    }
  );

  await test(
    "Phone-like number excluded",
    () => {
      const statements =
        splitEvidenceStatements({
          section: "experience",
          text: "Contact 9999999999",
        });

      assert.equal(
        extractNumericEvidence(
          statements[0]
        ).length,
        0
      );
    }
  );

  await test(
    "Header numbers excluded",
    () => {
      const statements =
        splitEvidenceStatements({
          section: "header",
          text: "Contact 1234567890",
        });

      assert.equal(
        extractNumericEvidence(
          statements[0]
        ).length,
        0
      );
    }
  );

  await test(
    "Negated evidence receives no achievement candidate",
    async () => {
      const item = await getEvidence(
        "Never used Python to reduce costs by 20%.",
        "experience"
      );

      assert.equal(
        item.evidence.context,
        "negated"
      );

      assert.ok(
        item.numericEvidence.every(
          (number) =>
            !number.achievementCandidate
        )
      );
    }
  );

  await test(
    "Overlapping aliases of same skill deduplicated",
    async () => {
      const result = await analyze(
        "Microsoft Power BI",
        "skills"
      );

      assert.equal(
        result.context.evidence.length,
        1
      );

      assert.equal(
        result.context.evidence[0]
          .phrase.normalized,
        "microsoft power bi"
      );

      assert.equal(
        result.removedOverlappingMatches,
        1
      );
    }
  );

  await test(
    "Distinct overlapping skills preserved",
    async () => {
      const customLookup: VocabularyLookup =
        async (terms) =>
          terms.map((term) => ({
            normalizedTerm: term,

            matches:
              term === "power bi"
                ? [
                    mockSkill(
                      "Power BI",
                      "source-a"
                    ),
                  ]
                : term === "microsoft power bi"
                  ? [
                      mockSkill(
                        "Microsoft Power BI",
                        "source-b"
                      ),
                    ]
                  : [],
          }));

      const result =
        await analyzeResumeSection(
          {
            section: "skills",
            text: "Microsoft Power BI",
          },
          customLookup
        );

      assert.equal(
        result.context.evidence.length,
        2
      );
    }
  );

  await test(
    "Separate occurrences preserved",
    async () => {
      const result = await analyze(
        "Used Python. Developed Python applications."
      );

      assert.equal(
        result.context.evidence.length,
        2
      );
    }
  );

  await test(
    "Original evidence offsets preserved",
    async () => {
      const text =
        "Developed applications using Python.";

      const result = await analyze(text);

      for (
        const item of result.context.evidence
      ) {
        assert.equal(
          text.slice(
            item.evidence.start,
            item.evidence.end
          ),
          item.evidence.text
        );
      }
    }
  );

  await test(
    "Maximum evidence length respected",
    async () => {
      const text =
        "Developed Python applications " +
        "additional information ".repeat(40);

      const result = await analyze(text);

      assert.ok(
        result.context.evidence.length > 0
      );

      assert.ok(
        result.context.evidence.every(
          (item) =>
            item.evidence.text.length <=
            NLP_CONFIG.limits
              .maximumEvidenceLength
        )
      );
    }
  );

  await test(
    "Unknown vocabulary does not fabricate evidence",
    async () => {
      const result = await analyze(
        "Developed unknownskillxyz."
      );

      assert.equal(
        result.context.evidenceCount,
        0
      );
    }
  );

  await test(
    "Empty section analysis",
    async () => {
      const result = await analyze("");

      assert.equal(
        result.context.evidenceCount,
        0
      );

      assert.equal(
        result.context.statementCount,
        0
      );
    }
  );

  await test(
    "Header produces no skill evidence",
    async () => {
      const result = await analyze(
        "Python Developer",
        "header"
      );

      assert.equal(
        result.context.evidenceCount,
        0
      );
    }
  );

  await test(
    "Context counts are consistent",
    async () => {
      const result = await analyze(
        "Used Python. Never used SQL."
      );

      const total = Object.values(
        result.context.counts
      ).reduce(
        (sum, count) => sum + count,
        0
      );

      assert.equal(
        total,
        result.context.evidenceCount
      );

      assert.equal(
        result.context.counts.demonstrated,
        1
      );

      assert.equal(
        result.context.counts.negated,
        1
      );
    }
  );

  await test(
    "Source vocabulary retained",
    async () => {
      const item = await getEvidence(
        "Used Python.",
        "experience"
      );

      assert.equal(
        item.vocabulary[0].id,
        "python-1"
      );

      assert.equal(
        item.vocabulary[0].source_id,
        "test-source"
      );
    }
  );

  await test(
    "Invalid phrase offsets ignored",
    async () => {
      const input = {
        section: "skills" as const,
        text: "Python",
      };

      const vocabulary =
        await matchSectionVocabulary(
          input,
          lookup
        );

      const invalid = {
        ...vocabulary,

        matches: vocabulary.matches.map(
          (match) => ({
            ...match,

            phrase: {
              ...match.phrase,
              start: -1,
            },
          })
        ),
      };

      const result =
        analyzeSectionContext(
          input,
          invalid
        );

      assert.equal(
        result.evidenceCount,
        0
      );
    }
  );

  await test(
    "Overlap resolution is deterministic",
    async () => {
      const vocabulary =
        await matchSectionVocabulary(
          {
            section: "skills",
            text:
              "Microsoft Power BI, Python",
          },
          lookup
        );

      assert.deepEqual(
        resolveVocabularyOverlaps(
          vocabulary
        ),
        resolveVocabularyOverlaps(
          vocabulary
        )
      );
    }
  );

  await test(
    "Complete analysis is deterministic",
    async () => {
      const text =
        "Used Python and reduced costs by 30%.";

      assert.deepEqual(
        await analyze(text),
        await analyze(text)
      );
    }
  );

  await test(
    "Truncated analysis produces warning",
    async () => {
      const result = await analyze(
        "Python SQL ".repeat(1000),
        "skills"
      );

      assert.equal(
        result.vocabulary.truncated,
        true
      );

      assert.ok(
        result.warnings.some(
          (warning) =>
            warning.code ===
            "NLP_CANDIDATES_TRUNCATED"
        )
      );
    }
  );

  console.log(
    "\nNLP CONTEXT PERFORMANCE BASELINE"
  );

  const sample = [
    "Developed applications using Python.",
    "Used SQL and reduced query time by 30%.",
    "Created Microsoft Power BI dashboards.",
    "Never used JavaScript.",
    "Completed training in C++.",
    "Managed project management activities.",
  ].join("\n");

  const largeSample =
    Array.from(
      { length: 10 },
      () => sample
    ).join("\n");

  await analyze(largeSample);

  const durations: number[] = [];

  let evidenceCount = 0;

  for (
    let index = 0;
    index < 20;
    index++
  ) {
    const start = performance.now();

    const result =
      await analyze(largeSample);

    durations.push(
      performance.now() - start
    );

    evidenceCount =
      result.context.evidenceCount;
  }

  const average =
    durations.reduce(
      (sum, value) => sum + value,
      0
    ) / durations.length;

  const sorted = [
    ...durations,
  ].sort((a, b) => a - b);

  const p95 =
    sorted[
      Math.ceil(
        sorted.length * 0.95
      ) - 1
    ];

  console.log(
    "Input characters: " +
      largeSample.length.toLocaleString()
  );

  console.log(
    "Evidence records: " +
      evidenceCount
  );

  console.log(
    "Average: " +
      average.toFixed(2) +
      " ms"
  );

  console.log(
    "P95: " +
      p95.toFixed(2) +
      " ms"
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "NLP CONTEXT TEST SUMMARY"
  );

  console.log(
    "Total tests: " +
      (passed + failed)
  );

  console.log("Passed: " + passed);
  console.log("Failed: " + failed);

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
}

main().catch((error) => {
  console.error(error);

  process.exitCode = 1;
});