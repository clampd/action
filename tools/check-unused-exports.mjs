// Reports exports of src/*.js that no other module imports. The roots are the
// entry files the build script bundles for action.yml and finalize/action.yml;
// an import counts for production only if the importing module is reachable
// from a root. Exports imported only by test/*.js are listed separately.
// Exits 1 if a production export is imported by nobody. Node built-ins only.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Blanks out comments and the contents of string and template literals, keeping
// line breaks and the quotes, so the statement patterns below match code only.
// Import specifiers are strings, so a string that follows `from` or a
// statement-leading `import` is kept intact.
export function stripComments(src) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      const body = src.slice(i + 1, j);
      const keep = c !== "`" && /(?:\bfrom|(?:^|\n)\s*import)\s*$/.test(out.slice(-40));
      out += c + (keep ? body : body.replace(/[^\n]/g, " ")) + c;
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function names(list) {
  return list.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    const [name, alias] = s.split(/\s+as\s+/);
    return { name: name.trim(), alias: (alias ?? name).trim() };
  });
}

// { exports: [name], imports: [{ from, names: [name] | "*" }] }; "default" is
// the name of a default export or import.
export function parseModule(source) {
  const src = stripComments(source);
  const exports = [];
  const imports = [];
  for (const m of src.matchAll(/^\s*export\s+(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+([\w$]+)/gm)) {
    exports.push(m[1]);
  }
  if (/^\s*export\s+default\b/m.test(src)) exports.push("default");
  for (const m of src.matchAll(/^\s*export\s*\{([^}]*)\}(?:\s*from\s*["']([^"']+)["'])?/gm)) {
    const list = names(m[1]);
    exports.push(...list.map((n) => n.alias));
    if (m[2]) imports.push({ from: m[2], names: list.map((n) => n.name) });
  }
  for (const m of src.matchAll(/^\s*export\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*["']([^"']+)["']/gm)) {
    if (m[1]) exports.push(m[1]);
    imports.push({ from: m[2], names: "*" });
  }
  for (const m of src.matchAll(/^\s*import\s+([^;"']*?)\s*from\s*["']([^"']+)["']/gm)) {
    const clause = m[1];
    const used = [];
    let all = false;
    const braces = clause.match(/\{([^}]*)\}/);
    if (braces) used.push(...names(braces[1]).map((n) => n.name));
    if (/\*\s*as\s+[\w$]+/.test(clause)) all = true;
    if (/^[\w$]+/.test(clause.trim())) used.push("default");
    imports.push({ from: m[2], names: all ? "*" : used });
  }
  return { exports, imports };
}

// The src entry files bundled to the dist files that action.yml files run.
export function entryFiles(root, actionFiles, buildScript) {
  const bundles = new Map();
  for (const m of buildScript.matchAll(/ncc build\s+(\S+)\s+-o\s+(\S+)/g)) {
    bundles.set(path.resolve(root, m[2], "index.js"), path.resolve(root, m[1]));
  }
  const entries = [];
  for (const file of actionFiles) {
    const text = readFileSync(path.join(root, file), "utf8");
    for (const m of text.matchAll(/^\s+(?:main|post):\s*["']?([^"'\s#]+)/gm)) {
      const dist = path.resolve(root, path.dirname(file), m[1]);
      const entry = bundles.get(dist);
      if (!entry) throw new Error(`${file}: ${m[1]} is not built by the build script`);
      entries.push(entry);
    }
  }
  return [...new Set(entries)];
}

// modules: Map(absolute file -> source). Returns the exports nobody imports
// (`unused`) and those imported only by tests (`testOnly`), as "file: name".
export function findUnused(modules, roots, isTest) {
  const parsed = new Map([...modules].map(([f, s]) => [f, parseModule(s)]));
  const resolve = (from, spec) => (spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null);
  const reachable = new Set();
  const visit = (file) => {
    if (reachable.has(file) || !parsed.has(file)) return;
    reachable.add(file);
    for (const imp of parsed.get(file).imports) visit(resolve(file, imp.from));
  };
  roots.forEach(visit);
  const usedBy = { prod: new Set(), test: new Set() };
  for (const [file, { imports }] of parsed) {
    const kind = isTest(file) ? "test" : reachable.has(file) ? "prod" : null;
    if (!kind) continue;
    for (const imp of imports) {
      const target = resolve(file, imp.from);
      if (!parsed.has(target)) continue;
      const list = imp.names === "*" ? parsed.get(target).exports : imp.names;
      for (const name of list) usedBy[kind].add(`${target}\0${name}`);
    }
  }
  const unused = [];
  const testOnly = [];
  for (const [file, { exports }] of parsed) {
    if (isTest(file)) continue;
    for (const name of exports) {
      const key = `${file}\0${name}`;
      if (usedBy.prod.has(key)) continue;
      (usedBy.test.has(key) ? testOnly : unused).push({ file, name });
    }
  }
  return { unused, testOnly };
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const modules = new Map();
  for (const dir of ["src", "test"]) {
    for (const f of readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".js")).sort()) {
      const file = path.join(root, dir, f);
      modules.set(file, readFileSync(file, "utf8"));
    }
  }
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const roots = entryFiles(root, ["action.yml", "finalize/action.yml"], pkg.scripts.build);
  const testDir = path.join(root, "test") + path.sep;
  const { unused, testOnly } = findUnused(modules, roots, (f) => f.startsWith(testDir));
  const show = ({ file, name }) => `  ${path.relative(root, file)}: ${name}`;
  if (testOnly.length) console.log(`Exports used only by tests:\n${testOnly.map(show).join("\n")}`);
  if (unused.length) {
    console.error(`Exports no module imports:\n${unused.map(show).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log(`check:exports: every production export is imported (${roots.length} entry files)`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
