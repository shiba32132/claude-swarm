---
name: engineering-standards
description: Code-shape policy for all code written or reviewed — solve the problem with the least code and least complexity. Six checkable tests (deletion, two-adapters, inline, diff, explanation, new-dependency), a smell table, the UI check and the pushback protocol. Use when writing, planning or reviewing code.
---

# Engineering standards

Goal: **the least code and least complexity that actually solves the problem** — the version a senior engineer would defend in review. **The repo overrides**: documented repo standards (CLAUDE.md, AGENTS.md, runbooks/, lint config) win over this baseline.

## The tests
1. **Deletion test** — imagine deleting the module/abstraction. If complexity vanishes, it was a pass-through: delete it. If it reappears across N callers, it earns its keep.
2. **Two-adapters rule** — one implementation behind an interface is hypothetical; two is real. No interface/strategy/plugin/config flag unless something varies across it *today* (YAGNI).
3. **Inline test** — could the helper be inlined at call sites with less total code? Inline it.
4. **Diff test** — every hunk required by the goal? No drive-by refactors/renames/reformatting. Exception: docs describing the changed thing update in the same diff.
5. **Explanation test** — explain the design in two sentences to someone who knows the codebase. Needs a diagram → too clever for the problem size.
6. **New-dependency test** — a package must be maintained, do something genuinely hard (crypto, parsing, dates), and replace >100 lines. Otherwise write the 20 lines.

**Deleting code is the best outcome.** Check whether an existing abstraction should die before building on top of it.

## UI check
A UI change is not done until you've opened it in a browser, screenshotted it, and checked readability, overflow, alignment and empty states. Put the screenshot path in the report.

## Smells → fix
| Smell | Fix |
|---|---|
| Speculative generality | delete until needed |
| Middle man | inline |
| Mysterious name | rename to what it does |
| Duplicated code | extract on the 2nd *real* occurrence (same reason to change) |
| Feature envy | move to the data's module |
| Data clumps | introduce the object |
| Primitive obsession | introduce the type |
| Repeated switches | lookup map / polymorphism |
| Shotgun surgery | consolidate the concern |
| Divergent change | split the concerns |
| Message chains | hide the traversal |
| Sediment (stale layers) | delete; git remembers |

## Pushback protocol
When a request/plan/pattern fails a test: object **once**, concretely, naming the test and sketching the simpler alternative ("fails the two-adapters test; the direct version is ~N lines"). If the user confirms their version, implement it without relitigating. In reviews, cite the test by name.
