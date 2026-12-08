// Kickoff Clash — make.fun dossier builder.
//
// This entrypoint stages the game and its screenshots into the output
// directory and then asks the bundled makefun vendor module to build the
// canonical dossier from the staged copy. The whole pipeline is
// deterministic: the output directory is rebuilt from scratch on every
// run, files are copied in sorted order, and nothing in the output
// depends on the clock, randomness, or absolute paths.

import { cpSync } from "node:fs";
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildDossier } from "./vendor/makefun-game.ts";

// Folders that belong in the dossier, relative to the repository root.
const STAGED_FOLDERS = ["game", "screenshots"] as const;

// Caps for the best-soccer-game bounty (see RULES.txt).
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function repositoryRoot(): string {
  // main.ts lives at the repository root, so its own directory is the root.
  return dirname(fileURLToPath(import.meta.url));
}

function targetDirectory(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv !== undefined && fromEnv !== "") {
    return resolve(fromEnv);
  }
  return "/output";
}

function resetDirectory(dir: string): void {
  // Remove any stale contents from a previous run, then recreate empty.
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

function copyTreeSorted(source: string, destination: string): void {
  // Copy one directory tree, visiting entries in sorted order so the
  // on-disk layout is identical on every run.
  mkdirSync(destination, { recursive: true });
  const entries = readdirSync(source).sort();
  for (const entry of entries) {
    const from = join(source, entry);
    const to = join(destination, entry);
    if (statSync(from).isDirectory()) {
      copyTreeSorted(from, to);
    } else {
      cpSync(from, to);
    }
  }
}

function main(): void {
  const root = repositoryRoot();
  const outDir = targetDirectory();

  resetDirectory(outDir);

  for (const folder of STAGED_FOLDERS) {
    copyTreeSorted(join(root, folder), join(outDir, folder));
  }

  // buildDossier reads game/ and screenshots/ out of the directory it is
  // given, so point it at the freshly staged output directory.
  const dossierBytes = buildDossier(outDir, DOSSIER_CAPS);
  writeFileSync(join(outDir, "dossier.json"), dossierBytes);
}

main();
