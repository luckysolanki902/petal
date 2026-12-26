import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import {
  atomicJSON,
  configDir,
  readProjects,
  vaultLock,
  vaultDir,
  type Project,
} from "./vault";
import { createStore } from "./store";
import { isComplete } from "./model";
const run = promisify(execFile);
export const providers = ["claude", "codex", "agy", "opencode"];
const transitions = new Map(
  Object.entries({
    SessionStart: "Idle",
    Setup: "Idle",
    UserPromptSubmit: "Running",
    PreToolUse: "Running",
    PostToolUse: "Running",
    PreInvocation: "Running",
    PostInvocation: "Idle",
    PermissionRequest: "Needs input",
    Stop: "Review",
    SessionEnd: "Closed",
    PostToolUseFailure: "Check failure",
    StopFailure: "Check failure",
    "permission.asked": "Needs input",
    "permission.replied": "Running",
    "session.idle": "Review",
    "session.error": "Check failure",
    "session.deleted": "Closed",
    "session.created": "Idle",
  }),
);
export function normalize(provider: string, input: any) {
  if (!providers.includes(provider)) throw Error("Unknown provider");
  const id =
    input.session_id ?? input.conversationId ?? input.properties?.sessionID;
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))
    throw Error("Invalid session ID");
  const event = input.hook_event_name ?? input.hookEventName ?? input.type;
  let state = transitions.get(event);
  if (
    event === "Notification" &&
    ["permission_prompt", "elicitation_dialog"].includes(
      input.notification_type,
    )
  )
    state = "Needs input";
  if (event === "session.status" && input.properties?.status?.type === "busy")
    state = "Running";
  if (!state) throw Error("Unsupported event");
  return { provider, id, state };
}
export function alias(name: unknown) {
  if (
    typeof name !== "string" ||
    !/^([\p{L}\p{N}][\p{L}\p{N} ._-]{0,39})$/u.test(name)
  )
    throw Error("Use a short profile label");
  return name;
}
export type Session = {
  key: string;
  project: string;
  root: string;
  provider: string;
  id: string;
  profile: string;
  state: string;
  at: number;
  updated: number;
  branch: string;
  file?: string;
  row?: string;
  role?: string;
  mute?: number;
  pane?: string;
  tty?: string;
  binding?: string;
  history: { at: number; state: string }[];
};
const file = path.join(configDir, "sessions-v2.json");
export async function sessions(): Promise<Session[]> {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024)
      throw Error("Invalid session index");
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}
async function edit(fn: (list: Session[]) => void) {
  for (let i = 0; ; i++) {
    try {
      return await vaultLock(async () => {
        const list = await sessions();
        fn(list);
        if (list.length > 500)
          throw Error("Session index full. Forget older sessions.");
        if (Buffer.byteLength(JSON.stringify(list, null, 2)) >= 8 * 1024 * 1024)
          throw Error("Session index too large");
        await atomicJSON(file, list);
      });
    } catch (e) {
      if (
        i >= 30 ||
        !(e instanceof Error && e.message.startsWith("Another storage"))
      )
        throw e;
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 30));
    }
  }
}
export function nearest(all: Project[], cwd: string) {
  return all
    .filter((p) => cwd === p.root || cwd.startsWith(p.root + path.sep))
    .sort((a, b) => b.root.length - a.root.length)[0];
}
async function branch(root: string) {
  try {
    return (
      await run("git", ["-C", root, "symbolic-ref", "--short", "HEAD"], {
        timeout: 1200,
        maxBuffer: 2048,
      })
    ).stdout.trim();
  } catch {
    return "";
  }
}
export async function ingest(
  provider: string,
  input: any,
  profile = "Unknown",
  cwd = process.cwd(),
  at = Date.now(),
  attachOnly = false,
) {
  const signal = normalize(provider, input);
  const real = await fs.realpath(cwd);
  const project = nearest(await readProjects(), real);
  if (!project) throw Error("No registered workspace here");
  const label = alias(profile);
  const ref = await branch(project.root);
  let key = "";
  await edit((list) => {
    const prior = list.find(
      (s) =>
        s.project === project.id &&
        s.provider === provider &&
        s.id === signal.id &&
        s.profile === label &&
        s.root === project.root &&
        s.branch === ref,
    );
    key = prior?.key ?? randomUUID();
    if (prior && (attachOnly || at < prior.at)) return;
    if (prior && prior.state === signal.state && at - prior.at < 10000) return;
    const entry: Session = prior ?? {
      ...signal,
      project: project.id,
      key,
      root: project.root,
      profile: label,
      branch: ref,
      at,
      updated: at,
      history: [],
    };
    if (!prior) list.push(entry);
    if (signal.state === "Closed") {
      delete entry.binding;
      delete entry.tty;
      delete entry.pane;
    }
    if (prior?.state !== signal.state || !prior) {
      entry.history.push({ state: signal.state, at });
      entry.history = entry.history.slice(-12);
      delete entry.mute;
    }
    Object.assign(entry, {
      at,
      state: signal.state,
      updated: Math.max(entry.updated + 1, Date.now()),
    });
  });
  return key;
}
export async function tasks(p: Project) {
  const data = await createStore(p.dataDir, vaultDir).workspace();
  if (data.files.some((f) => f.error)) throw Error("Unreadable collection");
  return data.files.flatMap((f) =>
    f.rows.map((r) => ({
      project: p.id,
      workspace: p.name,
      archived: !!p.archived,
      file: f.path,
      row: r.id,
      title: String(r.task || r.bug || r.id),
      status: String(r.status || ""),
      done: isComplete(r, f.path, data.configuration),
      evidence: Object.entries({
        Findings: r.rootCause,
        Changes: r.howFixed,
        Verification: r.retestingSummary,
        "Next step": r.statusDetail,
      }).flatMap(([label, value]) =>
        typeof value === "string" && value.trim()
          ? [{ label, value: value.slice(0, 500) }]
          : [],
      ),
    })),
  );
}
export async function change(key: string, action: string, body: any) {
  const s = (await sessions()).find((x) => x.key === key);
  if (!s) throw Error("Unknown session");
  if (action === "link") {
    const p = (await readProjects()).find(
      (p) => p.id === s.project && p.root === s.root,
    );
    if (
      !p ||
      !(await tasks(p)).some((t) => t.file === body.file && t.row === body.row)
    )
      throw Error("Choose a task from this workspace");
  }
  await edit((list) => {
    const index = list.findIndex((x) => x.key === key),
      current = list[index];
    if (
      !current ||
      current.updated !== s.updated ||
      (body.updated !== undefined && current.updated !== body.updated)
    )
      throw Error("Session changed. Refresh and retry.");
    switch (action) {
      case "forget":
        list.splice(index, 1);
        return;
      case "unlink":
        delete current.row;
        delete current.file;
        delete current.role;
        break;
      case "link":
        Object.assign(current, {
          file: body.file,
          row: body.row,
          role: alias(body.role || "Owner"),
        });
        break;
      case "snooze":
        current.mute = Date.now() + 900000;
        break;
      case "wake":
        delete current.mute;
        break;
      default:
        throw Error("Invalid action");
    }
    current.updated = Math.max(Date.now(), current.updated + 1);
  });
}
export function resume(s: Session) {
  if (
    !providers.includes(s.provider) ||
    !s.id.match(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
  )
    throw Error("Invalid target");
  return [
    s.provider,
    s.provider === "codex"
      ? "resume"
      : s.provider === "agy"
        ? "--conversation"
        : s.provider === "opencode"
          ? "--session"
          : "--resume",
    s.id,
  ];
}
export async function available(s: Session, all: Project[]) {
  if (!all.some((p) => p.id === s.project && p.root === s.root)) return false;
  try {
    return (
      (await fs.realpath(s.root)) === s.root &&
      (await branch(s.root)) === s.branch
    );
  } catch {
    return false;
  }
}
export async function dashboard() {
  const all = await readProjects(),
    list = await sessions(),
    unavailable: string[] = [];
  const rows = (
    await Promise.all(
      all.map(async (p) => {
        try {
          return await tasks(p);
        } catch {
          unavailable.push(p.name);
          return [];
        }
      }),
    )
  ).flat();
  const valid = new Map<string, Promise<boolean>>();
  const items = await Promise.all(
    list.map(async (s) => {
      const k = JSON.stringify([s.project, s.root, s.branch]);
      if (!valid.has(k)) valid.set(k, available(s, all));
      const ok = await valid.get(k);
      const p = all.find((p) => p.id === s.project);
      const { root, tty, pane, binding, ...rest } = s;
      return {
        ...rest,
        workspace: p?.name ?? "Removed workspace",
        archived: !!p?.archived,
        ok: !!ok,
        state: !ok
          ? "Recover"
          : s.state === "Running" && Date.now() - s.at > 900000
            ? "Last seen"
            : s.state,
        command: ok ? resume(s).join(" ") : "",
        focus: !!(tty || pane),
      };
    }),
  );
  return {
    items,
    rows,
    unavailable,
    projects: all.map(({ name, id, pinned, archived }) => ({
      name,
      id,
      pinned,
      archived,
    })),
  };
}
const apps = new Map<string, boolean>();
async function installed(name: string) {
  if (process.platform !== "darwin") return false;
  if (!apps.has(name)) {
    const present = await run(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        'ObjC.import("AppKit"); !$.NSWorkspace.sharedWorkspace.fullPathForApplication(' +
          JSON.stringify(name) +
          ").isNil()",
      ],
      { timeout: 2500 },
    ).then(
      (r) => r.stdout.trim() === "true",
      () => false,
    );
    apps.set(name, present);
  }
  return apps.get(name) ?? false;
}
export async function discover() {
  return Promise.all(
    providers.map(async (provider) => {
      const name = (
        {
          claude: "Claude",
          codex: "Codex",
          agy: "Antigravity",
          opencode: "OpenCode",
        } as Record<string, string>
      )[provider];
      const cli = (
        await Promise.all(
          (process.env.PATH || "")
            .split(path.delimiter)
            .filter((d) => path.isAbsolute(d))
            .map(async (d) => {
              try {
                await fs.access(
                  path.join(
                    d,
                    provider + (process.platform === "win32" ? ".exe" : ""),
                  ),
                  fs.constants.X_OK,
                );
                return true;
              } catch {
                return false;
              }
            }),
        )
      ).some(Boolean);
      const app = await installed(name);
      return { provider, name, cli, app };
    }),
  );
}
export async function terminalIdentity({
  pane,
  tty,
}: Pick<Session, "pane" | "tty">) {
  if (pane && /^%\d+$/.test(pane)) {
    const result = await run(
      "tmux",
      ["display-message", "-p", "-t", pane, "#{pid}:#{pane_pid}:#{pane_id}"],
      { timeout: 1200 },
    );
    if (/^\d+:\d+:%\d+$/.test(result.stdout.trim()))
      return result.stdout.trim();
  }
  if (tty && /^\/dev\/ttys\d+$/.test(tty)) {
    const info = await fs.stat(tty);
    if (info.isCharacterDevice()) {
      const result = await run(
        "/bin/ps",
        ["-t", tty.slice(5), "-o", "pid=,lstart="],
        { timeout: 1200 },
      );
      const leader = result.stdout.trim().split("\n")[0];
      if (leader) return tty + ":" + leader;
    }
  }
  throw Error("Unverified terminal");
}
export async function bind(key: string) {
  const pane = process.env.TMUX_PANE;
  const tty =
    !pane &&
    process.platform === "darwin" &&
    process.env.TERM_PROGRAM === "Apple_Terminal"
      ? await new Promise<string>((resolve, reject) => {
          const child = spawn("/usr/bin/tty", [], {
            stdio: ["inherit", "pipe", "ignore"],
          });
          let output = "";
          child.stdout.on("data", (b) => (output += b));
          child.on("error", reject);
          child.on("exit", () => resolve(output.trim()));
        })
      : undefined;
  if (!(pane && /^%\d+$/.test(pane)) && !(tty && /^\/dev\/ttys\d+$/.test(tty)))
    throw Error("Run bind inside the target tmux pane or Apple Terminal tab");
  const root = await fs.realpath(process.cwd());
  const binding = await terminalIdentity({ pane, tty });
  await edit((list) => {
    const s = list.find((x) => x.key === key && x.root === root);
    if (!s) throw Error("Run from the session workspace root");
    for (const other of list)
      if (other.binding === binding) {
        delete other.pane;
        delete other.tty;
        delete other.binding;
      }
    Object.assign(s, { pane, tty, binding, updated: Date.now() });
  });
}
