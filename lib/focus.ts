import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { terminalIdentity, available, type Session } from "./sessions";
import { readProjects } from "./vault";
const run = promisify(execFile);
export async function focus(s: Session) {
  if (!(await available(s, await readProjects())))
    throw Error("Checkout changed");
  if (s.state === "Closed" || Date.now() - s.at > 900000)
    throw Error("Rebind this terminal first");
  if (!s.binding || s.binding !== (await terminalIdentity(s)))
    throw Error("Terminal changed");
  if (s.pane && /^%\d+$/.test(s.pane)) {
    const info = await run(
      "tmux",
      ["display-message", "-p", "-t", s.pane, "#{pane_current_path}"],
      { timeout: 1500 },
    );
    if (info.stdout.trim() !== s.root) throw Error("Pane moved");
    await run("tmux", ["select-window", "-t", s.pane], { timeout: 1500 });
    await run("tmux", ["select-pane", "-t", s.pane], { timeout: 1500 });
    return;
  }
  if (
    process.platform === "darwin" &&
    s.tty &&
    /^\/dev\/ttys\d+$/.test(s.tty)
  ) {
    await run(
      "/usr/bin/osascript",
      [
        "-e",
        `tell application "Terminal"
 repeat with w in windows
 repeat with t in tabs of w
 if tty of t is "${s.tty}" then
 set selected tab of w to t
 set index of w to 1
 activate
 return
 end if
 end repeat
 end repeat
 error "Terminal tab unavailable"
 end tell`,
      ],
      { timeout: 4000 },
    );
    return;
  }
  throw Error("No bound terminal");
}

// Only trusted application paths and the opaque index key go to Terminal.
// The CLI re-reads the target locally before asking for interactive confirmation.
export async function resumeWindow(s: Session) {
  if (
    process.platform !== "darwin" ||
    !process.env.PETAL_APP_ROOT ||
    !["Closed", "Review", "Idle", "Check failure"].includes(s.state) ||
    !(await available(s, await readProjects())) ||
    !/^[-a-f0-9]{36}$/.test(s.key)
  )
    throw Error("Unsafe resume");
  const { configDir } = await import("./vault");
  await run(
    "/usr/bin/osascript",
    [
      "-e",
      `on run argv
 set launchLine to "PETAL_HOME=" & quoted form of (item 1 of argv) & " " & quoted form of (item 2 of argv) & " " & quoted form of (item 3 of argv) & " sessions resume-window " & quoted form of (item 4 of argv) & " " & quoted form of (item 5 of argv)
 tell application "Terminal"
 activate
 do script launchLine
 end tell
 end run`,
      configDir,
      process.execPath,
      process.env.PETAL_APP_ROOT + "/bin/petal.mjs",
      s.key,
      String(s.updated),
    ],
    { timeout: 15000 },
  );
}
export async function openApp(s: Session) {
  const app = new Map([
    ["claude", "Claude"],
    ["codex", "Codex"],
    ["agy", "Antigravity"],
    ["opencode", "OpenCode"],
  ]).get(s.provider);
  if (process.platform !== "darwin" || !app) throw Error("Unsupported app");
  await run("/usr/bin/open", ["-a", app], { timeout: 5000 });
}
export function threadTarget(s: Session) {
  if (
    s.provider !== "codex" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s.id)
  )
    throw Error("Invalid thread");
  return ["-b", "com.openai.codex", "codex://threads/" + s.id];
}
export async function openThread(s: Session) {
  if (
    process.platform !== "darwin" ||
    !(await available(s, await readProjects()))
  )
    throw Error("Cannot open thread");
  await run("/usr/bin/open", threadTarget(s), { timeout: 5000 });
}
