import { ingest, alias } from "./sessions";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
export function hookTemplate(provider: string, profile: string) {
  if (
    !["codex", "agy", "claude"].includes(provider) ||
    !/^\w[\w-]{0,30}$/.test(profile)
  )
    throw Error("Use claude, codex or agy and a simple profile name");
  const events = ["SessionStart", "PreToolUse", "PostToolUse", "Stop"];
  if (provider === "agy") events.push("PreInvocation");
  else events.push("UserPromptSubmit", "PermissionRequest", "SessionEnd");
  if (provider === "claude") events.push("Notification", "PostToolUseFailure");
  const hooks = Object.fromEntries(
    events.map((event) => [
      event,
      [
        {
          hooks: [
            {
              type: "command",
              command:
                "petal sessions hook " + provider + " --profile " + profile,
              timeout: 5,
            },
          ],
        },
      ],
    ]),
  );
  return provider === "agy" ? { petal: hooks } : { hooks };
}
// Intentionally do not emit or store identity details.
export async function loginStatus(provider: string) {
  if (!["claude", "codex"].includes(provider))
    throw Error("Status available for claude and codex");
  const run = promisify(execFile);
  try {
    if (provider === "codex") {
      const { stdout, stderr } = await run(provider, ["login", "status"], {
        timeout: 5000,
      });
      return { signedIn: /Logged in/i.test(stdout + stderr) };
    }
    const { stdout } = await run(provider, ["auth", "status", "--json"], {
      timeout: 5000,
    });
    return { signedIn: JSON.parse(stdout).loggedIn === true };
  } catch (error) {
    if (
      provider === "claude" &&
      error &&
      typeof error === "object" &&
      "stdout" in error
    ) {
      try {
        if (JSON.parse(String(error.stdout)).loggedIn === false)
          return { signedIn: false };
      } catch {}
    }
    return { signedIn: null };
  }
}
export async function watch(port: string, profile: string) {
  alias(profile);
  if (!/^\d{1,5}$/.test(port) || +port > 65535 || +port < 1)
    throw Error("Supply a valid local OpenCode port");
  const response = await fetch("http://127.0.0.1:" + port + "/event", {
    redirect: "error",
    headers: {
      Accept: "text/event-stream",
      "x-opencode-directory": encodeURIComponent(process.cwd()),
    },
  });
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get("content-type")?.startsWith("text/event-stream")
  )
    throw Error("OpenCode event stream unavailable");
  let buffer = "";
  for await (const chunk of response.body.pipeThrough(
    new TextDecoderStream(),
  )) {
    buffer += chunk;
    if (buffer.length > 1048576) throw Error("OpenCode frame too large");
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      try {
        const e = JSON.parse(line.slice(5));
        if (!e.properties?.sessionID) continue;
        await ingest(
          "opencode",
          e,
          profile,
          e.properties.info?.directory ?? process.cwd(),
        );
      } catch {
        /* Unknown event shapes have no effect. */
      }
    }
  }
  throw Error("OpenCode disconnected. Restart the watcher.");
}
