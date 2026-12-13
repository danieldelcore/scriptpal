const { existsSync } = require("fs");
const { join } = require("path");
const { hasFile } = require("./file-manager");

const lockfiles = [
  ["yarn", "yarn.lock"],
  ["bun", "bun.lock"],
  ["bun", "bun.lockb"],
  ["pnpm", "pnpm-lock.yaml"],
  ["npm", "package-lock.json"],
];

function getWorkspaceManager(root, packageManager, hasPnpmWorkspace) {
  const declared = packageManager?.split("@")[0];
  if (lockfiles.some(([id]) => id === declared)) return declared;
  if (hasPnpmWorkspace) return "pnpm";
  return (
    lockfiles.find(([, file]) => existsSync(join(root, file)))?.[0] ?? "npm"
  );
}

function getPackageManager() {
  const packageManagers = lockfiles.map(([id, file]) => ({
    id,
    file: hasFile(file),
  }));

  const foundPackageManagers = packageManagers.filter(
    (manager) => typeof manager.file === "string"
  );

  if (!foundPackageManagers.length) {
    return "npm";
  }

  const closestPackageManager = foundPackageManagers.sort(
    (a, b) => b.file.split("/").length - a.file.split("/").length
  )[0];

  return closestPackageManager.id;
}

module.exports = { getPackageManager, getWorkspaceManager };
