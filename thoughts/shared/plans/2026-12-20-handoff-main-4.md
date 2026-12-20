# Handoff: Lead (main session 4)
Goal: run the swarm for claude-swarm and the user's other work (SolidWorks part F63-129-008, Tết theme for SLP charts on Azure DevOps). Fast, accurate, few tokens. Reply in Vietnamese, short. Windows is the user's main platform: test Windows carefully.
State:
- main = e4e5a95 (PR #34 merged: A read-guard, B statusline perf, C Windows slot liveness, D events paging, E handoff everywhere + local close-old-session by pid/start, CI, Windows hook quoting fix, test hang fix). PRs #33, #35, #36 merged into base claude/modest-ritchie-3h58mz, then #34 base → main. Nothing open.
- CI: .github/workflows/ci.yml (npm test Ubuntu/Windows/macOS, swarm-board plugin test+validate Ubuntu/Windows, windows-install real install + every hook via raw cmd /c, cmd /s, Git Bash; 15-min job timeout). Last runs 18/18 green. npm test 118/118.
- install.js now quotes only spaces inside paths (`C:/Program" "Files/...`); users must rerun install.js or wait for the 15-min self-update.
- C2's stray commit d18e989 on claude/swarm-c-windows-slot: dropped, no PR. Old Lead session_013thquHti1Hdp1vUa4vehg8 archived.
Open:
1. Optional (offer once): add per-hook timing to the Windows CI smoke to find why one hook took 33 s on a slow runner (suspect cold PowerShell in lib.js findClaudePid/runPowerShell; unproven).
2. Laptop work, blocked: list_computer_folders empty at 2026-12-20. Tết chart PR #1789 (Azure DevOps, branch feat/tet-chart-art, head 7dd465552, session_013thquHCng2bt8vs1xcbKFp; waiting Azure swarm Before/After screenshots) first, then SolidWorks F63-129-008 (session_013thquE23BerHRmPx2AmcAY; part done 146.31 g; open: Cosmetic Thread M5x0.8 on 2 holes, 2D .SLDDRW). Ask the user to turn on Remote Control (Claude desktop → Settings → Claude Code → Remote Control) and add the folder.
Rules: new session archives the old one on the user's first real prompt (read its notifications first). Never push to main or the base branch, never merge; the user merges. Repo guidelines in /home/user/claude-swarm/.claude/CLAUDE.md (mergeChecks = CI green; re-run a Windows job once if it fails only on timing).
Verify: git log origin/main -1 (expect e4e5a95); npm test 118 pass.
