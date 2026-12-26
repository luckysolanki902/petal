import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
test("isolated live workspace", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "petal-jobs-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = await fs.realpath(dir);
  process.env.PETAL_HOME = path.join(root, "config");
  const {
    normalize,
    alias,
    ingest,
    dashboard,
    sessions,
    resume,
    change,
    nearest,
    available,
  } = await import("../lib/sessions");
  const cli = path.resolve("bin/petal.mjs");
  function cmd(args: string[], input = "") {
    return execFileSync(process.execPath, [cli, ...args], {
      cwd: root,
      env: { ...process.env, HOME: root },
      input,
      encoding: "utf8",
    });
  }
  cmd(["init", root, "--name", "Mock", "--no-agent-files"]);
  cmd(["task", "add", "--title", "Verify"]);
  const [task] = (await dashboard()).rows;
  for (const [provider, payload, state] of [
    ["codex", { session_id: "uuid", hook_event_name: "Stop" }, "Review"],
    [
      "claude",
      {
        session_id: "uuid",
        hook_event_name: "Notification",
        notification_type: "permission_prompt",
      },
      "Needs input",
    ],
    [
      "agy",
      { conversationId: "uuid", hookEventName: "PreInvocation" },
      "Running",
    ],
    [
      "opencode",
      { properties: { sessionID: "uuid" }, type: "session.idle" },
      "Review",
    ],
  ] as const)
    await t.test(provider + " metadata only", () =>
      assert.deepEqual(
        normalize(provider, {
          ...payload,
          prompt: "private",
          tool_input: "private",
        }),
        { provider, id: "uuid", state },
      ),
    );
  for (const value of [
    "",
    "../bad",
    "--help",
    "ok;whoami",
    "\n",
    "a".repeat(129),
    null,
    {},
    false,
    "🐞",
  ])
    await t.test(
      "reject untrusted id " + JSON.stringify(value).slice(0, 14),
      () => {
        assert.throws(() =>
          normalize("codex", { session_id: value, type: "Stop" }),
        );
        assert.throws(() => alias(value));
      },
    );
  await t.test("unknown events and unregistered roots", async () => {
    assert.throws(() => normalize("other", { session_id: "id", type: "Stop" }));
    assert.throws(() =>
      normalize("codex", { session_id: "id", type: "constructor" }),
    );
    await assert.rejects(
      ingest(
        "codex",
        { session_id: "id", type: "Stop" },
        "Work",
        path.dirname(root),
      ),
    );
    const roots = [root, root + "/sub"].map((root) => ({
      id: root,
      root,
      dataDir: root,
      name: "Mock",
    }));
    assert.equal(nearest(roots, root + "/sub/foo")?.root, root + "/sub");
    assert.equal(nearest(roots, root + "-other"), undefined);
  });
  const signal = { session_id: "session", type: "PermissionRequest" };
  const key = await ingest("claude", signal, "Work", root);
  const initial = (await sessions())[0];
  await t.test("reattachment preserves unanswered permissions", () => {
    const linked = JSON.parse(
      cmd(["sessions", "attach", "claude", "session", "--profile", "Work"]),
    );
    assert.equal(linked.key, key);
    assert.equal(JSON.parse(cmd(["sessions", "list"]))[0].state, "Needs input");
  });
  await t.test(
    "duplicates and older events cannot clear a pending decision",
    async () => {
      await ingest("claude", signal, "Work", root);
      await ingest(
        "claude",
        { ...signal, type: "Stop" },
        "Work",
        root,
        initial.at - 1,
      );
      assert.deepEqual((await sessions())[0], initial);
    },
  );
  await t.test("profile isolation and safe resume arguments", async () => {
    assert.notEqual(await ingest("claude", signal, "Personal", root), key);
    for (const [provider, flag] of Object.entries({
      codex: "resume",
      claude: "--resume",
      agy: "--conversation",
      opencode: "--session",
    }))
      assert.deepEqual(resume({ ...initial, provider }), [
        provider,
        flag,
        "session",
      ]);
    assert.throws(() => resume({ ...initial, id: "--help" }));
  });
  await t.test("task selection is scoped and revision checked", async () => {
    await assert.rejects(
      change(key, "link", { file: "../file", row: task.row }),
    );
    await change(key, "link", task);
    await assert.rejects(change(key, "unlink", { updated: initial.updated }));
    await change(key, "snooze", {});
    assert.ok((await sessions())[0].mute);
    await ingest("claude", { ...signal, type: "Stop" }, "Work", root);
    const [s] = await sessions();
    assert.equal(s.mute, undefined);
    assert.equal(s.row, task.row);
    assert.equal((await dashboard()).rows[0].done, false);
    await change(key, "unlink", {});
    assert.equal((await sessions())[0].row, undefined);
    await change(key, "forget", {});
    await assert.rejects(change(key, "forget", {}));
  });
  await t.test(
    "simultaneous notifications survive, history is bounded",
    async () => {
      await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          ingest(
            "agy",
            { conversationId: "id" + i, type: "Stop" },
            "Work",
            root,
          ),
        ),
      );
      assert.equal((await sessions()).length, 21);
      for (let i = 0; i < 18; i++)
        await ingest(
          "agy",
          { conversationId: "id1", type: i % 2 ? "Stop" : "PreToolUse" },
          "Work",
          root,
        );
      assert.equal(
        (await sessions()).find((x) => x.id === "id1")?.history.length,
        12,
      );
    },
  );
  await t.test("unknown liveness and missing checkouts", async () => {
    await ingest(
      "codex",
      { session_id: "old", type: "PreToolUse" },
      "Work",
      root,
      Date.now() - 3600000,
    );
    assert.equal(
      (await dashboard()).items.find((x) => x.id === "old")?.state,
      "Last seen",
    );
    assert.equal(await available(initial, []), false);
  });
  await t.test(
    "hooks keep secrets out of Git and degrade silently",
    async () => {
      const hook = ["sessions", "hook", "codex"];
      for (const input of [
        "{",
        "x".repeat(70000),
        JSON.stringify({
          ...signal,
          prompt: "SECRET_123",
          tool_input: { apiKey: "SECRET_123" },
        }),
      ])
        assert.equal(cmd(hook, input), "");
      const index = path.join(process.env.PETAL_HOME!, "sessions-v2.json");
      assert.doesNotMatch(
        await fs.readFile(index, "utf8"),
        /SECRET_123|tool_input|prompt/,
      );
      assert.equal((await fs.stat(index)).mode & 0o077, 0);
      assert.ok(
        !(
          await fs.readdir(path.join(process.env.PETAL_HOME!, "data"))
        ).includes("sessions-v2.json"),
      );
    },
  );
});
test("templates never interpolate arbitrary input and watchers stay on loopback", async () => {
  const { hookTemplate, watch } = await import("../lib/connect");
  for (const agent of ["claude", "codex", "agy"]) {
    assert.match(
      JSON.stringify(hookTemplate(agent, "Work")),
      new RegExp("petal sessions hook " + agent + " --profile Work"),
    );
  }
  for (const name of [
    "--debug",
    "hello world",
    "test; echo",
    "../",
    "a\nb",
    "$PATH",
  ])
    assert.throws(() => hookTemplate("codex", name));
  for (const port of ["0", "65536", "123/path", "23@host", "//localhost", ""])
    await assert.rejects(watch(port, "Work"));
});
test("thread links select only the verified application and exact ID", async () => {
  const { threadTarget } = await import("../lib/focus");
  const id = "00000000-1111-2222-3333-444444444444";
  const target = { provider: "codex", id } as import("../lib/sessions").Session;
  assert.deepEqual(threadTarget(target), [
    "-b",
    "com.openai.codex",
    "codex://threads/" + id,
  ]);
  for (const bad of ["../", id + "?prompt=test", id + "#test", "new"])
    assert.throws(() => threadTarget({ ...target, id: bad }));
  assert.throws(() => threadTarget({ ...target, provider: "claude" }));
});
