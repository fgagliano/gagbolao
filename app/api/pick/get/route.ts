import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { decryptChoice } from "@/lib/crypto";

type Choice = "TEAM1" | "DRAW" | "TEAM2";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const playerId = cookies().get("fp_player")?.value || "";
  if (!playerId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const url = new URL(req.url);
  let groupId = (url.searchParams.get("groupId") ?? "").trim();

  if (!groupId) {
    const [fallbackGroup] = await sql`
      select g.id
      from public.groups g
      join public.group_members gm on gm.group_id = g.id
      where gm.player_id = ${playerId} and g.active = true
      order by g.created_at asc
      limit 1
    `;
    groupId = fallbackGroup?.id || "";
  }

  const rows = groupId
    ? ((await sql`
        select p.game_id, p.encrypted_choice
        from public.picks p
        where p.player_id = ${playerId}
          and p.group_id = ${groupId}
      `) as any[])
    : [];

  const picks: Record<string, Choice> = {};
  for (const r of rows) {
    try {
      picks[r.game_id] = decryptChoice(r.encrypted_choice) as Choice;
    } catch {
      // ignora se corrompido
    }
  }

  return NextResponse.json({ ok: true, picks });
}