import { redirect } from "next/navigation";
import ProgressWorkspace from "../components/workspace";
import { readProjects } from "../lib/vault";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // Resolve a bare launch once so registry changes cannot redirect draft saves.
  if (!params.project) {
    const projects = await readProjects().catch(() => []);
    const active = projects.filter((p) => !p.archived);
    const initial = active.find((p) => p.pinned) ?? active[0] ?? projects[0];
    if (initial && initial.id !== projects[0]?.id) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params))
        if (typeof value === "string") query.set(key, value);
      query.set("project", initial.id);
      redirect("/?" + query);
    }
  }
  return <ProgressWorkspace />;
}
