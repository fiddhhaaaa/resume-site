import assert from "node:assert/strict";

import {
  MANIPULATION_CONFIG,

  normalizeManipulationText,

  normalizeManipulationToken,

  normalizeManipulationLine,

  tokenizeManipulationText,

  isRepetitionCandidate,

  countRepeatedTokens,

  findConsecutiveRepetitions,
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

function tokens(
  text: string
) {
  return tokenizeManipulationText(
    text
  ).tokens;
}

console.log(
  "\nPOSTING GLOBAL - MANIPULATION FOUNDATION TESTS\n"
);

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

test(
  "Engine version exists",

  () => {
    assert.ok(
      MANIPULATION_CONFIG.version
    );
  }
);

test(
  "Suspicion alone cannot trigger penalties",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .penalizeSuspicionAlone,

      false
    );
  }
);

test(
  "Automatic fraud classification is disabled",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .allowAutomaticFraudClassification,

      false
    );
  }
);

test(
  "Automatic severe caps are disabled",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .allowAutomaticSevereCaps,

      false
    );
  }
);

test(
  "Duplicate penalties are disabled",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .allowDuplicatePenalties,

      false
    );
  }
);

test(
  "Occupational relevance remains independent",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .affectOccupationalRelevanceScore,

      false
    );
  }
);

test(
  "Reliable extraction is required",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .requireReliableExtraction,

      true
    );
  }
);

test(
  "Hidden text requires verified evidence",

  () => {
    assert.equal(
      MANIPULATION_CONFIG.safeguards
        .requireVerifiedHiddenTextEvidence,

      true
    );
  }
);

// --------------------------------------------------
// NORMALIZATION
// --------------------------------------------------

test(
  "Text normalization handles case",

  () => {
    assert.equal(
      normalizeManipulationText(
        "PYTHON SQL"
      ),

      "python sql"
    );
  }
);

test(
  "Text normalization handles whitespace",

  () => {
    assert.equal(
      normalizeManipulationText(
        "  Python \n\t SQL  "
      ),

      "python sql"
    );
  }
);

test(
  "Unicode compatibility normalization",

  () => {
    assert.equal(
      normalizeManipulationText(
        "ＰＹＴＨＯＮ"
      ),

      "python"
    );
  }
);

test(
  "Empty text remains empty",

  () => {
    assert.equal(
      normalizeManipulationText(""),

      ""
    );
  }
);

test(
  "Token normalization preserves C++",

  () => {
    assert.equal(
      normalizeManipulationToken("C++"),

      "c++"
    );
  }
);

test(
  "Token normalization preserves C#",

  () => {
    assert.equal(
      normalizeManipulationToken("C#"),

      "c#"
    );
  }
);

test(
  "Line normalization removes bullet markers",

  () => {
    assert.equal(
      normalizeManipulationLine(
        "• Developed REST APIs"
      ),

      "developed rest apis"
    );
  }
);

test(
  "Line normalization preserves internal hyphens",

  () => {
    assert.equal(
      normalizeManipulationLine(
        "Data-driven decisions"
      ),

      "data-driven decisions"
    );
  }
);

// --------------------------------------------------
// TOKENIZATION
// --------------------------------------------------

test(
  "Basic tokenization",

  () => {
    assert.deepEqual(
      tokens(
        "Python SQL Excel"
      ).map(
        (token) =>
          token.normalized
      ),

      [
        "python",
        "sql",
        "excel",
      ]
    );
  }
);

test(
  "Technical tokens remain intact",

  () => {
    assert.deepEqual(
      tokens(
        "C++ C# Node.js .NET"
      ).map(
        (token) =>
          token.normalized
      ),

      [
        "c++",
        "c#",
        "node.js",
        ".net",
      ]
    );
  }
);

test(
  "Token positions remain accurate",

  () => {
    const text =
      "Python SQL";

    const result =
      tokens(text);

    for (
      const token of result
    ) {
      assert.equal(
        text.slice(
          token.start,

          token.end
        ),

        token.value
      );
    }
  }
);

test(
  "Empty input produces no tokens",

  () => {
    assert.equal(
      tokens("").length,

      0
    );
  }
);

test(
  "Whitespace produces no tokens",

  () => {
    assert.equal(
      tokens(" \n\t ").length,

      0
    );
  }
);

test(
  "Punctuation produces no tokens",

  () => {
    assert.equal(
      tokens("! @ $ % ^ & *").length,

      0
    );
  }
);

test(
  "Input character limit is enforced",

  () => {
    const result =
      tokenizeManipulationText(
        "a".repeat(
          MANIPULATION_CONFIG.limits
            .maximumInputCharacters + 10
        )
      );

    assert.equal(
      result.truncated,

      true
    );

    assert.equal(
      result.analyzedCharacters,

      MANIPULATION_CONFIG.limits
        .maximumInputCharacters
    );
  }
);

test(
  "Token limit is enforced",

  () => {
    const result =
      tokenizeManipulationText(
        "x ".repeat(
          MANIPULATION_CONFIG.limits
            .maximumTokens + 10
        )
      );

    assert.equal(
      result.tokens.length,

      MANIPULATION_CONFIG.limits
        .maximumTokens
    );

    assert.equal(
      result.truncated,

      true
    );
  }
);

test(
  "Normal input is not truncated",

  () => {
    assert.equal(
      tokenizeManipulationText(
        "Python developer"
      ).truncated,

      false
    );
  }
);

// --------------------------------------------------
// REPETITION ELIGIBILITY
// --------------------------------------------------

