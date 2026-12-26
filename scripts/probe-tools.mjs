import { execFileSync } from "node:child_process";

const run = (exe, args) =>
  execFileSync(exe, args, {
    encoding: "utf8",
    timeout: 10000,
    stdio: ["ignore", "pipe", "pipe"],
  });
for (const [exe, option] of Object.entries({
  codex: "resume",
  claude: "--resume",
  agy: "--conversation",
  opencode: "--session",
})) {
  try {
    const version = run(exe, ["--version"]).match(/\d+\.\d+\.\d+/)?.[0];
    let text = run(exe, ["--help"]);
    if (!text.includes(option))
      text = (await import("node:child_process")).spawnSync(exe, ["--help"], {
        encoding: "utf8",
        timeout: 10000,
      }).stderr;
    console.log(
      exe,
      version,
      text.includes(option) ? "resume advertised" : "check resume format",
    );
  } catch {
    console.log(exe, "unavailable");
  }
}
if (process.platform === "darwin")
  for (const app of [
    "Claude",
    "Codex",
    "Antigravity",
    "OpenCode",
    "Visual Studio Code",
    "Terminal",
    "Switchboard AI",
  ]) {
    try {
      const version = run("/usr/bin/osascript", [
        "-l",
        "JavaScript",
        "-e",
        `ObjC.import("AppKit"); const url=$.NSWorkspace.sharedWorkspace.fullPathForApplication("${app}"); if(url.isNil()) throw Error(); $.NSBundle.bundleWithPath(url).objectForInfoDictionaryKey("CFBundleShortVersionString").js`,
      ]);
      console.log(app, version.trim());
    } catch {
      console.log(app, "not resolved");
    }
  }
