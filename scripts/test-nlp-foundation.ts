import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import {
NLP_CONFIG,
tokenizeResumeText,
isLexicalToken,
isNumericToken,
isContactToken,
getLexicalTokens,
getNumericTokens,
} from "@/lib/nlp";

import type {
TokenKind,
} from "@/lib/nlp";

let passed = 0;
let failed = 0;

function test(
name: string,
run: () => void
): void {
try {
run();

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

function assertSingleToken(
  input: string,
  kind: TokenKind,
  normalized?: string
): void {
  const result =
    tokenizeResumeText(input);

assert.equal(
    result.tokens.length,
    1
  );

  const token = result.tokens[0];

assert.equal(token.text, input);
  assert.equal(token.kind, kind);
  assert.equal(token.start, 0);
  assert.equal(token.end, input.length);

if (normalized !== undefined) {
    assert.equal(
      token.normalized,
      normalized
    );
  }
}

function main(): void {
  console.log(
    "\nPOSTING GLOBAL - NLP FOUNDATION TESTS\n"
  );

test("NLP version exists", () => {
    assert.equal(
      NLP_CONFIG.version,
      "1.0.0"
    );
  });

test("Empty text", () => {
    const result =
      tokenizeResumeText("");

assert.equal(
      result.tokenCount,
      0
    );

assert.deepEqual(
      result.tokens,
      []
    );
  });

test("Whitespace-only text", () => {
    assert.equal(
      tokenizeResumeText(
        " \t\n "
      ).tokenCount,
      0
    );
  });

test("Basic word tokenization", () => {
    const result =
      tokenizeResumeText(
        "Python Developer"
      );

assert.deepEqual(
      result.tokens.map(
        (token) => token.normalized
      ),
      ["python", "developer"]
    );
  });

test("C++ preservation", () => {
    assertSingleToken(
      "C++",
      "technical",
      "c++"
    );
  });

test("C# preservation", () => {
    assertSingleToken(
      "C#",
      "technical",
      "c#"
    );
  });

test("F# preservation", () => {
    assertSingleToken(
      "F#",
      "technical",
      "f#"
    );
  });

test(".NET preservation", () => {
    assertSingleToken(
      ".NET",
      "technical",
      ".net"
    );
  });

test("Node.js preservation", () => {
    assertSingleToken(
      "Node.js",
      "technical",
      "node.js"
    );
  });

test("React.js preservation", () => {
    assertSingleToken(
      "React.js",
      "technical",
      "react.js"
    );
  });

test("Next.js preservation", () => {
    assertSingleToken(
      "Next.js",
      "technical",
      "next.js"
    );
  });

test("CI/CD preservation", () => {
    assertSingleToken(
      "CI/CD",
      "technical",
      "ci/cd"
    );
  });

test("TCP/IP preservation", () => {
    assertSingleToken(
      "TCP/IP",
      "technical",
      "tcp/ip"
    );
  });

test("UI/UX preservation", () => {
    assertSingleToken(
      "UI/UX",
      "technical",
      "ui/ux"
    );
  });

test("R&D preservation", () => {
    assertSingleToken(
      "R&D",
      "technical",
      "r&d"
    );
  });

test("HTML5 preservation", () => {
    assertSingleToken(
      "HTML5",
      "technical",
      "html5"
    );
  });

test("CSS3 preservation", () => {
    assertSingleToken(
      "CSS3",
      "technical",
      "css3"
    );
  });

test("Percentage recognition", () => {
    assertSingleToken(
      "95%",
      "percentage",
      "95%"
    );
  });

test("Decimal percentage", () => {
    assertSingleToken(
      "99.5%",
      "percentage",
      "99.5%"
    );
  });

test("Spaced percentage", () => {
    assertSingleToken(
      "95 %",
      "percentage",
      "95%"
    );
  });

test("Negative percentage", () => {
    assertSingleToken(
      "-12.5%",
      "percentage",
      "-12.5%"
    );
  });

test("USD currency", () => {
    assertSingleToken(
      "$50,000",
      "currency",
      "$50,000"
    );
  });

test("INR currency", () => {
    assertSingleToken(
      "₹500,000",
      "currency",
      "₹500,000"
    );
  });

test("AED currency", () => {
    assertSingleToken(
      "AED 25,000",
      "currency",
      "aed25,000"
    );
  });

test("Duration with plus sign", () => {
    assertSingleToken(
      "3+ years",
      "duration",
      "3+ years"
    );
  });

test("Duration in months", () => {
    assertSingleToken(
      "6 months",
      "duration",
      "6 months"
    );
  });

test("Decimal duration", () => {
    assertSingleToken(
      "2.5 years",
      "duration",
      "2.5 years"
    );
  });

test("Grouped numeric expression", () => {
    assertSingleToken(
      "10,000",
      "number",
      "10,000"
    );
  });

test("Numeric magnitude suffix", () => {
    assertSingleToken(
      "10K",
      "number",
      "10k"
    );
  });

test("ISO date recognition", () => {
    assertSingleToken(
      "2026-12-06",
      "date"
    );
  });

test("Slash date recognition", () => {
    assertSingleToken(
      "06/12/2026",
      "date"
    );
  });

test("Email recognition", () => {
    assertSingleToken(
      "candidate@example.com",
      "email"
    );
  });

test("URL recognition", () => {
assertSingleToken(
"https://example.com/profile",
"url"
);
});

test("URL trailing punctuation", () => {
const result =
tokenizeResumeText(
"https://example.com."
);

assert.equal(
result.tokens[0].text,
"https://example.com"
);

assert.equal(
      result.tokens[1].text,
      "."
    );
  });

test("Hyphenated words", () => {
    assertSingleToken(
      "cross-functional",
      "word"
    );
  });

test("Apostrophe preservation", () => {
    assertSingleToken(
      "manager’s",
      "word",
      "manager's"
    );
  });

test("Unicode normalization", () => {
    assertSingleToken(
      "ＳＱＬ",
      "word",
      "sql"
    );
  });

test("Punctuation recognition", () => {
    const result =
      tokenizeResumeText(
        "Python, SQL."
      );

assert.deepEqual(
      result.tokens.map(
        (token) => token.kind
      ),
      [
        "word",
        "punctuation",
        "word",
        "punctuation",
      ]
    );
  });

test("Original text offsets", () => {
    const text =
      "Built C++ APIs using Node.js.";

const result =
      tokenizeResumeText(text);

for (const token of result.tokens) {
      assert.equal(
        text.slice(
          token.start,
          token.end
        ),
        token.text
      );
    }
  });

test("Token indices are sequential", () => {
    const result =
      tokenizeResumeText(
        "Python, SQL and JavaScript"
      );

result.tokens.forEach(
      (token, index) => {
        assert.equal(
          token.index,
          index
        );
      }
    );
  });

test("LF line boundaries", () => {
    const result =
      tokenizeResumeText(
        "Python\nSQL"
      );

assert.equal(
      result.lineCount,
      2
    );

assert.equal(
      result.tokens[1].line,
      2
    );

assert.equal(
      result.tokens[1].column,
      1
    );
  });

test("CRLF line boundaries", () => {
    const result =
      tokenizeResumeText(
        "Python\r\nSQL"
      );

assert.equal(
      result.lineCount,
      2
    );

assert.equal(
      result.tokens[1].line,
      2
    );

assert.equal(
      result.tokens[1].column,
      1
    );
  });

test("Column positions", () => {
    const result =
      tokenizeResumeText(
        "Python SQL"
      );

assert.equal(
      result.tokens[0].column,
      1
    );

assert.equal(
      result.tokens[1].column,
      8
    );
  });

test("Section preservation", () => {
    const result =
      tokenizeResumeText(
        "Python and SQL",
        {
          section: "skills",
        }
      );

assert.ok(
      result.tokens.every(
        (token) =>
          token.section === "skills"
      )
    );
  });

test("Default section", () => {
    const result =
      tokenizeResumeText("Python");

assert.equal(
      result.tokens[0].section,
      "unknown"
    );
  });

test("Lexical token classification", () => {
    const result =
      tokenizeResumeText(
        "Python C++ 95%"
      );

assert.equal(
      isLexicalToken(
        result.tokens[0]
      ),
      true
    );

assert.equal(
      isLexicalToken(
        result.tokens[1]
      ),
      true
    );

assert.equal(
      isLexicalToken(
        result.tokens[2]
      ),
      false
    );
  });

test("Numeric token classification", () => {
    const result =
      tokenizeResumeText(
        "95% $500 3 years"
      );

assert.ok(
      result.tokens.every(
        isNumericToken
      )
    );
  });

test("Dates are not achievement numbers", () => {
    const result =
      tokenizeResumeText(
        "2026-12-06"
      );

assert.equal(
      isNumericToken(
        result.tokens[0]
      ),
      false
    );
  });

test("Contact token classification", () => {
const result =
tokenizeResumeText(
"candidate@example.com https://example.com"
);

assert.ok(
      result.tokens.every(
        isContactToken
      )
    );
  });

test("Lexical token filtering", () => {
    const result =
      tokenizeResumeText(
        "Python, C++, 95%"
      );

assert.deepEqual(
      getLexicalTokens(
        result.tokens
      ).map(
        (token) => token.text
      ),
      ["Python", "C++"]
    );
  });

test("Numeric token filtering", () => {
    const result =
      tokenizeResumeText(
        "Reduced costs by 25% and saved $500"
      );

assert.deepEqual(
      getNumericTokens(
        result.tokens
      ).map(
        (token) => token.text
      ),
      ["25%", "$500"]
    );
  });

test("Repeated tokens retain evidence", () => {
    const result =
      tokenizeResumeText(
        "Python Python Python"
      );

assert.equal(
      result.tokenCount,
      3
    );

assert.notEqual(
      result.tokens[0].start,
      result.tokens[1].start
    );
  });

test("Mixed resume statement", () => {
    const result =
      tokenizeResumeText(
        "Developed C++ and Node.js APIs, improving performance by 95%.",
        {
          section: "experience",
        }
      );

const values =
      result.tokens.map(
        (token) => token.normalized
      );

assert.ok(values.includes("c++"));
    assert.ok(values.includes("node.js"));
    assert.ok(values.includes("95%"));
  });

test("Deterministic tokenization", () => {
    const text =
      "Developed REST APIs using Python and SQL.";

assert.deepEqual(
      tokenizeResumeText(text),
      tokenizeResumeText(text)
    );
  });

test("Maximum text length safeguard", () => {
    assert.throws(
      () =>
        tokenizeResumeText(
          "x".repeat(
            NLP_CONFIG.limits
              .maximumTextLength + 1
          )
        ),
      /maximum text length/
    );
  });

test("Maximum token count safeguard", () => {
    assert.throws(
      () =>
        tokenizeResumeText(
          "x ".repeat(
            NLP_CONFIG.limits
              .maximumTokens + 1
          )
        ),
      /token limit/
    );
  });

test("Unknown Unicode symbols preserved", () => {
    const result =
      tokenizeResumeText(
        "Python ★ SQL"
      );

assert.equal(
      result.tokens[1].text,
      "★"
    );

assert.equal(
      result.tokens[1].kind,
      "symbol"
    );
  });

test("No overlapping token offsets", () => {
    const result =
      tokenizeResumeText(
        "C++, Python, 95%, $500 and 3 years."
      );

for (
      let index = 1;
      index < result.tokens.length;
      index++
    ) {
      assert.ok(
        result.tokens[index].start >=
          result.tokens[index - 1].end
      );
    }
  });

console.log(
    "\nNLP PERFORMANCE BASELINE"
  );

const sample = [
    "PROFESSIONAL SUMMARY",
    "Software Developer with 3+ years of experience.",
    "TECHNICAL SKILLS",
    "Python, JavaScript, C++, C#, .NET, Node.js, SQL.",
    "PROFESSIONAL EXPERIENCE",
    "Developed REST APIs and reduced response time by 30%.",
    "Managed PostgreSQL databases and saved $50,000.",
    "Implemented CI/CD pipelines and automated deployments.",
  ].join("\n");

const largeSample =
    Array.from(
      { length: 20 },
      () => sample
    ).join("\n");

  tokenizeResumeText(largeSample);

  const durations: number[] = [];

  let tokenCount = 0;

for (
    let index = 0;
    index < 20;
    index++
  ) {
    const start =
      performance.now();

const result =
      tokenizeResumeText(
        largeSample
      );

durations.push(
      performance.now() - start
    );

tokenCount =
      result.tokenCount;
  }

const average =
    durations.reduce(
      (sum, value) => sum + value,
      0
    ) / durations.length;

const sorted =
    [...durations].sort(
      (a, b) => a - b
    );

const p95 =
    sorted[
      Math.ceil(
        sorted.length * 0.95
      ) - 1
    ];

console.log(
"Input characters: " + largeSample.length.toLocaleString()
);

console.log(
"Tokens: " + tokenCount.toLocaleString()
);

console.log(
"Average: " + average.toFixed(2) + " ms"
);

console.log(
"P95: " + p95.toFixed(2) + " ms"
);

console.log(
    "\n========================================"
  );

console.log(
    "NLP FOUNDATION TEST SUMMARY"
  );

console.log(
"Total tests: " + (passed + failed)
);

console.log("Passed: " + passed);
console.log("Failed: " + failed);

console.log(
"Status: " + (failed === 0 ? "SUCCESS" : "FAILED")
);

console.log(
"========================================"
);

if (failed > 0) {
process.exitCode = 1;
}
}

main();
