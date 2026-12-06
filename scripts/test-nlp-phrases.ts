import assert from "node:assert/strict";

import {
  NLP_CONFIG,
  extractSectionPhrases,
  getUniquePhraseTerms,
  createLookupBatches,
  matchVocabulary,
  matchSectionVocabulary,
} from "@/lib/nlp";

import type {
  VocabularyLookup,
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

function extract(text: string) {
  return extractSectionPhrases({
    section: "skills",
    text,
  });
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

const mockSkills = new Map<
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
    "project management",
    [
      mockSkill(
        "Project Management",
        "pm-1"
      ),
    ],
  ],
  [
    "power bi",
    [
      mockSkill(
        "Power BI",
        "bi-1"
      ),
      mockSkill(
        "Power BI",
        "bi-2"
      ),
    ],
  ],
]);

const mockLookup: VocabularyLookup =
  async (terms) => {
    return terms.map((term) => ({
      normalizedTerm: term,
      matches:
        mockSkills.get(term) ?? [],
    }));
  };

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - NLP PHRASE TESTS\n"
  );

  await test(
    "Empty text produces no phrases",
    () => {
      assert.equal(
        extract("").phrases.length,
        0
      );
    }
  );

  await test(
    "Single word extraction",
    () => {
      const result = extract("Python");

      assert.equal(
        result.phrases.length,
        1
      );

      assert.equal(
        result.phrases[0].normalized,
        "python"
      );
    }
  );

  await test(
    "Multiword skill extraction",
    () => {
      const result = extract(
        "Project Management"
      );

      assert.ok(
        result.phrases.some(
          (phrase) =>
            phrase.normalized ===
            "project management"
        )
      );
    }
  );

  await test(
    "Three-word phrase extraction",
    () => {
      const result = extract(
        "Microsoft Power BI"
      );

      assert.ok(
        result.phrases.some(
          (phrase) =>
            phrase.normalized ===
            "microsoft power bi"
        )
      );
    }
  );

  await test(
    "Technical punctuation preserved",
    () => {
      const result = extract(
        "C++, C#, .NET, Node.js"
      );

      const terms =
        getUniquePhraseTerms(
          result.phrases
        );

      assert.ok(terms.includes("c++"));
      assert.ok(terms.includes("c#"));
      assert.ok(terms.includes(".net"));
      assert.ok(terms.includes("node.js"));
    }
  );

  await test(
    "Phrases do not cross commas",
    () => {
      const result = extract(
        "Python, SQL"
      );

      assert.equal(
        result.phrases.length,
        2
      );
    }
  );

  await test(
    "Phrases do not cross semicolons",
    () => {
      const result = extract(
        "Python; SQL"
      );

      assert.equal(
        result.phrases.length,
        2
      );
    }
  );

  await test(
    "Phrases do not cross line boundaries",
    () => {
      const result = extract(
        "Python\nSQL"
      );

      assert.equal(
        result.phrases.length,
        2
      );
    }
  );

  await test(
    "CRLF boundaries preserved",
    () => {
      const result = extract(
        "Python\r\nSQL"
      );

      assert.equal(
        result.phrases.length,
        2
      );
    }
  );

  await test(
    "Stop words excluded as standalone phrases",
    () => {
      const result = extract(
        "and the of"
      );

      assert.equal(
        result.phrases.length,
        0
      );
    }
  );

  await test(
    "Internal connecting words preserved",
    () => {
      const result = extract(
        "Internet of Things"
      );

      assert.ok(
        result.phrases.some(
          (phrase) =>
            phrase.normalized ===
            "internet of things"
        )
      );
    }
  );

  await test(
    "Numeric expressions excluded",
    () => {
      const result = extract(
        "Python 95% SQL"
      );

      assert.equal(
        result.phrases.length,
        2
      );
    }
  );

  await test(
    "Contact information excluded",
    () => {
      const result = extract(
        "candidate@example.com https://example.com"
      );

      assert.equal(
        result.phrases.length,
        0
      );
    }
  );

  await test(
    "Header vocabulary excluded",
    () => {
      const result =
        extractSectionPhrases({
          section: "header",
          text: "Python Developer",
        });

      assert.equal(
        result.phrases.length,
        0
      );

      assert.ok(
        result.tokens.length > 0
      );
    }
  );

  await test(
    "Language section excluded",
    () => {
      const result =
        extractSectionPhrases({
          section: "languages",
          text: "English Malayalam",
        });

      assert.equal(
        result.phrases.length,
        0
      );
    }
  );

  await test(
    "Experience section preserved",
    () => {
      const result =
        extractSectionPhrases({
          section: "experience",
          text: "Developed REST APIs",
        });

      assert.ok(
        result.phrases.every(
          (phrase) =>
            phrase.section ===
            "experience"
        )
      );
    }
  );

  await test(
    "Original phrase offsets preserved",
    () => {
      const text =
        "Built REST APIs using Python.";

      const result = extract(text);

      for (
        const phrase of result.phrases
      ) {
        assert.equal(
          text.slice(
            phrase.start,
            phrase.end
          ),
          phrase.text
        );
      }
    }
  );

  await test(
    "Token ranges are valid",
    () => {
      const result = extract(
        "Microsoft Power BI"
      );

      for (
        const phrase of result.phrases
      ) {
        assert.equal(
          phrase.tokenEnd -
            phrase.tokenStart,
          phrase.wordCount
        );

        assert.equal(
          result.tokens[
            phrase.tokenStart
          ].start,
          phrase.start
        );

        assert.equal(
          result.tokens[
            phrase.tokenEnd - 1
          ].end,
          phrase.end
        );
      }
    }
  );

  await test(
    "Repeated phrases retain occurrences",
    () => {
      const result = extract(
        "Python, Python, Python"
      );

      assert.equal(
        result.phrases.length,
        3
      );
    }
  );

  await test(
    "Lookup terms are deduplicated",
    () => {
      const result = extract(
        "Python, PYTHON, python"
      );

      assert.deepEqual(
        getUniquePhraseTerms(
          result.phrases
        ),
        ["python"]
      );
    }
  );

  await test(
    "Maximum phrase length respected",
    () => {
      const result = extract(
        "one two three four five six seven eight nine ten"
      );

      assert.ok(
        result.phrases.every(
          (phrase) =>
            phrase.wordCount <=
            NLP_CONFIG.limits
              .maximumPhraseWords
        )
      );
    }
  );

  await test(
    "Phrase candidate limit respected",
    () => {
      const result = extract(
        "Python SQL ".repeat(1000)
      );

      assert.equal(
        result.phrases.length,
        NLP_CONFIG.limits
          .maximumPhraseCandidates
      );

      assert.equal(
        result.truncated,
        true
      );
    }
  );

  await test(
    "Phrase extraction is deterministic",
    () => {
      const text =
        "Python and Project Management";

      assert.deepEqual(
        extract(text),
        extract(text)
      );
    }
  );

  await test(
    "Empty lookup batch",
    () => {
      assert.deepEqual(
        createLookupBatches([]),
        []
      );
    }
  );

  await test(
    "Lookup batches respect size limit",
    () => {
      const terms = Array.from(
        { length: 250 },
        (_, index) =>
          "term-" + index
      );

      const batches =
        createLookupBatches(terms);

      assert.deepEqual(
        batches.map(
          (batch) => batch.length
        ),
        [100, 100, 50]
      );
    }
  );

  await test(
    "Lookup batches deduplicate terms",
    () => {
      assert.deepEqual(
        createLookupBatches([
          "python",
          "sql",
          "python",
        ]),
        [["python", "sql"]]
      );
    }
  );

  await test(
    "Known vocabulary matched",
    async () => {
      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Python, SQL",
          },
          mockLookup
        );

      assert.equal(
        result.matchedTermCount,
        2
      );

      assert.equal(
        result.matches.length,
        2
      );
    }
  );

  await test(
    "Unknown vocabulary remains unmatched",
    async () => {
      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "unknownskillxyz",
          },
          mockLookup
        );

      assert.equal(
        result.matchedTermCount,
        0
      );

      assert.equal(
        result.unmatchedTermCount,
        1
      );
    }
  );

  await test(
    "Multiword vocabulary matched",
    async () => {
      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Project Management",
          },
          mockLookup
        );

      assert.ok(
        result.matches.some(
          (match) =>
            match.phrase.normalized ===
            "project management"
        )
      );
    }
  );

  await test(
    "Ambiguous vocabulary retains all matches",
    async () => {
      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Power BI",
          },
          mockLookup
        );

      const match =
        result.matches.find(
          (item) =>
            item.phrase.normalized ===
            "power bi"
        );

      assert.equal(
        match?.matches.length,
        2
      );
    }
  );

  await test(
    "Repeated occurrences use one lookup term",
    async () => {
      const received: string[] = [];

      const lookup: VocabularyLookup =
        async (terms) => {
          received.push(...terms);

          return mockLookup(terms);
        };

      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Python, Python, Python",
          },
          lookup
        );

      assert.deepEqual(
        received,
        ["python"]
      );

      assert.equal(
        result.matches.length,
        3
      );
    }
  );

  await test(
    "Duplicate skill identifiers removed",
    async () => {
      const skill =
        mockSkill("Python", "python-1");

      const lookup: VocabularyLookup =
        async () => [
          {
            normalizedTerm: "python",
            matches: [skill, skill],
          },
        ];

      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Python",
          },
          lookup
        );

      assert.equal(
        result.matches[0].matches.length,
        1
      );
    }
  );

  await test(
    "Unexpected lookup terms ignored",
    async () => {
      const lookup: VocabularyLookup =
        async () => [
          {
            normalizedTerm: "sql",
            matches: [
              mockSkill("SQL", "sql-1"),
            ],
          },
        ];

      const result =
        await matchSectionVocabulary(
          {
            section: "skills",
            text: "Python",
          },
          lookup
        );

      assert.equal(
        result.matches.length,
        0
      );
    }
  );

  await test(
    "Empty vocabulary does not query lookup",
    async () => {
      let calls = 0;

      const lookup: VocabularyLookup =
        async () => {
          calls++;

          return [];
        };

      const result =
        await matchVocabulary(
          [],
          lookup
        );

      assert.equal(calls, 0);

      assert.equal(
        result.lookupBatches,
        0
      );
    }
  );

  await test(
    "Vocabulary matching is deterministic",
    async () => {
      const input = {
        section: "skills" as const,
        text: "Python, SQL, Power BI",
      };

      assert.deepEqual(
        await matchSectionVocabulary(
          input,
          mockLookup
        ),
        await matchSectionVocabulary(
          input,
          mockLookup
        )
      );
    }
  );

  await test(
    "Lookup errors propagate",
    async () => {
      const lookup: VocabularyLookup =
        async () => {
          throw new Error(
            "Lookup unavailable"
          );
        };

      await assert.rejects(
        () =>
          matchSectionVocabulary(
            {
              section: "skills",
              text: "Python",
            },
            lookup
          ),
        /Lookup unavailable/
      );
    }
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "NLP PHRASE TEST SUMMARY"
  );

  console.log(
    "Total tests: " + (passed + failed)
  );

  console.log("Passed: " + passed);
  console.log("Failed: " + failed);

  console.log(
    "Status: " +
      (failed === 0
        ? "SUCCESS"
        : "FAILED")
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