import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import {
  analyzeResumeDocument,
  analyzePreparedResume,
  createDocumentSections,
  mapPreparedSection,
} from "@/lib/nlp";

import type {
  DocumentSectionInput,
  VocabularyLookup,
  NLPSection,
} from "@/lib/nlp";

import type {
  PreparedResume,
  SectionId,
} from "@/lib/preprocessing";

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
    "power bi",
    [mockSkill("Power BI", "bi-1")],
  ],
]);

const lookup: VocabularyLookup =
  async (terms) =>
    terms.map((term) => ({
      normalizedTerm: term,
      matches: skills.get(term) ?? [],
    }));

function section(
  id: string,
  type: NLPSection,
  text: string
): DocumentSectionInput {
  return {
    id,
    heading: type,
    sourceSection:
      type === "header"
        ? "header"
        : "other",
    section: type,
    text,
    lineIndices: [],
  };
}

function sampleDocument():
  DocumentSectionInput[] {
  return [
    section(
      "summary-1",
      "summary",
      "Proficient in Python and SQL."
    ),

    section(
      "skills-1",
      "skills",
      "Python, SQL, Power BI"
    ),

    section(
      "experience-1",
      "experience",
      "Developed reports using SQL."
    ),

    section(
      "projects-1",
      "projects",
      "Built applications using Python."
    ),

    section(
      "training-1",
      "training",
      "Completed training in Power BI."
    ),
  ];
}

