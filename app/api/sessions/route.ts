import { randomUUID } from "node:crypto";
import { dashboard, change, sessions, discover } from "../../../lib/sessions";
import { focus, openApp, resumeWindow, openThread } from "../../../lib/focus";
export const dynamic = "force-dynamic";
const token = randomUUID();
function valid(r: Request) {
  const host = r.headers.get("host");
  return (
    !!host &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    r.headers.get("x-petal-live") === "1" &&
    (!r.headers.get("origin") || r.headers.get("origin") === "http://" + host)
  );
}
export async function GET(r: Request) {
  if (!valid(r)) return new Response(null, { status: 403 });
  try {
    return Response.json(
      {
        ...(await dashboard()),
        tools: await discover(),
        terminal: process.platform === "darwin" && !!process.env.PETAL_APP_ROOT,
        token,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Cannot read sessions" }, { status: 500 });
  }
}
export async function POST(r: Request) {
  if (
    !valid(r) ||
    r.headers.get("origin") !== "http://" + r.headers.get("host") ||
    r.headers.get("x-petal-token") !== token
  )
    return new Response(null, { status: 403 });
  if (!/^\d{1,4}$/.test(r.headers.get("content-length") || ""))
    return new Response(null, { status: 413 });
  try {
    const data = await r.json();
    if (!Number.isSafeInteger(data.updated)) throw Error();
    if (["focus", "app", "resume", "thread"].includes(data.action)) {
      const s = (await sessions()).find(
        (v) => v.key === data.key && v.updated === data.updated,
      );
      if (!s) throw Error();
      if (data.action === "focus") await focus(s);
      else if (data.action === "app") await openApp(s);
      else if (data.action === "thread") await openThread(s);
      else await resumeWindow(s);
    } else await change(data.key, data.action, data);
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      {
        error:
          "Action unavailable. Check the session, task and checkout, then retry.",
      },
      { status: 409 },
    );
  }
}
