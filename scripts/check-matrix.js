#!/usr/bin/env node

/**
 * Runs `npm run check` on every Node version CI does, so a release is not the
 * first place a version difference is discovered.
 *
 * CI builds on Node 20 and 22. Development happens on whatever is installed, which
 * has been well ahead of both, and a test that leans on something newer than 20
 * passes locally and fails on push. This finds the interpreters where Homebrew
 * keeps keg-only formulae, reports the ones it cannot find rather than pretending
 * they passed, and exits non-zero if any run fails.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSIONS = ["20", "22"];

/** Where a keg-only Node lives, on either Homebrew prefix. */
function interpreterFor(version) {
  const candidates = [
    `/opt/homebrew/opt/node@${version}/bin`,
    `/usr/local/opt/node@${version}/bin`,
  ];
  return candidates.find((directory) => fs.existsSync(path.join(directory, "node"))) || null;
}

let failed = 0;
let skipped = 0;

for (const version of VERSIONS) {
  const directory = interpreterFor(version);
  if (!directory) {
    skipped += 1;
    console.log(`— Node ${version} is not installed. Install it with: brew install node@${version}`);
    continue;
  }

  const reported = execFileSync(path.join(directory, "node"), ["--version"], { encoding: "utf8" }).trim();
  process.stdout.write(`· Node ${reported} … `);
  try {
    execFileSync("npm", ["run", "check"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: `${directory}:${process.env.PATH}` },
      stdio: ["ignore", "pipe", "pipe"],
    });
    console.log("passed");
  } catch (error) {
    failed += 1;
    console.log("FAILED");
    // The whole output, because the point of running this is to read the failure.
    process.stdout.write(`${error.stdout || ""}${error.stderr || ""}\n`);
  }
}

if (skipped === VERSIONS.length) {
  console.log("\nNothing was verified: none of the versions CI uses are installed here.");
  process.exit(1);
}
if (failed > 0) {
  console.log(`\n${failed} of ${VERSIONS.length} versions failed. CI will fail the same way.`);
  process.exit(1);
}
console.log(`\nEvery installed version CI uses passed${skipped > 0 ? `, and ${skipped} was skipped` : ""}.`);
