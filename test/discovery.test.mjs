import { getWorkspaces } from "../bin/workspaces.js";
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const fileManager = fileURLToPath(new URL("../bin/file-manager.js", import.meta.url));
const detector = fileURLToPath(new URL("../bin/detect-pkg-manager.js", import.meta.url));
let fixture;
let nested;

beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), "scriptpal-discovery-"));
  nested = join(fixture, "workspace", "src");
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(fixture, "package.json"), JSON.stringify({ name: "fixture", scripts: { test: "echo test" } }));
  writeFileSync(join(fixture, "yarn.lock"), "");
});

afterEach(() => rmSync(fixture, { recursive: true, force: true }));

function discover() {
  const result = spawnSync(process.execPath, ["-e", `
    const { getPackageJson } = require(${JSON.stringify(fileManager)});
    const { getPackageManager } = require(${JSON.stringify(detector)});
    console.log(JSON.stringify({ pkg: getPackageJson(), manager: getPackageManager() }));
  `], { cwd: nested, encoding: "utf8", timeout: 5000 });
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout);
}

it("discovers a package and lockfile in an ancestor directory", () => {
  expect(discover()).toEqual({ pkg: { name: "fixture", scripts: { test: "echo test" } }, manager: "yarn" });
});

it("prefers a nested package and its closer lockfile", () => {
  writeFileSync(join(fixture, "workspace", "package.json"), '{"name":"nested"}');
  writeFileSync(join(fixture, "workspace", "pnpm-lock.yaml"), "");
  expect(discover()).toEqual({ pkg: { name: "nested" }, manager: "pnpm" });
});

function writePackage(path, pkg) {
  const directory = join(fixture, path);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "package.json"), JSON.stringify(pkg));
}

it.each([
  [["workspace", "packages/**", "!packages/excluded"]],
  [{ packages: ["workspace", "packages/**", "!packages/excluded"] }],
])("discovers workspace packages from a nested member with %j", (workspaces) => {
  writePackage(".", { workspaces });
  writePackage("workspace", { name: "app" });
  writePackage("packages/lib/ui", { name: "@demo/ui", scripts: { build: "tsc" } });
  writePackage("packages/excluded", { name: "excluded" });
  writePackage("packages/node_modules/dependency", { name: "dependency" });
  writeFileSync(join(fixture, "workspace", "package-lock.json"), "");
  const { manager, packages } = getWorkspaces(nested);
  expect(manager).toBe("yarn");
  expect([...packages.keys()].sort()).toEqual(["@demo/ui", "app"]);
  expect(packages.get("@demo/ui")).toEqual({
    directory: join(fixture, "packages/lib/ui"), scripts: { build: "tsc" },
  });
});

it("reads pnpm packages and exclusions without a lockfile for pnpm", () => {
  writeFileSync(join(fixture, "pnpm-workspace.yaml"), "packages:\n  - 'apps/*'\n  - '!apps/demo'\n");
  writePackage("apps/web", { name: "web" });
  writePackage("apps/demo", { name: "demo" });
  const { manager, packages } = getWorkspaces(nested);
  expect(manager).toBe("pnpm");
  expect([...packages.keys()]).toEqual(["web"]);
});

it("prefers a declared package manager over lockfiles", () => {
  writePackage(".", { packageManager: "bun@1.2.0", workspaces: ["workspace"] });
  writePackage("workspace", { name: "app" });
  expect(getWorkspaces(nested).manager).toBe("bun");
});

it("reports missing, empty and ambiguous workspaces", () => {
  expect(() => getWorkspaces(nested)).toThrow("No workspace found");
  writePackage(".", { workspaces: ["apps/*"] });
  expect(() => getWorkspaces(nested)).toThrow("No named workspace packages");
  writePackage("apps/a", { name: "duplicate" });
  writePackage("apps/b", { name: "duplicate" });
  expect(() => getWorkspaces(nested)).toThrow("Duplicate workspace package");
});
