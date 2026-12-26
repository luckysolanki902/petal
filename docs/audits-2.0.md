# Petal 2.0 engineering review

Scope covers the Live dashboard, local adapters, task links, terminal handoffs, CLI distribution and CI. These grades are an internal assessment. A means strong automated evidence, B means the core path works with material untested cases. A plus or minus reflects the remaining risk within each category. This review is neither a penetration test nor third-party certification.

| Audit | Grade | Checks and residual work |
|---|---|---|
| Access and launch safety | B+ | Local Host, exact write origin, custom request header, process token, bounded request length, revision checks and frame protection. Thread URLs require a UUID and the Codex bundle ID. Terminal receives quoted installation arguments and an opaque key. CLI resume rechecks the checkout. A malicious process running as this user is outside the trust boundary. Test Apple Automation denial and pane reuse on more machines. |
| Privacy | A− | Tests submit private markers and verify metadata-only storage, owner-only file permissions, API responses and package exclusion. No conversation scan, raw prompt retention or analytics. Session identifiers, labels and paths remain sensitive. External hooks can send raw payloads into local process memory. |
| Correctness and task integrity | A− | Verified workspace scoping, nested roots, custom completion logic, duplicate and older signals, multiple profiles, revision conflicts and unchanged task completion. Reattachment preserves pending input. Simultaneous activity is an advisory signal. It cannot establish which files agents changed. |
| Lifecycle and recovery | B+ | Twenty concurrent writers, a capped history, 500-entry limit, expiry of running indicators, archived alerts, unlink, forget and reloading links. Check branch and root before returning. No guaranteed delivery during a crash. Late provider events without timestamps use receipt order. A detached HEAD or recreated checkout needs human verification. |
| Performance and resource limits | B | The session index is bounded to 8 MiB, hooks ignore oversized input, and polling pauses on hidden pages. Checkout probes are shared within a refresh. The dashboard still reads workspace evidence every eight seconds. Large multi-repo workloads need profiling before claiming a latency target. |
| UX and accessibility | B+ | Chromium tests cover task navigation, snoozing, mobile width, keyboard search, focus movement, handoff, archived sessions and review history. Dark-mode visual review used fictional data. Screen-reader, high-zoom and additional browser validation are outstanding. |
| Agent compatibility | B | See the device matrix below. Local account labels require user verification. No universal discovery of pre-existing chats. OpenCode requires a local event stream. App detection, browser-to-Terminal launch and Apple Terminal focus are macOS-specific. |
| Distribution and supply chain | B+ | Clean install, production build, typecheck, automated tests, package leakage checks, installed tarball API and live session smoke. Production npm audit returned zero findings. Full audit found four development-only findings (two high, two moderate) in the SVGO selector/DOM tree. The icon script uses controlled package inputs. Avoid untrusted SVG and review compatible upstream fixes. |

## Device matrix

- macOS Launch Services detected Claude and Codex. Both accepted an explicit app launch. The default codex scheme handler differed from the installed Codex app. Thread routing therefore targets com.openai.codex explicitly. App launch success alone does not prove exact thread focus.
- Claude Code 2.1.282 reported signed out. Initialization-only mode with a temporary Setup hook delivered a real session. No authenticated conversation was opened.
- Codex CLI 0.172.0 reported signed in. A disposable app-server thread returned an ID that the current-thread attachment matched. The ephemeral no-turn test emitted no automatic event. Permission events have fixture coverage.
- OpenCode 1.19.4 created and deleted a temporary session. The watcher captured Idle and Closed with the same ID.
- Antigravity CLI 1.5.20 listed an isolated conversation directory and exposed conversation resume. Hook delivery is covered with fixtures only. The desktop app was unavailable.
- No existing user transcripts, permissions, global hook files or real workspaces were changed. No model prompts were sent. Live tmux and Apple Terminal tab selection, alternate-account resume and signed-in agent turns remain manual acceptance tests.

## Reproduction

Use Node 22, npm ci, npm run build, npm run typecheck, npm test, npm run verify:package, npm run smoke:package, npx playwright install chromium and npm run test:e2e. Compare npm audit --omit=dev with npm audit. Run node scripts/probe-tools.mjs on a machine with trusted CLI binaries. The probe reports app discovery and help support only.
