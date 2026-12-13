"use strict";

const { existsSync, readFileSync } = require("fs");
const { dirname, join, resolve } = require("path");
const glob = require("fast-glob");
const yaml = require("js-yaml");
const { getWorkspaceManager } = require("./detect-pkg-manager");

function findWorkspace(root) {
  while (true) {
    const manifest = join(root, "package.json");
    const pkg = existsSync(manifest)
      ? JSON.parse(readFileSync(manifest, "utf8"))
      : {};
    const pnpmFile = join(root, "pnpm-workspace.yaml");
    const pnpm = existsSync(pnpmFile);
    if (pnpm || pkg.workspaces) {
      const patterns = pnpm
        ? yaml.load(readFileSync(pnpmFile, "utf8"))?.packages ?? ["**"]
        : pkg.workspaces.packages ?? pkg.workspaces;
      if (
        !Array.isArray(patterns) ||
        patterns.some((p) => typeof p !== "string" || !p)
      ) {
        throw new Error(`Invalid workspace patterns in ${root}.`);
      }
      const manager = getWorkspaceManager(root, pkg.packageManager, pnpm);
      return { root, patterns, manager };
    }
    if (dirname(root) === root)
      throw new Error("No workspace found in this directory or its parents.");
    root = dirname(root);
  }
}

function getWorkspaces(cwd = process.cwd()) {
  const { root, patterns, manager } = findWorkspace(cwd);
  const files = glob.sync(
    patterns.map((p) => `${p.replace(/\/+$/, "")}/package.json`),
    {
      cwd: root,
      ignore: ["**/node_modules/**", "**/.git/**"],
      followSymbolicLinks: false,
    }
  );
  const packages = new Map();
  for (const file of files) {
    const path = resolve(root, file);
    if (dirname(path) === root) continue;
    const { name, scripts } = JSON.parse(readFileSync(path, "utf8"));
    if (!name) continue;
    if (packages.has(name))
      throw new Error(`Duplicate workspace package "${name}".`);
    packages.set(name, { directory: dirname(path), scripts });
  }
  if (!packages.size)
    throw new Error(`No named workspace packages found in ${root}.`);
  return { manager, packages };
}

module.exports = { getWorkspaces };
