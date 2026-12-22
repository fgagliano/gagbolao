import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const groupId = (url.searchParams.get("groupId") ?? "").trim();

  const rows = groupId
    ? await sql`
        select p.id, p.name
        from public.players p
        join public.group_members gm on gm.player_id = p.id
        where gm.group_id = ${groupId}
          and p.active = true
        order by p.name asc
      `
    : await sql`
        select id, name
        from public.players
        where active = true
        order by name asc
      `;

  const res = NextResponse.json({ ok: true, players: rows });
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
}