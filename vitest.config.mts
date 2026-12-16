import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // --------------------------------------------------
  // TEST-ONLY MODULE RESOLUTION
  // --------------------------------------------------

  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url)
      ),

      // Use the server entry point of the
      // server-only package during Node.js tests.
      //
      // This alias applies only to Vitest.
      // Next.js application protections remain
      // unchanged.

      "server-only": fileURLToPath(
        new URL(
          "./node_modules/server-only/empty.js",
          import.meta.url
        )
      ),
    },

    conditions: [
      "react-server",
      "node",
    ],
  },

  // --------------------------------------------------
  // TEST ENVIRONMENT
  // --------------------------------------------------

  test: {
    environment: "node",

    // Pay-after Preview readiness must remain
    // disabled by default in regression tests.
    //
    // Dedicated readiness tests may explicitly
    // override this value using vi.stubEnv().
    //
    // This configuration applies only to Vitest
    // and does not modify application environments.

    env: {
      PAY_AFTER_IN_PREVIEW_READY: "false",
    },

    include: [
      "scripts/**/*.test.ts",
    ],

    isolate: true,

    fileParallelism: false,

    maxWorkers: 1,

    // ------------------------------------------------
    // MOCK AND ENVIRONMENT CLEANUP
    // ------------------------------------------------

    clearMocks: true,

    restoreMocks: true,

    unstubEnvs: true,

    unstubGlobals: true,

    // ------------------------------------------------
    // TEST TIMEOUTS
    // ------------------------------------------------

    testTimeout: 15000,

    hookTimeout: 15000,
  },
});