function preparedFixture(
  reliable: boolean = true
): PreparedResume {
  const sections: Array<{
    id: SectionId;
    text: string;
  }> = [
    {
      id: "skills",
      text: "Python, SQL",
    },
    {
      id: "internships",
      text: "Developed reports using SQL.",
    },
    {
      id: "volunteering",
      text: "Created reports using Python.",
    },
    {
      id: "references",
      text: "Python SQL",
    },
    {
      id: "personal-details",
      text: "Private personal information",
    },
    {
      id: "interests",
      text: "Learning Python",
    },
  ];

  return {
    original: {
      reliability: {
        status: reliable
          ? "reliable"
          : "unreliable",

        readingOrderReliable:
          reliable,

        physicalLinesVerified:
          reliable,
      },
    },

    originalText: "",

    normalizedText: "",

    lines: [],

    lineCount: 0,

    wordCount: 0,

    header: {
      name: null,

      jobTitle: {
        value: "Data Analyst",
        lineIndex: 1,
      },

      location: null,

      emails: [],

      phones: [],

      links: [],

      lines: [],

      endIndex: 2,
    },

    sections: sections.map(
      (item, index) => ({
        id: item.id,

        heading: item.id,

        headingIndex: index + 3,

        startIndex: index + 4,

        endIndex: index + 4,

        lines: [],

        text: item.text,
      })
    ),

    dates: {
      ranges: [],
      occurrences: [],
    },

    warnings: [],

    preprocessingVersion: "1.0.0",
  } as unknown as PreparedResume;
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - NLP DOCUMENT TESTS\n"
  );

  await test(
    "Empty document",
    async () => {
      const result =
        await analyzeResumeDocument(
          [],
          lookup
        );

      assert.equal(
        result.coverage.status,
        "empty"
      );

      assert.equal(
        result.skills.length,
        0
      );
    }
  );

  await test(
    "Empty document makes no lookup",
    async () => {
      let calls = 0;

      await analyzeResumeDocument(
        [],
        async () => {
          calls++;
          return [];
        }
      );

      assert.equal(calls, 0);
    }
  );

  await test(
    "Internships map to experience",
    () => {
      assert.equal(
        mapPreparedSection("internships"),
        "experience"
      );
    }
  );

  await test(
    "Volunteering maps to volunteer",
    () => {
      assert.equal(
        mapPreparedSection("volunteering"),
        "volunteer"
      );
    }
  );

  await test(
    "Publications map to additional",
    () => {
      assert.equal(
        mapPreparedSection("publications"),
        "additional"
      );
    }
  );

  await test(
    "Private and irrelevant sections excluded",
    () => {
      assert.equal(
        mapPreparedSection("references"),
        null
      );

      assert.equal(
        mapPreparedSection("personal-details"),
        null
      );

      assert.equal(
        mapPreparedSection("interests"),
        null
      );
    }
  );

  await test(
    "Prepared section conversion",
    () => {
      const result =
        createDocumentSections(
          preparedFixture()
        );

      assert.equal(result.length, 4);

      assert.deepEqual(
        result.map(
          (item) => item.section
        ),
        [
          "header",
          "skills",
          "experience",
          "volunteer",
        ]
      );
    }
  );

  await test(
    "Only professional title retained from header",
    () => {
      const result =
        createDocumentSections(
          preparedFixture()
        );

      assert.equal(
        result[0].text,
        "Data Analyst"
      );

      assert.deepEqual(
        result[0].lineIndices,
        [1]
      );
    }
  );

  await test(
    "Document sections preserved",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      assert.equal(
        result.sections.length,
        5
      );
    }
  );

  await test(
    "Document-wide terms deduplicated",
    async () => {
      const received: string[] = [];

      await analyzeResumeDocument(
        sampleDocument(),
        async (terms) => {
          received.push(...terms);

          return lookup(terms);
        }
      );

      assert.equal(
        received.length,
        new Set(received).size
      );
    }
  );

  await test(
    "Small document uses one database batch",
    async () => {
      let calls = 0;

      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          async (terms) => {
            calls++;

            return lookup(terms);
          }
        );

      assert.equal(calls, 1);

      assert.equal(
        result.coverage.lookupBatches,
        1
      );
    }
  );

  await test(
    "Skills aggregated across sections",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      assert.equal(
        result.skills.length,
        3
      );

      const python =
        result.skills.find(
          (item) =>
            item.skill.id === "python-1"
        );

      assert.ok(python);

      assert.equal(
        python.occurrenceCount,
        3
      );

      assert.equal(
        python.sections.length,
        3
      );
    }
  );

  await test(
    "Strongest context is demonstrated",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      const python =
        result.skills.find(
          (item) =>
            item.skill.id === "python-1"
        );

      assert.ok(python);

      assert.equal(
        python.strongestContext,
        "demonstrated"
      );

      assert.equal(
        python.hasDemonstratedEvidence,
        true
      );
    }
  );

  await test(
    "Listed and studied evidence retained",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      const powerBI =
        result.skills.find(
          (item) =>
            item.skill.id === "bi-1"
        );

      assert.ok(powerBI);

      assert.equal(
        powerBI.contexts.listed,
        1
      );

      assert.equal(
        powerBI.contexts.studied,
        1
      );
    }
  );

  await test(
    "Negated-only skill has no positive evidence",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "experience-1",
              "experience",
              "Never used Python."
            ),
          ],
          lookup
        );

      const python = result.skills[0];

      assert.equal(
        python.hasPositiveEvidence,
        false
      );

      assert.equal(
        python.hasNegatedEvidence,
        true
      );
    }
  );

  await test(
    "Aspirational skill has no positive evidence",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "summary-1",
              "summary",
              "Interested in learning Python."
            ),
          ],
          lookup
        );

      assert.equal(
        result.skills[0]
          .hasPositiveEvidence,
        false
      );
    }
  );

  await test(
    "Conflicting evidence explicitly flagged",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "skills-1",
              "skills",
              "Python"
            ),

            section(
              "experience-1",
              "experience",
              "Never used Python."
            ),
          ],
          lookup
        );

      assert.equal(
        result.skills[0]
          .conflictingEvidence,
        true
      );
    }
  );

  await test(
    "Repeated section types remain independent",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "experience-1",
              "experience",
              "Used Python."
            ),

            section(
              "experience-2",
              "experience",
              "Used Python."
            ),
          ],
          lookup
        );

      assert.equal(
        result.skills[0]
          .occurrenceCount,
        2
      );

      assert.deepEqual(
        result.skills[0]
          .occurrences.map(
            (item) => item.sectionId
          ),
        [
          "experience-1",
          "experience-2",
        ]
      );
    }
  );

  await test(
    "Duplicate section identifiers rejected",
    async () => {
      await assert.rejects(
        () =>
          analyzeResumeDocument(
            [
              section(
                "duplicate",
                "skills",
                "Python"
              ),

              section(
                "duplicate",
                "skills",
                "SQL"
              ),
            ],
            lookup
          ),
        /unique/
      );
    }
  );

  await test(
    "Occurrence offsets remain section relative",
    async () => {
      const inputs = sampleDocument();

      const result =
        await analyzeResumeDocument(
          inputs,
          lookup
        );

      for (const skill of result.skills) {
        for (
          const occurrence of
          skill.occurrences
        ) {
          const input = inputs.find(
            (item) =>
              item.id ===
              occurrence.sectionId
          );

          assert.ok(input);

          assert.equal(
            input.text.slice(
              occurrence.start,
              occurrence.end
            ),
            occurrence.evidence.phrase.text
          );
        }
      }
    }
  );

  await test(
    "Unknown vocabulary does not fabricate skills",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "skills-1",
              "skills",
              "unknownskillxyz"
            ),
          ],
          lookup
        );

      assert.equal(
        result.skills.length,
        0
      );

      assert.equal(
        result.coverage.unmatchedTermCount,
        1
      );
    }
  );

  await test(
    "Header and languages make no vocabulary query",
    async () => {
      let calls = 0;

      const result =
        await analyzeResumeDocument(
          [
            section(
              "header",
              "header",
              "Python Developer"
            ),

            section(
              "languages-1",
              "languages",
              "English Malayalam"
            ),
          ],
          async (terms) => {
            calls++;

            return lookup(terms);
          }
        );

      assert.equal(calls, 0);

      assert.equal(
        result.skills.length,
        0
      );
    }
  );

  await test(
    "Document candidate limit enforced",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "skills-1",
              "skills",
              "Python SQL ".repeat(1000)
            ),

            section(
              "skills-2",
              "skills",
              "Python SQL ".repeat(1000)
            ),
          ],
          lookup
        );

      assert.ok(
        result.coverage.candidateCount <=
          5000
      );

      assert.equal(
        result.coverage.status,
        "partial"
      );

      assert.equal(
        result.coverage.truncated,
        true
      );
    }
  );

  await test(
    "Document section limit enforced",
    async () => {
      const inputs = Array.from(
        { length: 101 },
        (_, index) =>
          section(
            "skills-" + index,
            "skills",
            "Python"
          )
      );

      const result =
        await analyzeResumeDocument(
          inputs,
          lookup
        );

      assert.equal(
        result.sections.length,
        100
      );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Oversized section is safely skipped",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "skills-1",
              "skills",
              "a".repeat(250001)
            ),
          ],
          lookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );

      assert.equal(
        result.sections.length,
        0
      );
    }
  );

  await test(
    "Missing lookup response marks partial coverage",
    async () => {
      const result =
        await analyzeResumeDocument(
          [
            section(
              "skills-1",
              "skills",
              "Python"
            ),
          ],
          async () => []
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Lookup failures propagate",
    async () => {
      await assert.rejects(
        () =>
          analyzeResumeDocument(
            sampleDocument(),
            async () => {
              throw new Error(
                "Database unavailable"
              );
            }
          ),
        /Database unavailable/
      );
    }
  );

  await test(
    "Prepared resume integration",
    async () => {
      const result =
        await analyzePreparedResume(
          preparedFixture(),
          lookup
        );

      assert.equal(
        result.preprocessingVersion,
        "1.0.0"
      );

      assert.equal(
        result.skills.length,
        2
      );

      assert.equal(
        result.coverage.status,
        "complete"
      );
    }
  );

  await test(
    "Unreliable source marks partial coverage",
    async () => {
      const result =
        await analyzePreparedResume(
          preparedFixture(false),
          lookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );

      assert.ok(
        result.warnings.some(
          (warning) =>
            warning.code ===
            "NLP_SOURCE_UNRELIABLE"
        )
      );
    }
  );

  await test(
    "Missing source sections marks partial coverage",
    async () => {
      const prepared = preparedFixture();

      prepared.sections = [];

      const result =
        await analyzePreparedResume(
          prepared,
          lookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Coverage counts are consistent",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      assert.equal(
        result.coverage.uniqueTermCount,

        result.coverage.matchedTermCount +
          result.coverage.unmatchedTermCount
      );
    }
  );

  await test(
    "Aggregated context counts are consistent",
    async () => {
      const result =
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        );

      for (const skill of result.skills) {
        assert.equal(
          Object.values(
            skill.contexts
          ).reduce(
            (sum, count) =>
              sum + count,
            0
          ),

          skill.occurrenceCount
        );
      }
    }
  );

  await test(
    "Document analysis is deterministic",
    async () => {
      assert.deepEqual(
        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        ),

        await analyzeResumeDocument(
          sampleDocument(),
          lookup
        )
      );
    }
  );

  console.log(
    "\nDOCUMENT NLP PERFORMANCE"
  );

  await analyzeResumeDocument(
    sampleDocument(),
    lookup
  );

  const durations: number[] = [];

  for (
    let index = 0;
    index < 20;
    index++
  ) {
    const start = performance.now();

    await analyzeResumeDocument(
      sampleDocument(),
      lookup
    );

    durations.push(
      performance.now() - start
    );
  }

  const average =
    durations.reduce(
      (sum, value) => sum + value,
      0
    ) / durations.length;

  console.log(
    "Average: " +
      average.toFixed(2) +
      " ms"
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "NLP DOCUMENT TEST SUMMARY"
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