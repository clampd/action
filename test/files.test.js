import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readRegular } from "../src/files.js";

test("only a small regular file is read, never a link or a pipe", () => {
  const d = mkdtempSync(path.join(tmpdir(), "clampd-files-"));
  const f = path.join(d, "f");
  writeFileSync(f, "ab12\n");
  assert.equal(readRegular(f, 256).toString(), "ab12\n");
  assert.equal(readRegular(f, 3), null, "over the cap");
  symlinkSync(f, path.join(d, "link"));
  assert.equal(readRegular(path.join(d, "link"), 256), null);
  assert.equal(readRegular(path.join(d, "missing"), 256), null);
  assert.equal(readRegular(d, 256), null, "a folder");
  execFileSync("mkfifo", [path.join(d, "pipe")]);
  assert.equal(readRegular(path.join(d, "pipe"), 256), null);
});
