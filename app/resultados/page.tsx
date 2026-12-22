"use client";

import { getTeamBadge } from "@/lib/badges";
import { getChampBadge, getLeagueBanner } from "@/lib/branding";
import { formatChampLabel } from "@/lib/season";
import { Fragment, useEffect, useMemo, useState } from "react";

type OneXTwo = "1" | "X" | "2";

type Group = {
  id: string;
  name: string;
  invite_code: string;
};

type Championship = {
  id: string;
  name: string;
  year: number;
  active: boolean;
  total_rounds: number;
  games_per_round: number;
};

type Resp = {
  group?: Group;
  championship?: Championship;
  round: number;
  isRevealed: boolean;
  kickoffMin?: string | null;
  players: { id: string; name: string }[];
  games: {
    id: string;
    kickoff_at: string;
    team1: string;
    team2: string;
    score1: number | null;
    score2: number | null;
    gabarito: OneXTwo | null;
  }[];
  grid: { pick: OneXTwo | null; points: number | null }[][];
  totalsRound: { playerId: string; name: string; totalRound: number }[];
  overall: { playerId: string; name: string; totalOverall: number }[];
  previousOverall?: { playerId: string; name: string; totalPrev: number }[];
};

const GROUP_STORAGE_KEY = "gagbolao_selected_group_id";

function fmtKickoff(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function pillPts(pts: number | null) {
  if (pts === null) return "bg-slate-100 text-slate-600 ring-slate-200";
  if (pts > 0) return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  if (pts < 0) return "bg-rose-50 text-rose-700 ring-rose-100";
  return "bg-slate-100 text-slate-700 ring-slate-200";
}

function fmtPts(pts: number | null) {
  if (pts === null) return "—";
  if (pts > 0) return `+${pts}`;
  return String(pts);
}

function pickBadge(pick: OneXTwo | null) {
  if (!pick) return "bg-slate-100 text-slate-600 ring-slate-200";
  if (pick === "1") return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  if (pick === "2") return "bg-blue-50 text-blue-700 ring-blue-100";
  return "bg-amber-50 text-amber-800 ring-amber-100";
}

function TeamBadge({ team, size = 18 }: { team: string; size?: number }) {
  const src = getTeamBadge(team);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={team}
      width={size}
      height={size}
      className="inline-block shrink-0 object-contain"
    />
  );
}

const NEUTRAL_BADGE = "bg-slate-100 text-slate-600 ring-slate-200";

