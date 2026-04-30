#!/usr/bin/env node
// scripts/validate-manifest.mjs — manifest.json schema check.
//
// Validates that `manifest.json` carries the fields Obsidian's plugin
// loader requires. Run pre-commit (via lefthook) and pre-release.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { exit, stderr, stdout } from "node:process";

const REQUIRED_FIELDS = ["id", "name", "version", "minAppVersion", "description", "author"];

function validate() {
  const path = resolve("manifest.json");
  const raw = readFileSync(path, "utf8");
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (err) {
    stderr.write(`validate-manifest: invalid JSON: ${err.message}\n`);
    exit(1);
  }
  const missing = REQUIRED_FIELDS.filter(
    (k) => typeof manifest[k] !== "string" || manifest[k].length === 0,
  );
  if (missing.length > 0) {
    stderr.write(`validate-manifest: missing/empty fields: ${missing.join(", ")}\n`);
    exit(1);
  }
  if (!/^\d+\.\d+\.\d+/.test(manifest.version)) {
    stderr.write(`validate-manifest: version must be semver: ${manifest.version}\n`);
    exit(1);
  }
  if (typeof manifest.isDesktopOnly !== "boolean") {
    stderr.write("validate-manifest: isDesktopOnly must be boolean\n");
    exit(1);
  }
  stdout.write(`validate-manifest: ${manifest.id}@${manifest.version} OK\n`);
}

validate();
