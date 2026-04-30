# syntax=docker/dockerfile:1.7
# afm-obsidian dev / build / wasm container.
#
# Two toolchains coexist:
#   * Rust 1.95 + wasm-pack + binaryen — produces `afm.wasm` from the
#     sibling `afm` repo (its `crates/afm-wasm` driver, compiled
#     `wasm32-unknown-unknown` and run through a fresh `wasm-opt -O3`).
#   * Bun + Node — bundles the TypeScript plugin source (esbuild) and
#     runs the test / lint / typecheck gate (vitest + biome + tsc).
#
# Multi-stage so the runtime images stay lean:
#   wasm-toolchain → wasm-builder → wasm-output
#   bun-base → dev
#            → ci
#
# `afm` is supplied to BuildKit as an additional build context (see
# docker-compose.yml's `additional_contexts: afm: ../afm`).
# `docker buildx build --build-context afm=../afm` works on the CLI too.

ARG RUST_VERSION=1.95.0
ARG BUN_VERSION=1.2.23
ARG WASM_PACK_VERSION=0.14.0
ARG JUST_VERSION=1.36.0
# Upstream binaryen — Debian Bookworm's apt binaryen lags far enough
# behind that wasm-opt rejects Rust 1.95's bulk-memory + sign-ext
# opcodes even with `--all-features`. Pulling the prebuilt release
# from the WebAssembly/binaryen GitHub releases keeps us current.
ARG BINARYEN_VERSION=129

##############################################################################
# Stage: wasm-toolchain — Rust + wasm-pack + binaryen + system deps
##############################################################################
FROM rust:${RUST_VERSION}-bookworm AS wasm-toolchain

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && \
    apt-get install -y --no-install-recommends \
        build-essential \
        pkg-config \
        libssl-dev \
        clang \
        mold \
        curl \
        git \
        ca-certificates

ARG BINARYEN_VERSION
RUN mkdir -p /opt/binaryen \
    && curl -fsSL \
        "https://github.com/WebAssembly/binaryen/releases/download/version_${BINARYEN_VERSION}/binaryen-version_${BINARYEN_VERSION}-x86_64-linux.tar.gz" \
        | tar -xzC /opt/binaryen --strip-components=1 \
    && /opt/binaryen/bin/wasm-opt --version

RUN rustup target add wasm32-unknown-unknown

ARG WASM_PACK_VERSION
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    cargo install --locked --root /usr/local --version ${WASM_PACK_VERSION} wasm-pack

WORKDIR /afm

##############################################################################
# Stage: wasm-builder — produce afm.wasm from the sibling afm repo
##############################################################################
FROM wasm-toolchain AS wasm-builder

# Pull in the sibling afm repo from the additional build context.
COPY --from=afm . /afm

# wasm-pack writes pkg/ next to the crate; we then run a fresh
# binaryen wasm-opt over the artifact (the wasm-pack-bundled wasm-opt
# is bypassed via afm-wasm/Cargo.toml's `wasm-opt = false`).
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/afm/target,sharing=locked \
    wasm-pack build --target web --release crates/afm-wasm && \
    mkdir -p /out && \
    /opt/binaryen/bin/wasm-opt -O3 --all-features --enable-bulk-memory-opt \
        crates/afm-wasm/pkg/afm_wasm_bg.wasm \
        -o /out/afm.wasm && \
    cp -r crates/afm-wasm/pkg /out/pkg

##############################################################################
# Stage: wasm-output — file-only image consumed by `docker buildx --output`
##############################################################################
FROM scratch AS wasm-output

COPY --from=wasm-builder /out/afm.wasm /afm.wasm
COPY --from=wasm-builder /out/pkg /pkg

##############################################################################
# Stage: bun-base — Bun image + just + git
##############################################################################
FROM oven/bun:${BUN_VERSION}-debian AS bun-base

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && \
    apt-get install -y --no-install-recommends \
        git \
        curl \
        ca-certificates \
        xz-utils

ARG JUST_VERSION
RUN curl -fsSL https://just.systems/install.sh \
    | bash -s -- --to /usr/local/bin --tag ${JUST_VERSION}

WORKDIR /workspace

##############################################################################
# Stage: dev — interactive development (esbuild watch, vitest, shell)
##############################################################################
FROM bun-base AS dev

ENV NODE_ENV=development

CMD ["bash"]

##############################################################################
# Stage: ci — production build / typecheck / test gate
##############################################################################
FROM bun-base AS ci

ENV NODE_ENV=production \
    AFM_WASM_REQUIRED=1 \
    CI=true

CMD ["bash"]
