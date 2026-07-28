import { defineConfig } from "vitest/config";
import path from "node:path";

// Unit tests cover PURE logic only — validation schemas, slug/variant maths,
// message formatting, documentation integrity. Nothing here touches MongoDB or
// the network, so the suite runs in about a second and a contributor can run it
// without any credentials at all.
//
// Anything that genuinely needs the database is verified with the temporary
// route pattern described in PROJECT-MAP.md, not mocked into meaninglessness.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    // Route handlers and React components need a running Next server or a DOM;
    // they are covered by the build and by the manual verification pass.
    exclude: ["node_modules/**", ".next/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      // Only measure what these tests are meant to cover — reporting 4% because
      // React components aren't unit-tested would make the number meaningless.
      include: ["src/lib/**", "src/server/validation/**", "src/server/docs/**"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // `server-only` throws by design when imported outside a React Server
      // Component. That guard is exactly what we want in the app and exactly
      // what breaks a plain Node test runner, so stub it here.
      "server-only": path.resolve(__dirname, "./tests/stubs/server-only.ts"),
    },
  },
});
