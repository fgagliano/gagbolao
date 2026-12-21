import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { encryptChoice } from "@/lib/crypto";

type Choice = "TEAM1" | "DRAW" | "TEAM2";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: Request) {
  const playerId = cookies().get("fp_player")?.value || "";
  if (!playerId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const gameId = String(body?.gameId || "");
  const choice = body?.choice as Choice;
  let groupId = String(body?.groupId || "").trim();

  if (!gameId || !choice || !["TEAM1", "DRAW", "TEAM2"].includes(choice)) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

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

  if (!groupId) {
    return NextResponse.json({ error: "Grupo não selecionado." }, { status: 400 });
  }

  // Confirma se o jogador pertence ao grupo
  const [membership] = await sql`
    select 1
    from public.group_members
    where group_id = ${groupId} and player_id = ${playerId}
    limit 1
  `;

  if (!membership) {
    return NextResponse.json({ error: "Você não participa deste grupo." }, { status: 403 });
  }

  // Trava se bloco já revelou
  const [row] = await sql`
    select b.id as block_id, min(g2.kickoff_at) as kickoff_min
    from public.games g
    join public.blocks b on b.id = g.block_id
    join public.games g2 on g2.block_id = b.id
    where g.id = ${gameId}
    group by b.id
    limit 1
  `;

  const kickoffMin = row?.kickoff_min ? new Date(row.kickoff_min) : null;
  const isRevealed = kickoffMin ? new Date() >= kickoffMin : false;

  if (isRevealed) {
    return NextResponse.json(
      { error: "Palpites travados (kickoff do bloco já iniciou)." },
      { status: 403 }
    );
  }

  const encrypted = encryptChoice(choice);

  await sql`
    insert into public.picks (group_id, player_id, game_id, encrypted_choice)
    values (${groupId}, ${playerId}, ${gameId}, ${encrypted})
    on conflict (group_id, player_id, game_id)
    do update set encrypted_choice = excluded.encrypted_choice, updated_at = now()
  `;

  return NextResponse.json({ ok: true });
}