export default function ResultadosPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [championships, setChampionships] = useState<Championship[]>([]);
  const [selectedChampId, setSelectedChampId] = useState<string>("");

  const [round, setRound] = useState(1);
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const currentChamp = useMemo(
    () => championships.find((c) => c.id === selectedChampId) ?? null,
    [championships, selectedChampId]
  );

  const totalRounds = currentChamp?.total_rounds ?? 38;

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? data?.group ?? null,
    [groups, selectedGroupId, data?.group]
  );
  const leagueBannerSrc = getLeagueBanner(activeGroup?.name, activeGroup?.invite_code);
  const champBadgeSrc = getChampBadge(currentChamp?.name);

  async function load(
    rnd: number,
    champId: string = selectedChampId,
    groupId: string = selectedGroupId
  ) {
    if (!champId) {
      setData(null);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams({
        championshipId: champId,
        round: String(rnd),
        ts: String(Date.now()),
      });
      if (groupId) params.set("groupId", groupId);

      const r = await fetch(`/api/results/by-round?${params.toString()}`, {
        cache: "no-store",
      });
      const j = await r.json();
      if (!r.ok) {
        setErr(j?.error || "Erro ao carregar");
        setData(null);
        return;
      }
      setData(j as Resp);
    } catch {
      setErr("Falha de rede");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  async function initForChampionship(
    champ: Championship,
    groupId: string = selectedGroupId
  ) {
    try {
      const r = await fetch(
        `/api/admin/last-round?championshipId=${encodeURIComponent(champ.id)}&ts=${Date.now()}`,
        { cache: "no-store" }
      );
      const j = await r.json();
      const latest = Number(j?.lastRound ?? 1) || 1;
      setRound(latest);
      await load(latest, champ.id, groupId);
    } catch {
      setRound(1);
      await load(1, champ.id, groupId);
    }
  }

  async function fetchGroupChampionships(groupId: string) {
    const params = new URLSearchParams({ ts: String(Date.now()) });
    if (groupId) params.set("groupId", groupId);

    const rChamps = await fetch(`/api/championships?${params.toString()}`, {
      cache: "no-store",
    });
    const jChamps = await rChamps.json();
    const list: Championship[] = jChamps?.championships ?? [];
    setChampionships(list);
    return list;
  }

  useEffect(() => {
    (async () => {
      try {
        const rGroups = await fetch(`/api/groups?ts=${Date.now()}`, { cache: "no-store" });
        const jGroups = await rGroups.json();
        const groupList: Group[] = jGroups?.groups ?? [];
        setGroups(groupList);

        const savedGroupId = localStorage.getItem(GROUP_STORAGE_KEY) || "";
        const validGroup = groupList.find((g) => g.id === savedGroupId);
        const firstGroupId = validGroup?.id ?? groupList[0]?.id ?? "";
        if (firstGroupId) {
          setSelectedGroupId(firstGroupId);
          localStorage.setItem(GROUP_STORAGE_KEY, firstGroupId);
        }

        const list = await fetchGroupChampionships(firstGroupId);
        const target = list.find((c) => c.active) ?? list[0] ?? null;
        if (target) {
          setSelectedChampId(target.id);
          await initForChampionship(target, firstGroupId);
        } else {
          setSelectedChampId("");
          setData(null);
        }
      } catch {
        setErr("Erro ao carregar campeonatos.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const overallMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of data?.overall || []) m.set(o.playerId, o.totalOverall);
    return m;
  }, [data]);

  const standingsRows = useMemo(() => {
    if (!data) return [];

    const roundMap = new Map<string, number>();
    for (const r of data.totalsRound || []) roundMap.set(r.playerId, r.totalRound);

    const prevPtsMap = new Map<string, number>();
    const prevRankMap = new Map<string, number>();
    const prevList = data.previousOverall || [];

    prevList.forEach((p, idx) => {
      prevPtsMap.set(p.playerId, p.totalPrev);
      const prevPos =
        idx > 0 && prevList[idx - 1].totalPrev === p.totalPrev
          ? prevRankMap.get(prevList[idx - 1].playerId)!
          : idx + 1;
      prevRankMap.set(p.playerId, prevPos);
    });

    const currList = data.overall || [];
    const currPositions: number[] = [];

    return currList.map((curr, idx) => {
      const currentPos =
        idx > 0 && currList[idx - 1].totalOverall === curr.totalOverall
          ? currPositions[idx - 1]
          : idx + 1;
      currPositions.push(currentPos);

      const prevPos =
        data.round > 1 ? (prevRankMap.get(curr.playerId) ?? currentPos) : currentPos;
      const delta = prevPos - currentPos;
      const prevPts = data.round > 1 ? (prevPtsMap.get(curr.playerId) ?? 0) : 0;
      const roundPts = roundMap.get(curr.playerId) ?? 0;

      return {
        playerId: curr.playerId,
        name: curr.name,
        pos: currentPos,
        delta,
        prevPts,
        roundPts,
        totalPts: curr.totalOverall,
      };
    });
  }, [data]);

  async function copyWhatsAppSummary() {
    if (!data) return;
    const champTitle = data.championship
      ? formatChampLabel(data.championship.name, data.championship.year)
      : "GagBolão";
    const groupLabel = data.group?.name ? ` (${data.group.name})` : "";

    const lines: string[] = [];
    lines.push(`⚽ *${champTitle}${groupLabel} — Rodada ${data.round}*`);
    lines.push("");

    (data.games || []).forEach((g, gi) => {
      const placar =
        g.score1 !== null && g.score2 !== null ? `${g.score1}x${g.score2}` : "—";
      const gab = g.gabarito ? ` [${g.gabarito}]` : "";
      lines.push(`*${gi + 1}. ${g.team1} ${placar} ${g.team2}*${gab}`);

      const perPlayer = (data.players || []).map((pl, pi) => {
        const cell = data.grid?.[pi]?.[gi];
        const pickStr = cell?.pick ?? "—";
        const ptsStr =
          cell?.points === null || cell?.points === undefined
            ? "—"
            : cell.points > 0
              ? `+${cell.points}`
              : String(cell.points);
        return `${pl.name}: ${pickStr} (${ptsStr})`;
      });

      lines.push(perPlayer.join(" | "));
      lines.push("");
    });

    lines.push(`📊 *Classificação (Ant. | Rod. | Acum.)*`);

    for (const r of standingsRows) {
      const arrow =
        data.round === 1 || r.delta === 0
          ? "➖"
          : r.delta > 0
            ? `🔼+${r.delta}`
            : `🔽${r.delta}`;
      const rodFmt = r.roundPts > 0 ? `+${r.roundPts}` : String(r.roundPts);
      lines.push(
        `*${r.pos}º* ${arrow} *${r.name}*: ${r.prevPts} | ${rodFmt} | *${r.totalPts} pts*`
      );
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      alert("Não foi possível copiar automaticamente.");
    }
  }

  const revealed = !!data?.isRevealed;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Resultados</h1>
            <p className="mt-1 text-sm text-slate-600">
              Gabarito + palpites + pontos por jogo.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            {leagueBannerSrc && (
              <img
                src={leagueBannerSrc}
                alt={activeGroup?.name || "Liga"}
                className="h-11 w-auto object-contain drop-shadow-sm sm:h-12"
              />
            )}

            <button
              type="button"
              onClick={() => (window.location.href = "/")}
              className="rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
            >
              Home
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center min-w-0">
              {champBadgeSrc && (
                <img
                  src={champBadgeSrc}
                  alt={currentChamp?.name || "Campeonato"}
                  className="h-12 w-auto shrink-0 self-start object-contain sm:self-auto"
                />
              )}

              {/* SELETOR DE GRUPO */}
              {groups.length > 0 && (
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 min-w-0">
                  <div className="text-sm font-semibold text-slate-800 shrink-0">Liga</div>
                  <select
                    value={selectedGroupId}
                    onChange={async (e) => {
                      const gid = e.target.value;
                      setSelectedGroupId(gid);
                      localStorage.setItem(GROUP_STORAGE_KEY, gid);
                      setErr(null);

                      const list = await fetchGroupChampionships(gid);
                      const target = list.find((c) => c.active) ?? list[0] ?? null;
                      if (target) {
                        setSelectedChampId(target.id);
                        await initForChampionship(target, gid);
                      } else {
                        setSelectedChampId("");
                        setData(null);
                      }
                    }}
                    className="w-full min-w-0 max-w-full truncate rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* SELETOR DE CAMPEONATO */}
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 min-w-0">
                <div className="text-sm font-semibold text-slate-800 shrink-0">Campeonato</div>
                <select
                  value={selectedChampId}
                  onChange={async (e) => {
                    const id = e.target.value;
                    setSelectedChampId(id);
                    const found = championships.find((c) => c.id === id);
                    if (found) await initForChampionship(found, selectedGroupId);
                  }}
                  className="w-full min-w-0 max-w-full truncate rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {championships.length === 0 ? (
                    <option value="">Nenhum campeonato vinculado</option>
                  ) : (
                    championships.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatChampLabel(c.name, c.year)} {c.active ? "" : "• Encerrado"}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* SELETOR DE RODADA */}
              {championships.length > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-sm font-semibold text-slate-800 shrink-0">Rodada</div>
                  <select
                    value={round}
                    onChange={(e) => {
                      const rnd = Number(e.target.value);
                      setRound(rnd);
                      load(rnd, selectedChampId, selectedGroupId);
                    }}
                    className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {Array.from({ length: totalRounds }).map((_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Rodada {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="text-xs text-slate-500">
              {loading
                ? "Carregando..."
                : data
                  ? `Rodada carregada: ${data.round} • ${revealed ? "revelada" : "ainda bloqueada"}`
                  : "—"}
            </div>
          </div>

          {championships.length === 0 && !loading && (
            <div className="mt-3 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
              Nenhum campeonato vinculado a esta Liga ainda.
            </div>
          )}

          {!revealed && data && (
            <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-100">
              Palpites desta rodada ainda estão <b>bloqueados</b> (só revelam no kickoff do 1º jogo da rodada).
            </div>
          )}

          {err && (
            <div className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-100">
              {err}
            </div>
          )}
        </div>

        {data && (
          <>
            {/* RESUMO DE JOGOS + GABARITO */}
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Jogos da rodada</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                  gabarito: 1 / X / 2
                </span>
              </div>

              <div className="mt-3 divide-y divide-slate-200">
                {(data?.games || []).map((g) => {
                  const hasScore = g.score1 !== null && g.score2 !== null;
                  return (
                    <div key={g.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                            <span>{g.team1}</span>
                            <TeamBadge team={g.team1} size={18} />
                            <span className="text-slate-400">x</span>
                            <TeamBadge team={g.team2} size={18} />
                            <span>{g.team2}</span>
                          </div>
                          <div className="mt-1 text-xs text-slate-500">{fmtKickoff(g.kickoff_at)}</div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="rounded-xl bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">
                            {hasScore ? `${g.score1} x ${g.score2}` : "—"}
                          </span>
                          <span
                            className={[
                              "rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
                              g.gabarito
                                ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
                                : "bg-slate-100 text-slate-600 ring-slate-200",
                            ].join(" ")}
                          >
                            {g.gabarito ?? "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* TABELA "EXCEL" (DESKTOP) */}
            <div className="mt-4 hidden overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 sm:block">
              <div className="overflow-x-auto">
                <table className="min-w-[980px] w-full border-separate border-spacing-0">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                        Jogador
                      </th>

                      {(data?.games || []).map((g, idx) => (
                        <th
                          key={g.id}
                          className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200"
                        >
                          <div className="text-slate-800 font-semibold normal-case">
                            {idx + 1}. {g.team1} x {g.team2}
                          </div>
                          <div className="mt-1 text-[11px] font-medium text-slate-500">
                            {fmtKickoff(g.kickoff_at)}
                          </div>
                        </th>
                      ))}

                      <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                        Total
                        <br />
                        Rodada
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                        Acum.
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    <tr className="bg-amber-50">
                      <td className="sticky left-0 z-10 bg-amber-50 px-4 py-3 text-sm font-extrabold text-slate-900 ring-1 ring-slate-200">
                        GABARITO
                      </td>

                      {(data?.games || []).map((g) => (
                        <td key={g.id} className="px-4 py-3 ring-1 ring-slate-200">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-slate-900">{g.gabarito ?? "—"}</span>
                            <span className="text-xs font-semibold text-slate-600">
                              {g.score1 !== null && g.score2 !== null ? `${g.score1}x${g.score2}` : ""}
                            </span>
                          </div>
                        </td>
                      ))}

                      <td className="px-4 py-3 text-center ring-1 ring-slate-200 text-sm font-semibold text-slate-700">
                        —
                      </td>
                      <td className="px-4 py-3 text-center ring-1 ring-slate-200 text-sm font-semibold text-slate-700">
                        —
                      </td>
                    </tr>

                    {(data?.players || []).map((pl, pi) => {
                      const rowPick = data?.grid?.[pi] || [];
                      const totalRoundCalc = rowPick.reduce((acc, c) => acc + (c.points ?? 0), 0) ?? 0;
                      const totalRoundShown: number | null = revealed ? totalRoundCalc : null;
                      const acum = overallMap.get(pl.id) ?? 0;

                      return (
                        <Fragment key={pl.id}>
                          <tr className="bg-white">
                            <td className="sticky left-0 z-10 bg-white px-4 py-3 ring-1 ring-slate-200">
                              <div className="text-sm font-bold text-slate-900">{pl.name}</div>
                              <div className="text-xs font-semibold text-slate-500">Palpite</div>
                            </td>

                            {(data?.games || []).map((g, gi) => {
                              const cell = rowPick[gi] || { pick: null, points: null };
                              return (
                                <td key={g.id} className="px-4 py-3 ring-1 ring-slate-200">
                                  <span
                                    className={[
                                      "inline-flex items-center justify-center rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                      revealed ? pickBadge(cell.pick) : NEUTRAL_BADGE,
                                    ].join(" ")}
                                  >
                                    {revealed ? (cell.pick ?? "—") : "—"}
                                  </span>
                                </td>
                              );
                            })}

                            <td className="px-4 py-3 text-center ring-1 ring-slate-200">
                              <span
                                className={[
                                  "rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                  revealed ? pillPts(totalRoundShown) : NEUTRAL_BADGE,
                                ].join(" ")}
                              >
                                {revealed ? fmtPts(totalRoundShown) : "—"}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-center ring-1 ring-slate-200">
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                                {acum}
                              </span>
                            </td>
                          </tr>

                          <tr className="bg-slate-50">
                            <td className="sticky left-0 z-10 bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                              <div className="text-xs font-semibold text-slate-500">Pontos</div>
                            </td>

                            {(data?.games || []).map((g, gi) => {
                              const cell = rowPick[gi] || { pick: null, points: null };
                              return (
                                <td key={g.id} className="px-4 py-3 ring-1 ring-slate-200">
                                  <span
                                    className={[
                                      "inline-flex items-center justify-center rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                      revealed ? pillPts(cell.points) : NEUTRAL_BADGE,
                                    ].join(" ")}
                                  >
                                    {revealed ? fmtPts(cell.points) : "—"}
                                  </span>
                                </td>
                              );
                            })}

                            <td className="px-4 py-3 text-center ring-1 ring-slate-200">
                              <span
                                className={[
                                  "rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                  revealed ? pillPts(totalRoundShown) : NEUTRAL_BADGE,
                                ].join(" ")}
                              >
                                {revealed ? fmtPts(totalRoundShown) : "—"}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-center ring-1 ring-slate-200 text-sm font-semibold text-slate-700">
                              —
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* MOBILE: cards por jogador */}
            <div className="mt-4 space-y-3 sm:hidden">
              {(data?.players || []).map((pl, pi) => {
                const row = data?.grid?.[pi] || [];
                const totalRoundCalc = row.reduce((acc, c) => acc + (c.points ?? 0), 0);
                const totalRoundShown: number | null = revealed ? totalRoundCalc : null;
                const acum = overallMap.get(pl.id) ?? 0;

                return (
                  <div key={pl.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-base font-bold text-slate-900">{pl.name}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          Total rodada:{" "}
                          <span
                            className={[
                              "rounded-full px-2 py-0.5 text-xs font-bold ring-1",
                              revealed ? pillPts(totalRoundShown) : NEUTRAL_BADGE,
                            ].join(" ")}
                          >
                            {revealed ? fmtPts(totalRoundShown) : "—"}
                          </span>{" "}
                          — Acum.:{" "}
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                            {acum}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2">
                      {(data?.games || []).map((g, gi) => {
                        const cell = row[gi] || { pick: null, points: null };
                        return (
                          <div key={g.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                            <div className="text-xs font-semibold text-slate-700">
                              {gi + 1}. {g.team1} x {g.team2}
                              <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                                Gab: {g.gabarito ?? "—"} •{" "}
                                {g.score1 !== null && g.score2 !== null ? `${g.score1}x${g.score2}` : "sem placar"}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span
                                className={[
                                  "rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                  revealed ? pickBadge(cell.pick) : NEUTRAL_BADGE,
                                ].join(" ")}
                              >
                                {revealed ? (cell.pick ?? "—") : "—"}
                              </span>

                              <span
                                className={[
                                  "rounded-full px-2.5 py-1 text-xs font-bold ring-1",
                                  revealed ? pillPts(cell.points) : NEUTRAL_BADGE,
                                ].join(" ")}
                              >
                                {revealed ? fmtPts(cell.points) : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* CLASSIFICAÇÃO UNIFICADA */}
            {revealed && (
              <div className="mt-6 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        Classificação & Evolução
                      </h2>
                      {data.group && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                          {data.group.name}
                        </span>
                      )}
                      {data.championship && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                          {formatChampLabel(data.championship.name, data.championship.year)}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Posição atual, saldo até a rodada anterior, pontos na rodada {data.round} e acumulado.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={copyWhatsAppSummary}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
                  >
                    {copied ? "✅ Copiado!" : "Copiar p/ WhatsApp"}
                  </button>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                        <th className="rounded-tl-xl px-3 py-2.5 text-left ring-1 ring-slate-200">
                          Pos.
                        </th>
                        <th className="px-3 py-2.5 text-left ring-1 ring-slate-200">
                          Jogador
                        </th>
                        <th className="px-3 py-2.5 text-center ring-1 ring-slate-200">
                          Ant.
                        </th>
                        <th className="px-3 py-2.5 text-center ring-1 ring-slate-200">
                          Rod. {data.round}
                        </th>
                        <th className="rounded-tr-xl px-3 py-2.5 text-center ring-1 ring-slate-200">
                          Acum.
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {standingsRows.map((r, idx) => (
                        <tr
                          key={r.playerId}
                          className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/60"}
                        >
                          <td className="px-3 py-2.5 font-extrabold text-slate-800 ring-1 ring-slate-200 whitespace-nowrap">
                            <span>{r.pos}º</span>
                            {data.round > 1 && r.delta !== 0 && (
                              <span
                                className={[
                                  "ml-1.5 text-[11px] font-bold",
                                  r.delta > 0 ? "text-emerald-600" : "text-rose-600",
                                ].join(" ")}
                              >
                                {r.delta > 0 ? `▲${r.delta}` : `▼${Math.abs(r.delta)}`}
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-2.5 font-bold text-slate-900 ring-1 ring-slate-200">
                            {r.name}
                          </td>

                          <td className="px-3 py-2.5 text-center font-semibold text-slate-600 ring-1 ring-slate-200">
                            {r.prevPts}
                          </td>

                          <td className="px-3 py-2.5 text-center ring-1 ring-slate-200">
                            <span
                              className={[
                                "rounded-full px-2.5 py-0.5 text-xs font-bold ring-1",
                                pillPts(r.roundPts),
                              ].join(" ")}
                            >
                              {fmtPts(r.roundPts)}
                            </span>
                          </td>

                          <td className="px-3 py-2.5 text-center ring-1 ring-slate-200">
                            <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-extrabold text-white">
                              {r.totalPts}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}