import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { decryptChoice } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Choice = "TEAM1" | "DRAW" | "TEAM2";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const requestedChampId = (url.searchParams.get("championshipId") ?? "").trim();
  const requestedGroupId = (url.searchParams.get("groupId") ?? "").trim();

  const [group] = requestedGroupId
    ? await sql`
        select id, name, invite_code
        from public.groups
        where id = ${requestedGroupId}
        limit 1
      `
    : await sql`
        select id, name, invite_code
        from public.groups
        where active = true
        order by created_at asc
        limit 1
      `;

  const [championship] = requestedChampId
    ? await sql`
        select id, name, year, active, total_rounds, games_per_round
        from public.championships
        where id = ${requestedChampId}
        limit 1
      `
    : group
      ? await sql`
          select c.id, c.name, c.year, c.active, c.total_rounds, c.games_per_round
          from public.championships c
          join public.group_championships gc on gc.championship_id = c.id
          where gc.group_id = ${group.id}
          order by c.active desc, c.year desc, c.created_at desc
          limit 1
        `
      : [];

  if (!championship) {
    const res = NextResponse.json({
      group: group ?? null,
      championship: null,
      block: null,
      players: [],
      games: [],
      isRevealed: false,
      grid: [],
    });
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  }

  let [block] = await sql`
    select b.id, b.round
    from public.blocks b
    join public.games g on g.block_id = b.id
    where b.championship_id = ${championship.id}
    group by b.id, b.round
    having min(g.kickoff_at) > now()
    order by b.round asc
    limit 1
  `;

  if (!block) {
    [block] = await sql`
      select id, round
      from public.blocks
      where championship_id = ${championship.id}
      order by round desc
      limit 1
    `;
  }

  if (!block) {
    const res = NextResponse.json({
      group: group ?? null,
      championship,
      block: null,
      players: [],
      games: [],
      isRevealed: false,
      grid: [],
    });
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  }

  const players = group
    ? await sql`
        select p.id, p.name
        from public.players p
        join public.group_members gm on gm.player_id = p.id
        where gm.group_id = ${group.id}
          and p.active = true
        order by p.name asc
      `
    : await sql`
        select id, name
        from public.players
        where active = true
        order by name asc
      `;

  const games = await sql`
    select id, kickoff_at, team1, team2, score1, score2
    from public.games
    where block_id = ${block.id}
    order by kickoff_at asc, team1 asc, team2 asc
  `;

  const [minKickoff] = await sql`
    select min(kickoff_at) as kickoff_min
    from public.games
    where block_id = ${block.id}
  `;

  const kickoffMin: string | null = minKickoff?.kickoff_min ?? null;
  const now = new Date();
  const isRevealed = kickoffMin ? now >= new Date(kickoffMin) : false;

  const picks =
    games.length > 0 && group
      ? await sql`
          select game_id, player_id, encrypted_choice
          from public.picks
          where group_id = ${group.id}
            and game_id = any(${games.map((g: any) => g.id)})
        `
      : [];

  const pickMap = new Map<string, string>();
  for (const p of picks as any[]) {
    pickMap.set(`${p.game_id}|${p.player_id}`, p.encrypted_choice);
  }

  const grid = games.map((g: any) =>
    players.map((pl: any) => {
      const enc = pickMap.get(`${g.id}|${pl.id}`);
      if (!enc) return { status: "MISSING", text: null };

      if (!isRevealed) return { status: "SENT", text: null };

      let choice: Choice;
      try {
        choice = decryptChoice(enc) as Choice;
      } catch {
        return { status: "SENT", text: "ERRO" };
      }

      const text =
        choice === "TEAM1" ? g.team1 : choice === "TEAM2" ? g.team2 : "Empate";

      return { status: "REVEALED", text };
    })
  );

  const res = NextResponse.json({
    group: group ?? null,
    championship,
    block: { id: block.id, round: block.round, kickoffMin },
    players,
    games,
    isRevealed,
    grid,
  });
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
}