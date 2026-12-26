"use client";
import { useState, useEffect, useCallback } from "react";
import {
  Flower2,
  ArrowUpRight,
  Activity,
  Inbox,
  GitBranch,
  ChevronDown,
} from "lucide-react";
import type { dashboard, discover } from "../../lib/sessions";
import "./live.css";
type Board = Awaited<ReturnType<typeof dashboard>> & {
  tools: Awaited<ReturnType<typeof discover>>;
  token: string;
  terminal: boolean;
};
type Item = Board["items"][number];
type Task = Board["rows"][number];
const headers = { "X-Petal-Live": "1" };
function taskURL(t: Task) {
  return (
    "/?" + new URLSearchParams({ project: t.project, file: t.file, row: t.row })
  );
}
function age(at: number) {
  const m = Math.max(0, Math.floor((Date.now() - at) / 60000));
  return m < 1
    ? "just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
function needs(s: Item) {
  return ["Needs input", "Check failure", "Recover"].includes(s.state);
}
function muted(s: Item) {
  return (s.mute || 0) > Date.now();
}
function priority(s: Item) {
  return muted(s)
    ? 5
    : needs(s)
      ? 0
      : s.state === "Review"
        ? 1
        : s.state === "Running"
          ? 2
          : 3;
}
export default function Live() {
  const [data, set] = useState<Board>(),
    [busy, lock] = useState(""),
    [error, fail] = useState(""),
    [q, search] = useState(""),
    [view, choose] = useState("All"),
    [prev, last] = useState(0),
    [now, tick] = useState(0);
  const load = useCallback(async () => {
    const r = await fetch("/api/sessions", { headers, cache: "no-store" });
    if (!r.ok) throw Error();
    set(await r.json());
    tick(Date.now());
  }, []);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("attention"))
      choose("Needs you");
    last(Number(localStorage.getItem("petal:lastReview") || 0));
    function refresh() {
      load().catch(() =>
        fail("Could not refresh live activity. Check the local server."),
      );
    }
    refresh();
    function navigate(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,select,textarea,[contenteditable]"))
      )
        return;
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>(".live article"),
      );
      if (e.key === "/") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>(".livecontrols input")
          ?.focus();
      }
      if (!["j", "k"].includes(e.key) || !cards.length) return;
      const i = cards.findIndex((c) => c.contains(document.activeElement));
      cards[
        i < 0 ? 0 : (i + (e.key === "j" ? 1 : -1) + cards.length) % cards.length
      ].focus();
    }
    window.addEventListener("keydown", navigate);
    const t = setInterval(() => {
      if (!document.hidden) refresh();
    }, 8000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("keydown", navigate);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  async function act(s: Item, action: string, extra = {}) {
    if (busy) return;
    lock(s.key);
    try {
      fail("");
      const r = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "X-Petal-Token": data!.token,
        },
        body: JSON.stringify({
          key: s.key,
          updated: s.updated,
          action,
          ...extra,
        }),
      });
      if (!r.ok) throw Error();
      await load();
    } catch {
      fail(
        "Could not complete that action. Check the original session and refresh.",
      );
    } finally {
      lock("");
    }
  }
  const rows = data?.rows || [];
  const items = [...(data?.items || [])].sort(
    (a, b) => priority(a) - priority(b) || b.at - a.at,
  );
  const matches = (t: Task, s: Item) =>
    s.project === t.project && s.row === t.row && s.file === t.file;
  const task = (s: Item) => rows.find((t) => matches(t, s));
  const filters: Record<string, (s: Item) => boolean> = {
    All: () => true,
    "Needs you": (s) => needs(s) && !muted(s),
    Review: (s) => s.state === "Review" && !muted(s),
    Running: (s) => s.state === "Running",
    Unlinked: (s) => !task(s),
    "Since you left": (s) => s.at > prev,
    Snoozed: muted,
  };
  const hit = (...fields: unknown[]) =>
    fields.join(" ").toLowerCase().includes(q.toLowerCase().trim());
  const visible = items.filter(
    (s) =>
      filters[view]?.(s) &&
      hit(
        s.workspace,
        s.profile,
        s.provider,
        s.branch,
        task(s)?.title,
        s.role,
        s.state,
      ),
  );
  const other = rows.filter(
    (t) =>
      !t.archived &&
      !t.done &&
      !items.some((s) => matches(t, s)) &&
      hit(t.workspace, t.title, t.status),
  );
  return (
    <main className="live">
      <div className="livebar">
        <a href="/">
          <Flower2 />
          petal.
        </a>{" "}
        / All workspaces{" "}
        <span>
          {now
            ? "Updated " + new Date(now).toLocaleTimeString()
            : "Connecting…"}
        </span>
      </div>
      <h1>What needs you?</h1>
      <p aria-live="polite">
        {items.filter(filters["Needs you"]).length}{" "}
        {items.filter(filters["Needs you"]).length === 1 ? "needs" : "need"}{" "}
        attention · {items.filter(filters.Review).length} ready for review ·{" "}
        {items.length} sessions
      </p>
      <details className="connections">
        <summary>
          <Activity size={16} /> Connect tools <ChevronDown size={15} />
        </summary>
        {data?.tools.map((t) => (
          <p key={t.provider}>
            <strong>{t.name}</strong> ·{" "}
            {t.cli ? "CLI detected" : "CLI unavailable"}
            {t.app ? " · Mac app detected" : ""} ·{" "}
            {items.filter((s) => s.provider === t.provider).length} sessions
          </p>
        ))}
        <p>
          Run this in a registered project with your own session ID and profile
          label. Labels are local and do not verify accounts.
        </p>
        <code>petal sessions attach codex SESSION_ID --profile Work</code>
        <p>
          <a
            href="https://github.com/luckysolanki902/petal/blob/main/docs/live.md"
            target="_blank"
            rel="noreferrer"
          >
            Connect automatic events ↗
          </a>
        </p>
      </details>
      <div className="livecontrols">
        {[...Object.keys(filters), "Tasks"].map((f) => (
          <button key={f} aria-pressed={view === f} onClick={() => choose(f)}>
            {f}
          </button>
        ))}
        <input
          value={q}
          onChange={(e) => search(e.target.value)}
          aria-label="Search sessions"
          placeholder="Search  /"
          title="Press / to search, J or K to move between tasks"
        />
      </div>
      {view === "Since you left" && (
        <p>
          Session activity{" "}
          {prev
            ? "since " + new Date(prev).toLocaleString()
            : "across all recorded turns"}
          .{" "}
          <button
            onClick={() => {
              localStorage.setItem("petal:lastReview", String(now));
              last(now);
            }}
          >
            Mark seen
          </button>
        </p>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              fail("");
              load().catch(() => fail("Refresh failed"));
            }}
          >
            Refresh
          </button>
        </p>
      )}
      {data?.unavailable.length ? (
        <p role="alert">
          Unavailable workspaces · {data.unavailable.join(", ")}
        </p>
      ) : null}
      {view !== "Tasks" &&
        visible.map((s) => {
          const t = task(s),
            options = rows.filter((r) => r.project === s.project);
          const conflict =
            s.state === "Running" &&
            items.some(
              (x) =>
                x.key !== s.key &&
                x.project === s.project &&
                x.state === "Running",
            );
          const thread =
            s.provider === "codex" &&
            s.ok &&
            /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s.id);
          return (
            <article
              tabIndex={-1}
              key={s.key}
              inert={busy === s.key}
              aria-busy={busy === s.key}
            >
              <div className="livegrid">
                <div>
                  <b>
                    {t ? (
                      <a href={taskURL(t)}>{t.title}</a>
                    ) : s.row ? (
                      "Task unavailable"
                    ) : (
                      "Unlinked session"
                    )}
                  </b>
                  <small>
                    {s.workspace}
                    {s.archived ? " · Archived" : ""}{" "}
                    {s.branch && (
                      <>
                        <GitBranch size={13} />
                        {s.branch}
                      </>
                    )}
                  </small>
                </div>
                <div>
                  {data?.tools.find((x) => x.provider === s.provider)?.name}{" "}
                  {s.role && "· " + s.role}
                  <small>
                    {s.profile} · {s.id.slice(-8)}
                  </small>
                </div>
                <div>
                  <strong className="signal" data-state={s.state}>
                    {s.state}
                  </strong>
                  <small>
                    {age(s.at)}
                    {muted(s) ? " · Snoozed" : ""}
                  </small>
                </div>
                <div>
                  {s.focus &&
                  s.ok &&
                  s.state !== "Closed" &&
                  s.state !== "Last seen" ? (
                    <button onClick={() => act(s, "focus")}>Focus pane</button>
                  ) : thread &&
                    data?.tools.find((x) => x.provider === "codex")?.app ? (
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            "Check the active Codex profile matches " +
                              s.profile +
                              ". Open this thread?",
                          )
                        )
                          act(s, "thread");
                      }}
                    >
                      Open thread ↗
                    </button>
                  ) : data?.terminal &&
                    s.ok &&
                    ["Closed", "Review", "Idle", "Check failure"].includes(
                      s.state,
                    ) &&
                    data.tools.find((x) => x.provider === s.provider)?.cli ? (
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            "Open Terminal to resume " +
                              s.provider +
                              " for " +
                              s.profile +
                              "? Confirm the account there before continuing.",
                          )
                        )
                          act(s, "resume");
                      }}
                    >
                      Resume ↗
                    </button>
                  ) : t ? (
                    <a href={taskURL(t)}>
                      Open task <ArrowUpRight size={14} />
                    </a>
                  ) : null}
                </div>
              </div>
              {conflict && (
                <p className="urgent">
                  Shared checkout · another session is active here. Check for
                  overlapping edits.
                </p>
              )}
              {view === "Since you left" &&
                t?.evidence.map((x, i) => <p key={i}>{x}</p>)}
              <details>
                <summary>
                  {t ? "Handoff & evidence" : "Link task"}{" "}
                  <ChevronDown size={14} />
                </summary>
                {data?.tools.find((x) => x.provider === s.provider)?.app && (
                  <button onClick={() => act(s, "app")}>Open app</button>
                )}
                <p>
                  {s.history
                    .map((h) => h.state + " (" + age(h.at) + ")")
                    .join(" → ")}
                </p>
                {t && (
                  <>
                    <p>Task · {t.status || (t.done ? "Complete" : "Open")}</p>
                    {t.evidence.length ? (
                      t.evidence.map((x, i) => <p key={i}>{x}</p>)
                    ) : (
                      <p>No verification recorded.</p>
                    )}
                  </>
                )}
                {s.ok ? (
                  <>
                    <p>
                      Check the active account matches {s.profile} and the
                      original session has stopped before resuming in{" "}
                      {s.workspace}.
                    </p>
                    <code>{s.command}</code>{" "}
                    <button
                      onClick={() =>
                        navigator.clipboard
                          .writeText(s.command)
                          .catch(() =>
                            fail(
                              "Copy unavailable. Select the command manually.",
                            ),
                          )
                      }
                    >
                      Copy command
                    </button>
                  </>
                ) : (
                  <p>Restore the original checkout and branch to resume.</p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const r = options.find(
                      (o) =>
                        JSON.stringify([o.file, o.row]) === form.get("task"),
                    );
                    if (r)
                      act(s, "link", {
                        file: r.file,
                        row: r.row,
                        role: form.get("role"),
                      });
                  }}
                >
                  <select
                    name="task"
                    aria-label="Choose task"
                    required
                    defaultValue=""
                  >
                    <option disabled value="">
                      Choose a task
                    </option>
                    {options.map((o) => (
                      <option
                        key={JSON.stringify([o.file, o.row])}
                        value={JSON.stringify([o.file, o.row])}
                      >
                        {o.title} · {o.file} · {o.row}
                      </option>
                    ))}
                  </select>
                  <select name="role" aria-label="Role">
                    <option>Owner</option>
                    <option>Reviewer</option>
                    <option>Verifier</option>
                  </select>
                  <button>Link</button>
                </form>
                {t && <button onClick={() => act(s, "unlink")}>Unlink</button>}
                <button onClick={() => act(s, muted(s) ? "wake" : "snooze")}>
                  {muted(s) ? "Wake" : "Snooze 15 min"}
                </button>
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Forget this local session link? Task evidence stays intact.",
                      )
                    )
                      act(s, "forget");
                  }}
                >
                  Forget
                </button>
              </details>
            </article>
          );
        })}
      {((view === "All" && other.length > 0) || view === "Tasks") && (
        <>
          {view === "Tasks" &&
            !rows.some(
              (t) => !t.archived && hit(t.workspace, t.title, t.status),
            ) && <p>No matching tasks.</p>}
          <h2>
            {view === "Tasks"
              ? "Active workspaces"
              : "Open tasks without a session"}
          </h2>
          {(view === "Tasks"
            ? rows.filter(
                (t) => !t.archived && hit(t.workspace, t.title, t.status),
              )
            : other
          ).map((t) => (
            <article
              tabIndex={-1}
              key={JSON.stringify([t.project, t.file, t.row])}
            >
              <a href={taskURL(t)}>{t.title}</a>
              <small>
                {t.workspace} · {t.status || (t.done ? "Complete" : "Open")}{" "}
                {items
                  .filter((s) => matches(t, s))
                  .map((s) => " · " + s.provider + " / " + s.profile)}
              </small>
            </article>
          ))}
        </>
      )}
      {data && !visible.length && view !== "Tasks" && (
        <p>
          <Inbox size={18} />{" "}
          {items.length
            ? "No matching sessions."
            : "Connect a tool above to see sessions here."}
        </p>
      )}
    </main>
  );
}
