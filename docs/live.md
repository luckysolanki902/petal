# Live sessions

Open **Live sessions** in the navigation to view all registered projects. Use **Needs you** for decisions, **Review** for completed turns and **Tasks** for active workspace tasks. Search with / and move between cards with J and K. Snooze suppresses a pending reminder for 15 minutes or until a state change. **Since you left** uses a browser-local Mark seen timestamp. Task evidence reflects the current saved fields.

## Link a session

Run these commands from the registered checkout. Replace SESSION_ID and KEY with real values. Choose an account label that you recognize.

```sh
petal sessions tools
petal sessions attach claude SESSION_ID --profile Work
petal sessions list
petal sessions link KEY --file data/feature.work.json --row ROW_ID --role Reviewer
```

Inside Codex, use `petal sessions attach codex current --profile Work` when CODEX_THREAD_ID is available. The other provider names are agy and opencode. In the dashboard expand **Link task**, pick a task and choose Owner, Reviewer or Verifier. Different sessions can contribute to the same task. Bindings use a workspace, collection and row ID. A task's status stays independent of session activity.

Use `petal sessions status claude` or `petal sessions status codex` to check local CLI login status. Unknown means Petal could not determine it. Labels are supplied by you. They cannot authenticate or switch accounts. Prefer short aliases to personal details.

## Automatic events

Generate the snippet for one client. Merge it into your existing configuration, preserving other hooks. Review each command, ensure the intended Petal 2.0 executable is on PATH and enable trusted hooks in that client. Never redirect over existing settings. Remove the added entries to disconnect.

| CLI         | Command                                                    | Project configuration                                                                                                                                           |
| ----------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | `petal sessions template claude --profile Work`            | [Claude hooks](https://code.claude.com/docs/en/hooks) in .claude/settings.local.json                                                                            |
| Codex       | `petal sessions template codex --profile Work`             | [Codex hooks](https://developers.openai.com/codex/hooks) in .codex/hooks.json                                                                                   |
| Antigravity | `petal sessions template agy --profile Work`               | [Google hooks](https://antigravity.google/docs/hooks/) in .agents/hooks.json                                                                                    |
| OpenCode    | `petal sessions watch opencode --port 4096 --profile Work` | Run alongside a trusted local OpenCode server in this project. Stop with Ctrl+C. Restart after disconnect. Only unauthenticated loopback streams are supported. |

Use the same profile label for hooks and manual attachment. Configure separate project roots for separate worktrees. Events inherit the nearest registered root. A shared checkout warning indicates concurrent activity, without inspecting individual writes. Different clients and versions emit different events. If no signal arrives, attach manually. Petal never approves a permission request. Running means recent activity. After 15 quiet minutes it changes to Last seen. Review means a turn stopped. Verify the work before completing a task.

## Return safely

- **Open thread** addresses a local Codex UUID through its macOS bundle. Check the active profile first. **Open app** launches a detected Mac app without selecting a conversation.
- From the checkout root inside Apple Terminal or tmux use `petal sessions bind KEY`. **Focus pane** checks a terminal fingerprint and activity age. It selects a tab or pane, without typing into it. Only use a dedicated terminal. Rebind after a restart. macOS may require Automation permission.
- **Resume** in the installed macOS dashboard opens Terminal and asks you to type resume after checking the account and project. In another terminal use `petal sessions resume KEY --profile Work --confirm`. Stop any existing writer first. On other platforms use the CLI or copy the provider command from session details.
- Restore a missing checkout or changed branch before resuming. The stored project root and Git branch are checks, not proof of repository identity. Detached heads and unregistered nested worktrees need manual verification. Open saved evidence if a conversation is gone.

## Local data

The private sessions-v2.json file in PETAL_HOME sits outside the checkpoint repository. It contains IDs, local paths, branches, aliases, link metadata, optional terminal identifiers and up to 12 state changes per session. The index holds up to 500 sessions and 8 MiB. Hooks discard unsupported events, unregistered roots, oversized input and write failures without interrupting the agent. They retain no prompts, raw event bodies or tool output. Keep PETAL_HOME private and trust only local users and apps. The web API's origin and capability checks do not isolate malicious local processes.

Use `petal sessions unlink KEY` to detach a task or `petal sessions forget KEY` to erase the entry. Active hooks can register a new entry when more events arrive. No app settings change during installation.
