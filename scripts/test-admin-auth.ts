import assert from "node:assert/strict";

import {
  isAdminAuthorized,
  isAdminPath,
  guardAdminApi,
  adminResponseHeaders,
  adminUnauthorized,
} from "@/lib/admin-auth";

process.env.ADMIN_USER =
  "test-admin";

process.env.ADMIN_PASSWORD =
  "test-password:123";

process.env.SITE_URL =
  "http://localhost:3000";

let passed = 0;
let failed = 0;

function test(
  name: string,
  run: () => void
) {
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

function basic(
  user: string,
  password: string
): string {
  return (
    "Basic " +
    Buffer.from(
      user + ":" + password,
      "utf8"
    ).toString("base64")
  );
}

const valid = basic(
  "test-admin",
  "test-password:123"
);

function request(
  method: string,
  authorization?: string,
  origin?: string
): Request {
  const headers =
    new Headers();

  if (authorization) {
    headers.set(
      "authorization",
      authorization
    );
  }

  if (origin) {
    headers.set(
      "origin",
      origin
    );
  }

  return new Request(
    "http://localhost:3000/admin/privacy/delete",
    {
      method,
      headers,
    }
  );
}

console.log(
  "\nPOSTING GLOBAL - ADMIN SECURITY TESTS\n"
);

test("Valid credentials accepted", () => {
  assert.equal(
    isAdminAuthorized(valid),
    true
  );
});

test("Missing credentials rejected", () => {
  assert.equal(
    isAdminAuthorized(null),
    false
  );
});

test("Incorrect username rejected", () => {
  assert.equal(
    isAdminAuthorized(
      basic(
        "wrong",
        "test-password:123"
      )
    ),
    false
  );
});

test("Incorrect password rejected", () => {
  assert.equal(
    isAdminAuthorized(
      basic(
        "test-admin",
        "wrong"
      )
    ),
    false
  );
});

test("Malformed base64 rejected", () => {
  assert.equal(
    isAdminAuthorized(
      "Basic !!!"
    ),
    false
  );
});

test("Unsupported authentication rejected", () => {
  assert.equal(
    isAdminAuthorized(
      "Bearer example"
    ),
    false
  );
});

test("Oversized header rejected", () => {
  assert.equal(
    isAdminAuthorized(
      "Basic " +
      "A".repeat(5000)
    ),
    false
  );
});

test("Missing separator rejected", () => {
  assert.equal(
    isAdminAuthorized(
      "Basic " +
      Buffer.from(
        "invalid"
      ).toString("base64")
    ),
    false
  );
});

test("Missing configured username locks admin", () => {
  const original =
    process.env.ADMIN_USER;

  try {
    delete process.env.ADMIN_USER;

    assert.equal(
      isAdminAuthorized(valid),
      false
    );
  } finally {
    process.env.ADMIN_USER =
      original!;
  }
});

test("Missing configured password locks admin", () => {
  const original =
    process.env.ADMIN_PASSWORD;

  try {
    delete process.env.ADMIN_PASSWORD;

    assert.equal(
      isAdminAuthorized(valid),
      false
    );
  } finally {
    process.env.ADMIN_PASSWORD =
      original!;
  }
});

test("Admin root is protected", () => {
  assert.equal(
    isAdminPath("/admin"),
    true
  );
});

test("Nested admin pages are protected", () => {
  assert.equal(
    isAdminPath("/admin/privacy"),
    true
  );
});

test("Admin deletion endpoint is protected", () => {
  assert.equal(
    isAdminPath(
      "/admin/privacy/delete"
    ),
    true
  );
});

test("Admin API routes are protected", () => {
  assert.equal(
    isAdminPath(
      "/api/admin/analytics"
    ),
    true
  );
});

test("Unrelated paths are not admin paths", () => {
  assert.equal(
    isAdminPath("/administrator"),
    false
  );

  assert.equal(
    isAdminPath("/resume-checker"),
    false
  );
});

test("Unauthorized API request rejected", () => {
  const response =
    guardAdminApi(
      request("GET")
    );

  assert.equal(
    response?.status,
    401
  );
});

test("Authorized GET request allowed", () => {
  assert.equal(
    guardAdminApi(
      request("GET", valid)
    ),
    null
  );
});

test("Same-origin POST allowed", () => {
  assert.equal(
    guardAdminApi(
      request(
        "POST",
        valid,
        "http://localhost:3000"
      )
    ),
    null
  );
});

test("Cross-origin POST rejected", () => {
  assert.equal(
    guardAdminApi(
      request(
        "POST",
        valid,
        "https://example.com"
      )
    )?.status,
    403
  );
});

test("Missing POST origin rejected", () => {
  assert.equal(
    guardAdminApi(
      request("POST", valid)
    )?.status,
    403
  );
});

test("Unauthorized POST rejected", () => {
  assert.equal(
    guardAdminApi(
      request(
        "POST",
        undefined,
        "http://localhost:3000"
      )
    )?.status,
    401
  );
});

test("Missing SITE_URL blocks changes", () => {
  const original =
    process.env.SITE_URL;

  try {
    delete process.env.SITE_URL;

    assert.equal(
      guardAdminApi(
        request(
          "POST",
          valid,
          "http://localhost:3000"
        )
      )?.status,
      403
    );
  } finally {
    process.env.SITE_URL =
      original!;
  }
});

test("Admin responses disable caching", () => {
  assert.ok(
    adminResponseHeaders()[
      "Cache-Control"
    ].includes("no-store")
  );
});

test("Admin responses prevent indexing", () => {
  assert.equal(
    adminResponseHeaders()[
      "X-Robots-Tag"
    ],
    "noindex, nofollow"
  );
});

test("Admin responses prevent referrer leakage", () => {
  assert.equal(
    adminResponseHeaders()[
      "Referrer-Policy"
    ],
    "no-referrer"
  );
});

test("Unauthorized response includes login challenge", () => {
  const response =
    adminUnauthorized();

  assert.equal(
    response.status,
    401
  );

  assert.ok(
    response.headers
      .get("WWW-Authenticate")
      ?.startsWith("Basic ")
  );
});

console.log(
  "\n========================================"
);

console.log(
  "ADMIN SECURITY TEST SUMMARY"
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