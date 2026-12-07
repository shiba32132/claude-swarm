---
name: remember
description: Capture or recall a durable lesson for the swarm (Lead-level memory) in .claude/swarm/LEARNINGS.md — one fact per entry as "When X, do Y" plus evidence. Use when the user says remember/note this, after a task taught something reusable, or before starting work in an area ("recall").
argument-hint: "capture <insight> | recall <topic>"
---

# Remember

File: `.claude/swarm/LEARNINGS.md` in the project root (create it with a `# Swarm learnings` header if missing). Workers keep their own memory via `memory: project`; this file is Lead's shared, human-readable layer.

## recall <topic>
Grep the file (and `.claude/agent-memory/*/` if present) for the topic; summarize relevant entries in ≤5 lines before planning.

## capture <insight>
1. Search for an existing entry on the same rule. If found, **edit it** — never file a twin.
2. Append:
   ```markdown
   ### <searchable title, e.g. "Vitest needs --pool=forks in this repo">
   - Rule: When <X>, do <Y>.
   - Evidence: <what was seen, where — file:line / command / date>
   - Scope: <repo / tool / version>
   ```
3. Not a learning: status lines, pass/fail results, things the repo already documents, unverified claims.
4. When the same team standard is captured twice, offer to promote it into the project `CLAUDE.md`.
