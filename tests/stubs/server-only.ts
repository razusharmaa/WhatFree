// Stub for the `server-only` package under Vitest.
// The real module throws on import to stop server code reaching a client
// bundle. That protection is correct in the app and unhelpful in a Node test
// runner, so this no-op stands in via the alias in vitest.config.ts.
export {};
