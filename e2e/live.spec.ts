import { test, expect } from "@playwright/test";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
const home = mkdtempSync(path.join(tmpdir(), "petal-browser-")),
  root = path.join(home, "demo");
mkdirSync(root);
let base = "",
  key = "";
function cli(args: string[], input = "") {
  return execFileSync(
    process.execPath,
    [path.resolve("bin/petal.mjs"), ...args],
    {
      encoding: "utf8",
      input,
      cwd: root,
      env: { ...process.env, PETAL_HOME: path.join(home, "home"), HOME: home },
    },
  );
}
function event(type: string, id = "fixture1") {
  cli(
    ["sessions", "hook", "claude", "--profile", "Work"],
    JSON.stringify({
      session_id: id,
      hook_event_name: type,
      prompt: "PRIVATE_TEST_MARKER",
    }),
  );
}
test.beforeAll(async () => {
  cli(["init", root, "--name", "Demo", "--no-agent-files"]);
  cli(["task", "add", "--title", "Verify checkout"]);
  event("PermissionRequest");
  key = JSON.parse(cli(["sessions", "list"]))[0].key;
  const port = await new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address() as { port: number };
      s.close(() => resolve(a.port));
    });
  });
  base = "http://127.0.0.1:" + port;
  cli(["--no-open", "--port", String(port)]);
});
test.afterAll(() => {
  try {
    cli(["stop"]);
  } finally {
    rmSync(home, { force: true, recursive: true });
  }
});
test("same-origin capability and minimal responses", async ({ request }) => {
  const url = base + "/api/sessions",
    headers = { "X-Petal-Live": "1" };
  expect((await request.get(url)).status()).toBe(403);
  expect(
    (
      await request.get(url, {
        headers: { ...headers, Origin: "http://localhost:1234" },
      })
    ).status(),
  ).toBe(403);
  const res = await request.get(url, { headers });
  expect(res.ok()).toBeTruthy();
  expect(await res.text()).not.toContain("PRIVATE_TEST_MARKER");
  expect(
    (
      await request.post(url, {
        headers: { ...headers, Origin: base },
        data: { key, action: "forget" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(url, {
        headers: {
          ...headers,
          Origin: base,
          "X-Petal-Token": (await res.json()).token,
        },
        data: { key, action: "forget", updated: 1 },
      })
    ).status(),
  ).toBe(409);
});
test("links survive refresh and do not mark a task complete", async ({
  page,
}) => {
  await page.goto(base);
  await page.getByRole("link", { name: "All workspaces", exact: true }).click();
  const card = page.locator("article").filter({ hasText: "fixture1" });
  await expect(card).toContainText("Needs input");
  await card.locator(".handoff > summary").click();
  await card.getByLabel("Choose task").selectOption({ index: 1 });
  await card.getByLabel("Role").selectOption("Reviewer");
  await card.getByRole("button", { name: "Link", exact: true }).click();
  await expect(card.locator(".livegrid")).toContainText("Reviewer");
  await card.getByText("Snooze 15 min").click();
  await expect(card).toContainText("Snoozed");
  event("Stop");
  await page.reload();
  await expect(card.locator("strong")).toHaveText("Review");
  await expect(card).not.toContainText("Snoozed");
  await card.getByRole("link", { name: "Verify checkout" }).click();
  await expect(page).toHaveURL(/row=/);
  await expect(page.getByText("Verify checkout").first()).toBeVisible();
  expect(
    JSON.parse(cli(["task", "list"])).files.flatMap((f: any) => f.rows)[0]
      .status,
  ).not.toBe("Done");
});
test("concurrent work, search, mobile filters and recovery", async ({
  page,
}) => {
  event("UserPromptSubmit", "parallel1");
  event("PreToolUse", "parallel2");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(base + "/live");
  await page.getByRole("button", { name: "Running", exact: true }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByText(/Shared checkout/)).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByLabel("Search sessions").fill("no such task");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByLabel("Search sessions").fill("Work");
  await expect(page.locator("article")).toHaveCount(2);
});
test("archived workspaces keep blocked sessions and allow explicit removal", async ({
  page,
}) => {
  const project = JSON.parse(cli(["projects"]))[0].id;
  try {
    cli(["projects", "archive", "--project", project]);
    event("PermissionRequest", "blocked7");
    await page.goto(base + "/live");
    await page.getByRole("button", { name: "Needs you" }).click();
    const row = page.locator("article").filter({ hasText: "blocked7" });
    await expect(row).toContainText("Archived");
    await row.locator(".handoff > summary").click();
    page.once("dialog", (d) => d.accept());
    await row.getByText("Forget").click();
    await expect(row).toHaveCount(0);
    expect(
      JSON.parse(cli(["task", "list"])).files.flatMap((f: any) => f.rows),
    ).toHaveLength(1);
  } finally {
    cli(["projects", "unarchive", "--project", project]);
  }
});
test("keyboard navigation, handoff history and unlinking", async ({ page }) => {
  event("Stop", "handoff1");
  await page.goto(base + "/live");
  const card = page.locator("article").filter({ hasText: "handoff1" });
  await expect(card).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search sessions")).toBeFocused();
  await page.getByLabel("Search sessions").fill("Demo");
  await page.getByRole("button", { name: "Since you left" }).click();
  await expect(card).toBeVisible();
  await page.keyboard.press("j");
  await expect(page.locator("article").first()).toBeFocused();
  await card.locator(".handoff > summary").click();
  await card.getByLabel("Choose task").selectOption({ index: 1 });
  await card.getByRole("button", { name: "Link", exact: true }).click();
  await expect(card.locator(".livegrid")).toContainText("Verify checkout");
  await card.locator(".manage > summary").click();
  await card.getByText("Unlink", { exact: true }).click();
  await expect(card.locator(".livegrid")).toContainText("Unlinked session");
  await page.getByText("Mark seen").click();
  await expect(card).toHaveCount(0);
});
test("task board creation, search, workspace navigation and mobile layout", async ({
  page,
}) => {
  await page.goto(base + "/live");
  await page
    .getByRole("navigation", { name: "Petal navigation" })
    .getByRole("link", { name: "Demo" })
    .click();
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.getByLabel("New item title").fill("Check receipt totals");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await page.getByLabel("Search tasks").fill("receipt");
  await expect(
    page.getByRole("button", { name: "Check receipt totals", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Verify checkout", exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByRole("button", { name: /^To-do/ })
    .first()
    .click();
  await expect(page.getByLabel("Search tasks")).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "New to-do", exact: true }),
  ).toBeVisible();
});
