# afm-obsidian task runner.
# Single entry point for every development / CI operation. Every
# target runs inside Docker Compose; never invoke bun, esbuild,
# wasm-pack, or vitest on the host directly.

set shell := ["bash", "-euo", "pipefail", "-c"]
set dotenv-load := false

# --- internal helpers ---------------------------------------------------------

# Interactive dev container (TTY attached).
_dev := "docker compose run --rm dev"
# Non-interactive variant for CI-like invocations.
_ci  := "docker compose run --rm --no-TTY ci"

# --- metadata -----------------------------------------------------------------

# Default: list every recipe.
default:
    @just --list --unsorted

# --- wasm artifact ------------------------------------------------------------

# Build afm.wasm from the sibling afm repo. Writes /workspace/afm.wasm
# and /workspace/pkg/ on the host.
wasm:
    docker compose run --rm wasm

# --- node_modules ------------------------------------------------------------

# Install dependencies inside the dev container. Updates bun.lock as
# needed. NOTE: afm-obsidian doesn't (yet) take afm-wasm via
# `file:./pkg`, so this is independent of `wasm`. If/when we switch
# to a local pkg dependency, add `wasm` as a prerequisite here
# (mirroring aozora-obsidian's flow).
install:
    {{_dev}} bun install

# Frozen-lockfile install (CI mode). Fails if bun.lock is stale.
install-frozen:
    {{_ci}} bun install --frozen-lockfile

# --- TypeScript / plugin build ------------------------------------------------

# Production bundle (biome + tsc + esbuild + check-wasm hard-fail).
build: install
    {{_ci}} bun run build

# Watch-mode dev build (esbuild watch). Iterate on `src/` and reload
# the plugin in your Obsidian dev vault.
dev: install
    {{_dev}} bun run dev

# Vitest with coverage gate (C1 100% branches per CLAUDE.md).
test: install
    {{_ci}} bun run test

# Run all benchmarks; writes bench/results/latest.json.
bench: install
    {{_ci}} bun run bench

# Run benchmarks and fail if any regress >25% from the committed baseline.
bench-check: install
    {{_ci}} bun run bench:check

# Promote the latest bench results to baselines (commit the diff).
bench-update: install
    {{_dev}} bun run bench:update

# biome check + tsc --noEmit (no writes).
check: install
    {{_ci}} bun run check

# biome check --write + tsc --noEmit.
fix: install
    {{_dev}} bun run check:fix

# --- shell / inspection -------------------------------------------------------

# Drop into an interactive dev shell (bash inside dev container).
shell:
    {{_dev}} bash

# Run an arbitrary bun command inside dev. `just bun add foo` works.
bun *ARGS:
    {{_dev}} bun {{ARGS}}

# --- git hooks ----------------------------------------------------------------

# Install lefthook git hooks (pre-commit / commit-msg / pre-push).
# Idempotent — safe to re-run after lefthook.yml edits to refresh stubs.
# Requires lefthook on the host PATH (mise / homebrew / curl install).
hooks:
    lefthook install

# Remove lefthook git hook stubs from .git/hooks/.
hooks-uninstall:
    lefthook uninstall

# --- aggregate ----------------------------------------------------------------

# Local replica of the CI pipeline. Run before pushing.
# bench-check runs after test so that a perf regression doesn't mask
# a correctness regression (correctness is more important).
ci: check wasm test bench-check build

# --- cleanup ------------------------------------------------------------------

# Remove host-side build artifacts (named volumes are preserved).
clean:
    rm -rf main.js main.js.map afm.wasm pkg coverage dist

# Tear down all compose state (also wipes named volumes:
# node-modules, bun-cache, cargo-registry, cargo-target,
# wasm-pack-pkg). Run after toolchain bumps to force a cold rebuild.
nuke:
    docker compose down -v --remove-orphans