test(
  "Common words are excluded",

  () => {
    assert.equal(
      isRepetitionCandidate("the"),

      false
    );

    assert.equal(
      isRepetitionCandidate("and"),

      false
    );
  }
);

test(
  "Common word matching ignores case",

  () => {
    assert.equal(
      isRepetitionCandidate("THE"),

      false
    );
  }
);

test(
  "Short tokens are excluded",

  () => {
    assert.equal(
      isRepetitionCandidate("a"),

      false
    );
  }
);

test(
  "Purely numeric tokens are excluded",

  () => {
    assert.equal(
      isRepetitionCandidate("2026"),

      false
    );
  }
);

test(
  "Technical words remain eligible",

  () => {
    assert.equal(
      isRepetitionCandidate("Python"),

      true
    );

    assert.equal(
      isRepetitionCandidate("SQL"),

      true
    );
  }
);

// --------------------------------------------------
// TOKEN FREQUENCY
// --------------------------------------------------

test(
  "Repeated tokens are detected",

  () => {
    const result =
      countRepeatedTokens(
        tokens(
          "Python Python Python Python Python"
        )
      );

    assert.equal(
      result.length,

      1
    );

    assert.equal(
      result[0].count,

      5
    );
  }
);

test(
  "Frequency detection ignores case",

  () => {
    const result =
      countRepeatedTokens(
        tokens(
          "Python PYTHON python Python PYTHON"
        )
      );

    assert.equal(
      result[0].count,

      5
    );
  }
);

test(
  "Ordinary repetition is below threshold",

  () => {
    const result =
      countRepeatedTokens(
        tokens(
          "Python Python SQL Python"
        )
      );

    assert.equal(
      result.length,

      0
    );
  }
);

test(
  "Repeated common words are ignored",

  () => {
    assert.equal(
      countRepeatedTokens(
        tokens(
          "the the the the the the"
        )
      ).length,

      0
    );
  }
);

test(
  "Repeated numeric tokens are ignored",

  () => {
    assert.equal(
      countRepeatedTokens(
        tokens(
          "2026 2026 2026 2026 2026"
        )
      ).length,

      0
    );
  }
);

test(
  "Repetition ratio uses total token count",

  () => {
    const result =
      countRepeatedTokens(
        tokens(
          "Python Python Python Python Python SQL Excel Git Java HTML"
        )
      );

    assert.equal(
      result[0].ratio,

      0.5
    );
  }
);

test(
  "Frequency sorting is deterministic",

  () => {
    const result =
      countRepeatedTokens(
        tokens(
          "SQL SQL SQL SQL SQL Python Python Python Python Python"
        )
      );

    assert.deepEqual(
      result.map(
        (item) => item.token
      ),

      [
        "python",
        "sql",
      ]
    );
  }
);

test(
  "Empty token frequency is safe",

  () => {
    assert.deepEqual(
      countRepeatedTokens([]),

      []
    );
  }
);

// --------------------------------------------------
// CONSECUTIVE REPETITION
// --------------------------------------------------

test(
  "Consecutive repetition is detected",

  () => {
    const result =
      findConsecutiveRepetitions(
        tokens(
          "Python Python Python Python"
        )
      );

    assert.equal(
      result.length,

      1
    );

    assert.equal(
      result[0].count,

      4
    );
  }
);

test(
  "Separated repetition is not consecutive",

  () => {
    const result =
      findConsecutiveRepetitions(
        tokens(
          "Python SQL Python Excel Python Git Python"
        )
      );

    assert.equal(
      result.length,

      0
    );
  }
);

test(
  "Short consecutive repetition is ignored",

  () => {
    assert.equal(
      findConsecutiveRepetitions(
        tokens(
          "Python Python Python"
        )
      ).length,

      0
    );
  }
);

test(
  "Consecutive common words are ignored",

  () => {
    assert.equal(
      findConsecutiveRepetitions(
        tokens(
          "and and and and and"
        )
      ).length,

      0
    );
  }
);

test(
  "Consecutive repetition positions are correct",

  () => {
    const result =
      findConsecutiveRepetitions(
        tokens(
          "SQL Python Python Python Python Excel"
        )
      );

    assert.equal(
      result[0].startIndex,

      1
    );

    assert.equal(
      result[0].endIndex,

      4
    );
  }
);

test(
  "Multiple repetition sequences are detected",

  () => {
    const result =
      findConsecutiveRepetitions(
        tokens(
          "Python Python Python Python SQL SQL SQL SQL"
        )
      );

    assert.equal(
      result.length,

      2
    );
  }
);

test(
  "Empty consecutive repetition is safe",

  () => {
    assert.deepEqual(
      findConsecutiveRepetitions([]),

      []
    );
  }
);

test(
  "Detection does not modify original tokens",

  () => {
    const original =
      tokens(
        "Python Python Python Python Python"
      );

    const before =
      JSON.stringify(original);

    countRepeatedTokens(original);

    findConsecutiveRepetitions(original);

    assert.equal(
      JSON.stringify(original),

      before
    );
  }
);

test(
  "Repeated execution is deterministic",

  () => {
    const input =
      tokens(
        "Python Python Python Python Python SQL SQL SQL SQL SQL"
      );

    assert.deepEqual(
      countRepeatedTokens(input),

      countRepeatedTokens(input)
    );

    assert.deepEqual(
      findConsecutiveRepetitions(input),

      findConsecutiveRepetitions(input)
    );
  }
);

// --------------------------------------------------
// TEST SUMMARY
// --------------------------------------------------

console.log(
  "\n========================================"
);

console.log(
  "MANIPULATION FOUNDATION TEST SUMMARY"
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