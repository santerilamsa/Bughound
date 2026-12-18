import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// The planted bugs must not reach the browser's JavaScript: a tester agent
// could then find them by reading the code instead of testing the shop, which
// would spoil the evals. This test follows every import from the shop's client
// components (files starting with "use client") and fails if any of them can
// reach bugs.config.ts or mentions a flag. "use server" files are not followed:
// the browser only gets a reference to their functions. `import type` is
// erased, so it is not followed either. e2e/bugit/bundle.spec.ts checks the
// built JavaScript itself.

const src = dirname(fileURLToPath(import.meta.url));
const flagsFile = join(src, "bugs.config.ts");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const directive = (code: string) => code.match(/^\s*(?:\/\/[^\n]*\n\s*)*["']use (client|server)["']/)?.[1];

/** The shop's own files a file imports as values (not `import type`). */
function imports(file: string, code: string): string[] {
  const specs = [
    ...code.matchAll(/^\s*(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/gm),
  ].map((m) => m[1]!);
  return specs.flatMap((spec) => {
    const path = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(file), spec) : null;
    if (!path) return []; // a package
    if (/\.(css|svg)$/.test(path)) return [];
    const found = [path, `${path}.ts`, `${path}.tsx`].find((p) => existsSync(p));
    if (!found) throw new Error(`${relative(src, file)}: cannot resolve "${spec}"`);
    return [found];
  });
}

function clientReachable(): Map<string, string> {
  const files = sourceFiles(src);
  const reached = new Map<string, string>(); // file -> the client component it was reached from
  const queue = files
    .filter((f) => directive(readFileSync(f, "utf8")) === "client")
    .map((f) => [f, f] as const);
  for (const [file, from] of queue) {
    if (reached.has(file)) continue;
    const code = readFileSync(file, "utf8");
    if (directive(code) === "server") continue;
    reached.set(file, from);
    for (const next of imports(file, code)) queue.push([next, from]);
  }
  return reached;
}

test("the client code reaches the cart store and the shared modules", () => {
  const names = [...clientReachable().keys()].map((f) => relative(src, f).replaceAll("\\", "/"));
  // Guards the test itself: if the imports were not followed, it would pass trivially.
  expect(names).toEqual(expect.arrayContaining(["lib/cart-store.ts", "lib/cart-lines.ts", "lib/products.ts"]));
});

test("no client code can reach the bug flags", () => {
  for (const [file, from] of clientReachable()) {
    const where = `${relative(src, file)} (reached from ${relative(src, from)})`;
    expect(file, where).not.toBe(flagsFile);
    const code = readFileSync(file, "utf8");
    expect(code, where).not.toMatch(/\bBUG_[A-Z]/);
    expect(code, where).not.toMatch(/bugs\.config/);
  }
});
