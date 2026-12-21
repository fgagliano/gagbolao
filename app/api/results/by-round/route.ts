import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { decryptChoice } from "@/lib/crypto";

type Choice = "TEAM1" | "DRAW" | "TEAM2";
type OneXTwo = "1" | "X" | "2";

function resultFromScore(score1: number, score2: number): Choice {
  if (score1 > score2) return "TEAM1";
  if (score2 > score1) return "TEAM2";
  return "DRAW";
}

function to1X2(c: Choice): OneXTwo {
  if (c === "TEAM1") return "1";
  if (c === "TEAM2") return "2";
  return "X";
}

function pointsForPick(
  real: Choice,
  pick: Choice,
  round: number,
  doubleFrom: number | null
): number {
  let points = 0;

  if (pick === real) {
    points = 3;
  } else if (
    (real === "TEAM1" && pick === "TEAM2") ||
    (real === "TEAM2" && pick === "TEAM1")
  ) {
    points = -1;
  }

  return doubleFrom !== null && round >= doubleFrom ? points * 2 : points;
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const round = Number(url.searchParams.get("round") || "");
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

    if (!group) {
      return NextResponse.json({ error: "grupo não encontrado" }, { status: 404 });
    }

    const [championship] = requestedChampId
      ? await sql`
          select id, name, year, total_rounds, double_points_from
          from public.championships
          where id = ${requestedChampId}
          limit 1
        `
      : await sql`
          select id, name, year, total_rounds, double_points_from
          from public.championships
          order by active desc, year desc, created_at desc
          limit 1
        `;

    if (!championship) {
      return NextResponse.json({ error: "campeonato não encontrado" }, { status: 404 });
    }

    if (!round || round < 1 || round > championship.total_rounds) {
      return NextResponse.json({ error: "round inválido" }, { status: 400 });
    }

    const [block] = await sql`
      select id, round
      from public.blocks
      where championship_id = ${championship.id}
        and round = ${round}
      limit 1
    `;

    if (!block) {
      return NextResponse.json({ error: "rodada não encontrada" }, { status: 404 });
    }

    const doubleFrom = championship.double_points_from
      ? Number(championship.double_points_from)
      : null;

    const players = (await sql`
      select p.id, p.name
      from public.players p
      join public.group_members gm on gm.player_id = p.id
      where gm.group_id = ${group.id}
        and p.active = true
      order by p.name asc
    `) as any[];

    const games = (await sql`
      select id, kickoff_at, team1, team2, score1, score2
      from public.games
      where block_id = ${block.id}
      order by kickoff_at asc, team1 asc, team2 asc
    `) as any[];

    let isRevealed = false;
    if (games.length > 0) {
      const kickoffMinMs = Math.min(...games.map((g) => new Date(g.kickoff_at).getTime()));
      isRevealed = Date.now() >= kickoffMinMs;
    }

    const picksRound = games.length
      ? ((await sql`
          select game_id, player_id, encrypted_choice
          from public.picks
          where group_id = ${group.id}
            and game_id = any(${games.map((g) => g.id)})
        `) as any[])
      : [];

    const pickMap = new Map<string, string>();
    for (const p of picksRound) pickMap.set(`${p.game_id}|${p.player_id}`, p.encrypted_choice);

    const realByGame = new Map<string, Choice | null>();
    const gabaritoByGame = new Map<string, OneXTwo | null>();

    for (const g of games) {
      if (g.score1 === null || g.score2 === null) {
        realByGame.set(g.id, null);
        gabaritoByGame.set(g.id, null);
      } else {
        const real = resultFromScore(Number(g.score1), Number(g.score2));
        realByGame.set(g.id, real);
        gabaritoByGame.set(g.id, to1X2(real));
      }
    }

    const grid = players.map((pl) =>
      games.map((g) => {
        const enc = pickMap.get(`${g.id}|${pl.id}`);
        if (!enc) {
          return { pick: null as OneXTwo | null, points: null as number | null };
        }

        let pickChoice: Choice;
        try {
          pickChoice = decryptChoice(enc) as Choice;
        } catch {
          return { pick: null, points: null };
        }

        const pick1x2 = to1X2(pickChoice);
        const real = realByGame.get(g.id);

        if (!real) {
          return { pick: pick1x2, points: null };
        }

        return { pick: pick1x2, points: pointsForPick(real, pickChoice, round, doubleFrom) };
      })
    );

    const totalsRound = players.map((pl, pi) => {
      const total = grid[pi].reduce((acc, cell) => acc + (cell.points ?? 0), 0);
      return { playerId: pl.id, name: pl.name, totalRound: total };
    });

    const gamesScoredUpToRound = (await sql`
      select g.id, g.score1, g.score2, b.round
      from public.games g
      join public.blocks b on b.id = g.block_id
      where b.championship_id = ${championship.id}
        and b.round <= ${round}
        and g.score1 is not null
        and g.score2 is not null
    `) as any[];

    const realAll = new Map<string, { real: Choice; round: number }>();
    for (const g of gamesScoredUpToRound) {
      realAll.set(g.id, {
        real: resultFromScore(Number(g.score1), Number(g.score2)),
        round: Number(g.round),
      });
    }

    const picksAll = gamesScoredUpToRound.length
      ? ((await sql`
          select game_id, player_id, encrypted_choice
          from public.picks
          where group_id = ${group.id}
            and game_id = any(${gamesScoredUpToRound.map((g) => g.id)})
        `) as any[])
      : [];

    const overall = players.map((pl) => ({ playerId: pl.id, name: pl.name, totalOverall: 0 }));
    const previousOverall = players.map((pl) => ({ playerId: pl.id, name: pl.name, totalPrev: 0 }));

    const overallMap = new Map<string, (typeof overall)[number]>();
    const prevMap = new Map<string, (typeof previousOverall)[number]>();
    for (const t of overall) overallMap.set(t.playerId, t);
    for (const t of previousOverall) prevMap.set(t.playerId, t);

    for (const p of picksAll) {
      const gameInfo = realAll.get(p.game_id);
      if (!gameInfo) continue;

      let pickChoice: Choice;
      try {
        pickChoice = decryptChoice(p.encrypted_choice) as Choice;
      } catch {
        continue;
      }

      const pts = pointsForPick(
        gameInfo.real,
        pickChoice,
        gameInfo.round,
        doubleFrom
      );

      const row = overallMap.get(p.player_id);
      if (row) {
        row.totalOverall += pts;
      }

      if (gameInfo.round < round) {
        const prevRow = prevMap.get(p.player_id);
        if (prevRow) {
          prevRow.totalPrev += pts;
        }
      }
    }

    const totalsRoundSorted = [...totalsRound].sort(
      (a, b) => b.totalRound - a.totalRound || a.name.localeCompare(b.name)
    );

    const overallSorted = [...overall].sort(
      (a, b) => b.totalOverall - a.totalOverall || a.name.localeCompare(b.name)
    );

    const previousOverallSorted = [...previousOverall].sort(
      (a, b) => b.totalPrev - a.totalPrev || a.name.localeCompare(b.name)
    );

    return NextResponse.json({
      group,
      championship,
      round: block.round,
      isRevealed,
      players: players.map((p) => ({ id: p.id, name: p.name })),
      games: games.map((g) => ({
        id: g.id,
        kickoff_at: g.kickoff_at,
        team1: g.team1,
        team2: g.team2,
        score1: g.score1,
        score2: g.score2,
        gabarito: gabaritoByGame.get(g.id) ?? null,
      })),
      grid,
      totalsRound: totalsRoundSorted,
      overall: overallSorted,
      previousOverall: previousOverallSorted,
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "Erro interno", detail: String(e?.message || e) },
      { status: 500 }
    );
  }
}