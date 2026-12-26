# Petal

See which coding agent needs you across projects. Link Claude Code, Codex, Antigravity and OpenCode sessions to local tasks, return to a conversation and review the evidence after the terminal closes.

![Petal Live](https://raw.githubusercontent.com/luckysolanki902/petal/main/docs/images/live.jpg)

## Install

Requires **Python 3.10+, Node.js 22+, npm and Git**. This Python launcher bundles the Petal application. First launch uses npm to install its dependencies into a private user cache. Later launches reuse that installation. Use one installation method per environment to avoid competing petal commands.

```sh
pipx install petal-workspace
petal --version
petal sessions tools
petal
```

Choose Add workspace to connect a project. To install the optional local agent skills, run `petal setup`. Session events require [opt-in hooks or a local OpenCode watcher](https://github.com/luckysolanki902/petal/blob/main/docs/live.md). Petal keeps tasks in local JSON and supports Git checkpoints. No Petal account, telemetry or hosted service is required.

[Full documentation and native npm install](https://github.com/luckysolanki902/petal)
