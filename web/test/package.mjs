// Exercise the root package consumers receive. Resolve its external peers
// from the web workspace and use the exact files npm put in the archive.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const web = resolve(import.meta.dirname, "..");
const root = resolve(web, "..");
const read = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const source = read(web);
const pkg = read(root);
for (const key of ["name", "version", "type", "license", "dependencies", "peerDependencies"]) {
  assert.deepEqual(pkg[key], source[key], key);
}
assert.equal(pkg.devDependencies["@sourcehaven/halyard"], source.devDependencies["@sourcehaven/halyard"]);
const relative = (value) => JSON.parse(JSON.stringify(value).replaceAll("./web/dist/", "./dist/"));
for (const key of ["exports", "main", "types"]) assert.deepEqual(relative(pkg[key]), source[key], key);

const tmp = mkdtempSync(join(web, ".pack-"));
try {
  const [archive] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", tmp], { cwd: root }));
  execFileSync("tar", ["-xzf", archive.filename], { cwd: tmp });
  const dir = join(tmp, "package");
  const packed = read(dir);
  const entry = packed.exports["."];
  for (const file of [entry.import, entry.types, packed.exports["./style.css"], "web/THIRD_PARTY_NOTICES.md"]) {
    assert.ok(statSync(join(dir, file)).size > 0, file);
  }
  execFileSync(process.execPath, [join(web, "test/bundle.mjs"), join(dir, entry.import)], { stdio: "inherit" });
} finally {
  rmSync(tmp, { recursive: true });
}
