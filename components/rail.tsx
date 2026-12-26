import {
  Flower2,
  PanelsTopLeft,
  Radio,
  Pin,
  PanelLeft,
  Archive,
} from "lucide-react";
import { useState, type ReactNode } from "react";
type Project = {
  name: string;
  id: string;
  archived?: boolean;
  pinned?: boolean;
};
export default function Rail({
  projects,
  current,
  children,
  live = false,
}: {
  projects: Project[];
  current?: string;
  children?: ReactNode;
  live?: boolean;
}) {
  const [collapsed, collapse] = useState(false);
  const active = projects
    .filter((x) => !x.archived)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const archived = projects.filter((x) => x.archived);
  const project = (p: Project) => (
    <a
      key={p.id}
      href={"/?project=" + encodeURIComponent(p.id)}
      aria-current={current === p.id ? "page" : undefined}
    >
      <i
        aria-hidden="true"
        className="monogram"
        style={{
          backgroundColor: `hsl(${Array.from(p.id).reduce((v, c) => (v * 31 + c.charCodeAt(0)) % 360, 0)} 40% 41%)`,
        }}
      >
        {Array.from(p.name)[0]?.toUpperCase()}
      </i>
      <span>{p.name}</span>
      {p.pinned && <Pin size={13} aria-label="Pinned" />}
    </a>
  );
  return (
    <nav
      data-collapsed={collapsed}
      className="petal-rail"
      aria-label="Petal navigation"
    >
      <button
        type="button"
        className="rail-toggle"
        aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
        aria-expanded={!collapsed}
        onClick={() => collapse(!collapsed)}
      >
        <PanelLeft size={18} />
      </button>
      <a className="rail-brand" href="/">
        <Flower2 size={26} />
        petal.
      </a>
      <div className="rail-main">
        <a href="/" aria-current={!live ? "page" : undefined}>
          <PanelsTopLeft size={17} />
          Task board
        </a>
        <a
          href="/live"
          aria-label="All workspaces"
          aria-current={live ? "page" : undefined}
        >
          <Radio size={17} />
          Live sessions
        </a>
      </div>
      {children}
      <div className="rail-projects">
        <h3>Workspaces</h3>
        {active.map(project)}
        {archived.length > 0 && (
          <details>
            <summary>
              <Archive size={15} />
              Archived ({archived.length})
            </summary>
            {archived.map(project)}
          </details>
        )}
      </div>
    </nav>
  );
}
