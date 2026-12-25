"use client";
import { useId, useRef, useState, useLayoutEffect } from "react";
import { Archive, ArchiveRestore, Pin, Check, ChevronDown } from "lucide-react";
import type { Workspace } from "../lib/model";

export default function WorkspaceMenu({
  data,
  disabled,
  onAction,
}: {
  data: Workspace | null | undefined;
  disabled: boolean;
  onAction: (id: string, action: string) => Promise<void>;
}) {
  const id = useId(),
    panel = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const [archived, setArchived] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false);
  const projects = data?.projects ?? [];
  const count = projects.filter((p) => p.archived).length;
  const visible = projects
    .filter((p) => !!p.archived === archived)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  useLayoutEffect(() => {
    if (disabled) panel.current?.hidePopover();
  }, [disabled]);
  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const rect = trigger.current!.getBoundingClientRect(),
        menu = panel.current!;
      menu.style.left =
        Math.max(
          12,
          Math.min(rect.left, window.innerWidth - menu.offsetWidth - 12),
        ) + "px";
      const above =
        rect.top > window.innerHeight - rect.bottom &&
        window.innerHeight - rect.bottom < 330;
      menu.style.top = above ? "auto" : rect.bottom + 7 + "px";
      menu.style.bottom = above
        ? window.innerHeight - rect.top + 7 + "px"
        : "auto";
      menu.style.maxHeight =
        Math.max(
          100,
          (above ? rect.top : window.innerHeight - rect.bottom) - 20,
        ) + "px";
    }
    position();
    const current =
      panel.current?.querySelector<HTMLButtonElement>(
        ".project-link[aria-current=true]",
      ) ?? panel.current?.querySelector<HTMLButtonElement>(".project-link");
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: "nearest" });
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, archived]);
  async function update(project: string, action: string) {
    setPending(true);
    setError("");
    try {
      await onAction(project, action);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="select-control project-dropdown">
      <button
        ref={trigger}
        className="select-trigger"
        popoverTarget={id}
        aria-expanded={open}
        disabled={disabled || !projects.length}
        title={
          disabled
            ? "Save or discard drafts before switching projects"
            : "Switch project"
        }
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            panel.current?.showPopover();
          }
        }}
      >
        <span>
          {data?.project.name || "Select…"}
          {data?.project.archived ? " (archived)" : ""}
        </span>
        <ChevronDown size={14} />
      </button>
      <div
        id={id}
        ref={panel}
        popover="auto"
        className="select-options workspace-picker"
        role="group"
        aria-label="Workspaces"
        onToggle={(e) => {
          const shown = e.currentTarget.matches(":popover-open");
          setOpen(shown);
          if (shown) {
            setArchived(!projects.some((p) => !p.archived));
            setError("");
          }
        }}
        onKeyDown={(e) => {
          const rows = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>(
              ".project-link",
            ),
          );
          const index = rows.indexOf(e.target as HTMLButtonElement);
          if (!rows.length) return;
          let next = -1;
          if (e.key === "ArrowDown") next = (index + 1) % rows.length;
          else if (e.key === "ArrowUp")
            next = index <= 0 ? rows.length - 1 : index - 1;
          else if (e.key === "Home") next = 0;
          else if (e.key === "End") next = rows.length - 1;
          else if (
            e.key.length === 1 &&
            e.key !== " " &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          )
            next = visible.findIndex((p) =>
              p.name.toLowerCase().startsWith(e.key.toLowerCase()),
            );
          if (next >= 0) {
            e.preventDefault();
            rows[next].focus();
          }
        }}
      >
        <div className="workspace-switch">
          <button aria-pressed={!archived} onClick={() => setArchived(false)}>
            Active {projects.length - count}
          </button>
          <button aria-pressed={archived} onClick={() => setArchived(true)}>
            <Archive size={14} />
            Archived {count}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="workspace-rows" key={String(archived)}>
          {!visible.length && (
            <p>No {archived ? "archived" : "active"} workspaces</p>
          )}
          {visible.map((p) => {
            const summary = data?.projectSummaries?.find((s) => s.id === p.id);
            const selected = p.id === data?.project.id;
            const pin = (p.pinned ? "Unpin " : "Pin ") + p.name,
              archive = (archived ? "Unarchive " : "Archive ") + p.name;
            const Icon = archived ? ArchiveRestore : Archive;
            return (
              <div className="workspace-row" key={p.id}>
                <button
                  className="select-option project-link"
                  aria-current={selected}
                  onClick={() => {
                    panel.current?.hidePopover();
                    if (!selected)
                      window.location.href =
                        "/?project=" + encodeURIComponent(p.id);
                  }}
                >
                  <span className="select-option-copy">
                    <span>{p.name}</span>
                    {summary?.error ? (
                      <small>{summary.error}</small>
                    ) : (
                      <span className="select-option-stats">
                        <span>
                          <b>{summary?.progress ?? "—"}</b> progress
                        </span>
                        <span>
                          <b>{summary?.todos ?? "—"}</b> to-dos
                        </span>
                      </span>
                    )}
                  </span>
                  {selected && <Check className="option-check" size={15} />}
                </button>
                <button
                  className="workspace-action"
                  title={pin}
                  aria-label={pin}
                  aria-pressed={!!p.pinned}
                  disabled={pending}
                  onClick={() => update(p.id, p.pinned ? "unpin" : "pin")}
                >
                  <Pin size={16} fill={p.pinned ? "currentColor" : "none"} />
                </button>
                <button
                  className="workspace-action"
                  title={archive}
                  aria-label={archive}
                  disabled={pending}
                  onClick={() =>
                    update(p.id, archived ? "unarchive" : "archive")
                  }
                >
                  <Icon size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
