import { hookTemplate, watch, loginStatus } from "./connect";
import { spawn } from "node:child_process";
import {
  ingest,
  bind,
  change,
  dashboard,
  discover,
  sessions,
  available,
  resume,
} from "./sessions";
import { readProjects } from "./vault";
export async function sessionCLI(args: string[]) {
  const [action, key] = args;
  function flag(name: string) {
    const i = args.indexOf("--" + name);
    return i < 0 ? undefined : args[i + 1];
  }
  if (action === "template")
    return hookTemplate(key, flag("profile") ?? "Unknown");
  if (action === "status") return loginStatus(key);
  if (action === "watch" && key === "opencode")
    return watch(flag("port") ?? "4096", flag("profile") ?? "Unknown");
  if (action === "tools") return discover();
  if (action === "list" || !action) return (await dashboard()).items;
  if (action === "hook") {
    try {
      let text = "";
      for await (const buf of process.stdin) {
        text += buf;
        if (text.length > 65536) return;
      }
      const input = JSON.parse(text);
      await ingest(
        key,
        input,
        flag("profile") ?? "Unknown",
        input.cwd ?? process.cwd(),
      );
    } catch {
      /* Hooks must never block agent decisions or log private inputs. */
    }
    return;
  }
  if (action === "attach") {
    const id =
      args[2] === "current" && key === "codex"
        ? process.env.CODEX_THREAD_ID
        : args[2];
    const token = await ingest(
      key,
      { session_id: id, type: "SessionStart" },
      flag("profile"),
      process.cwd(),
      Date.now(),
      true,
    );
    if (flag("row"))
      await change(token, "link", {
        file: flag("file"),
        row: flag("row"),
        role: flag("role"),
      });
    return { key: token };
  }
  if (action === "bind") return bind(key);
  if (action === "resume" || action === "resume-window") {
    const s = (await sessions()).find((s) => s.key === key);
    if (
      !s ||
      !(await available(s, await readProjects())) ||
      (action === "resume"
        ? s.profile !== flag("profile") || !args.includes("--confirm")
        : String(s.updated) !== args[2]) ||
      !process.stdin.isTTY
    )
      throw Error(
        "Check the original workspace and active account. Use --profile LABEL --confirm in a terminal.",
      );
    if (
      ["Running", "Needs input"].includes(s.state) &&
      Date.now() - s.at < 900000
    )
      throw Error("Session may be active. Focus it instead.");
    if (action === "resume-window") {
      const { createInterface } = await import("node:readline/promises");
      const reader = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      const answer = await reader.question(
        "Check your active " +
          s.provider +
          " account (" +
          s.profile +
          ") and checkout " +
          JSON.stringify(s.root) +
          ". Type resume to continue: ",
      );
      reader.close();
      if (answer !== "resume") return;
      if (
        !(await sessions()).some(
          (row) => row.key === key && row.updated === s.updated,
        ) ||
        !(await available(s, await readProjects()))
      )
        throw Error("Session changed");
    }
    const [exe, ...rest] = resume(s);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(exe, rest, { cwd: s.root, stdio: "inherit" });
      child.once("error", reject);
      child.once("exit", (code) =>
        code === 0 ? resolve() : reject(Error("Resume failed")),
      );
    });
    return;
  }
  await change(key, action, {
    file: flag("file"),
    row: flag("row"),
    role: flag("role"),
  });
  return { ok: true };
}
