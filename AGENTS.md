---
description: Strict architectural, concurrency, performance, and verification invariants for migrating a codebase to idiomatic, high-efficiency Go.
---

# Go Migration & Performance Engineering Rules

## 1. Core Migration Philosophy
- **Translate intent, never syntax:** Do NOT do line-by-line ports from Python, TypeScript/JS, or Java. Map dynamic patterns to idiomatic Go:
  - Classes/inheritance -> Small structs + composition + consumer-defined interfaces.
  - Exceptions/try-catch -> Explicit `error` return values wrapped with `fmt.Errorf("context: %w", err)`.
  - Dynamic dicts/any -> Typed `struct` definitions; avoid `map[string]any` or `any` outside thin serialization boundaries.
- **Vertical slices only:** Migrate one cohesive package or vertical slice at a time. Never rewrite the entire repository in one pass.
- **Standard library first:** Prefer `net/http` (with Go 1.22+ method/path routing), `context`, `log/slog`, `errors`, `slices`, and `maps` before introducing third-party dependencies.

## 2. Package & API Design
- Follow standard Go layout: `cmd/<app>/main.go` for entrypoints, `internal/` for private domain, transport, and storage packages.
- **Accept interfaces, return structs:** Define small (1–3 method) interfaces in the *consumer* package, not the producer package.
- Never use `init()` functions or package-level mutable state. Wire dependencies explicitly via constructors (`NewService(...)`).
- Never call `panic()` in library/domain packages; reserve `os.Exit` / `log.Fatal` strictly for `cmd/*/main.go`.

## 3. Concurrency & Lifecycle Safety
- **Mandatory `context.Context`:** Pass `ctx context.Context` as the first parameter to every I/O, DB, HTTP, or long-running function. Never store `context.Context` inside a struct.
- **Bounded concurrency only:** Never spawn unbounded `go func()` loops. Use `golang.org/x/sync/errgroup` with `g.SetLimit(n)` or a bounded semaphore/worker pool.
- **Zero goroutine leaks:** Every spawned goroutine must have a deterministic exit path via `ctx.Done()` or channel closure. Always `defer` resource cleanup (`rows.Close()`, `resp.Body.Close()`, `cancel()`).

## 4. Memory & Hot-Path Efficiency
- **Preallocate slices and maps** whenever capacity is known or estimable (`make([]T, 0, n)`, `make(map[K]V, n)`).
- **Avoid unnecessary heap escapes & copies:**
  - Use `strings.Builder` or `bytes.Buffer` instead of `+` concatenation in loops.
  - Stream large payloads with `io.Reader` / `io.Writer` instead of `io.ReadAll` into `[]byte`.
  - Pass large read-only structs by pointer (`*T`), but keep small value types (`time.Time`, small structs, slices, interfaces) by value.
- **Database & HTTP efficiency:** Reuse a single `sql.DB` pool and configured `*http.Client` (with explicit timeouts) across the application—never instantiate them per request. Avoid N+1 queries; batch lookups.

## 5. Mandatory Verification Loop (Before Claiming Done)
After creating or modifying any `.go` file, you MUST execute these commands in the terminal and fix all issues before finishing:
1. `gofmt -s -w .`
2. `go vet ./...`
3. `go test -race -count=1 ./...`
4. For hot-path, parser, or concurrency-heavy modules, write a `Benchmark*` function and run `go test -bench=. -benchmem ./<pkg>` to verify zero unexpected allocations.

## 6. Hard Prohibitions
- NEVER ignore errors with `_ = ...` unless explicitly documented why (e.g., `defer f.Close()` on read-only handles).
- NEVER leave unused imports, dead code, or `TODO` stubs in migrated functions.
- NEVER claim a migration step is complete without showing clean `go test -race` output.

