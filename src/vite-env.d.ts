/// <reference types="vite/client" />

// Shared server code imported by tests uses a Deno specifier; vitest.config.ts maps it to the same package.
declare module 'npm:fast-xml-parser@5.11.2' {
  export * from 'fast-xml-parser';
}
