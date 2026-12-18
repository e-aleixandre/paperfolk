import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      // The pure core decides every verdict and renders every byte of the
      // report, so it is held to full coverage with no ignore comments. The
      // command shell (src/commands, src/cli.ts) does I/O and is exercised
      // end to end against the compiled binary in test/e2e-*.test.ts.
      include: ["src/core/**/*.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
