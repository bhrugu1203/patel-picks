import { getSettings, putSettings } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import type { SettingsKey, SettingsMap } from "@/lib/types";

const isKey = (k: string): k is SettingsKey => k in DEFAULT_SETTINGS;

export async function GET(_req: Request, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!isKey(key)) return Response.json({ error: "unknown key" }, { status: 404 });
  return Response.json(getSettings(key));
}

export async function PUT(req: Request, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!isKey(key)) return Response.json({ error: "unknown key" }, { status: 404 });
  const value = (await req.json()) as SettingsMap[typeof key];
  putSettings(key, value);
  return Response.json({ ok: true });
}
