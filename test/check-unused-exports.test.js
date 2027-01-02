import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { entryFiles, findUnused, parseModule } from "../tools/check-unused-exports.mjs";

test("parseModule reads every export and import form", () => {
  const m = parseModule(`import * as core from "@actions/core";
import path from "node:path";
import {
  a, b as c,
} from "./lib.js";
export function f() {}
export async function g() {}
export const K = 1;
export let L;
export class C {}
export { x, y as z };
export { r } from "./re.js";
export default 3;
`);
  assert.deepEqual(m.exports.sort(), ["C", "K", "L", "default", "f", "g", "r", "x", "z"].sort());
  assert.deepEqual(m.imports, [
    { from: "./re.js", names: ["r"] },
    { from: "@actions/core", names: "*" },
    { from: "node:path", names: ["default"] },
    { from: "./lib.js", names: ["a", "b"] },
  ]);
});

test("parseModule ignores statements in comments and strings", () => {
  const m = parseModule(`// export function commented() {}
/*
export const blocked = 1;
*/
const s = \`
export function templated() {}
\`;
const q = "export const quoted = 1";
export const real = "from // not a comment";
`);
  assert.deepEqual(m.exports, ["real"]);
  assert.deepEqual(m.imports, []);
});

test("findUnused splits unused exports from test-only ones, counting only reachable modules", () => {
  const src = (f) => `/r/src/${f}`;
  const modules = new Map([
    [src("main.js"), `import { used } from "./lib.js";\nused();`],
    [src("lib.js"), `export function used() {}\nexport function tested() {}\nexport function dead() {}`],
    [src("orphan.js"), `import { dead } from "./lib.js";\nexport const lone = 1;`],
    ["/r/test/lib.test.js", `import { tested } from "../src/lib.js";\nimport * as o from "../src/orphan.js";`],
  ]);
  const { unused, testOnly } = findUnused(modules, [src("main.js")], (f) => f.startsWith("/r/test/"));
  assert.deepEqual(unused, [{ file: src("lib.js"), name: "dead" }]);
  assert.deepEqual(testOnly, [{ file: src("lib.js"), name: "tested" }, { file: src("orphan.js"), name: "lone" }]);
});

test("entryFiles maps action.yml's dist files to the build script's sources", () => {
  const root = mkdtempSync(path.join(tmpdir(), "exports-"));
  mkdirSync(path.join(root, "sub"));
  writeFileSync(path.join(root, "action.yml"), "runs:\n  using: node24\n  main: dist/main/index.js\n  post: dist/post/index.js\n");
  writeFileSync(path.join(root, "sub", "action.yml"), "runs:\n  main: '../dist/main/index.js'\n");
  const build = "ncc build src/main.js -o dist/main && ncc build src/post.js -o dist/post";
  assert.deepEqual(entryFiles(root, ["action.yml", "sub/action.yml"], build),
    [path.join(root, "src/main.js"), path.join(root, "src/post.js")]);
  assert.throws(() => entryFiles(root, ["action.yml"], "ncc build src/main.js -o dist/main"), /not built by the build script/);
});
