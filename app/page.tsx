"use client";

import { getTeamBadge } from "@/lib/badges";
import { getChampBadge, getLeagueBanner } from "@/lib/branding";
import { formatChampLabel } from "@/lib/season";
import { useEffect, useMemo, useState } from "react";

type Cell = { status: "MISSING" | "SENT" | "REVEALED"; text: string | null };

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

type ApiResp = {
  group?: Group | null;
  championship?: Championship | null;
  block: { id: string; round: number; kickoffMin: string | null } | null;
  players: { id: string; name: string }[];
  games: {
    id: string;
    kickoff_at: string;
    team1: string;
    team2: string;
    score1: number | null;
    score2: number | null;
  }[];
  isRevealed: boolean;
  grid: Cell[][];
};

const CHAMP_STORAGE_KEY = "gagbolao_selected_champ_id";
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

function Dot({ kind }: { kind: "red" | "green" }) {
  return (
    <span
      className={[
        "inline-block h-4 w-4 rounded-full ring-2 ring-white shadow-sm",
        kind === "green" ? "bg-emerald-500" : "bg-rose-500",
      ].join(" ")}
    />
  );
}

function Badge({ revealed }: { revealed: boolean }) {
  return revealed ? (
    <span className="rounded-full bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-100">
      REVELADO
    </span>
  ) : (
    <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-100">
      ABERTO
    </span>
  );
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

export default function HomePage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [activeChamps, setActiveChamps] = useState<Championship[]>([]);
  const [selectedChampId, setSelectedChampId] = useState<string>("");

  const [data, setData] = useState<ApiResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(champId?: string, groupId?: string) {
    setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams();
      if (champId) params.set("championshipId", champId);
      if (groupId) params.set("groupId", groupId);
      const qs = params.toString() ? `?${params.toString()}` : "";

      const r = await fetch(`/api/block/current${qs}`, { cache: "no-store" });
      const j = (await r.json()) as ApiResp;
      setData(j);

      if (!champId && j.championship?.id) {
        setSelectedChampId(j.championship.id);
        localStorage.setItem(CHAMP_STORAGE_KEY, j.championship.id);
      }
      if (!groupId && j.group?.id) {
        setSelectedGroupId(j.group.id);
        localStorage.setItem(GROUP_STORAGE_KEY, j.group.id);
      }
    } catch {
      setErr("Falha ao carregar /api/block/current");
    } finally {
      setLoading(false);
    }
  }

  async function fetchGroupChamps(groupId: string, preferredChampId?: string) {
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    const rChamps = await fetch(`/api/championships${qs}`, { cache: "no-store" });
    const jChamps = await rChamps.json();
    const all: Championship[] = jChamps?.championships ?? [];
    const actives = all.filter((c) => c.active);
    setActiveChamps(actives);

    const validChamp = preferredChampId
      ? actives.find((c) => c.id === preferredChampId) ?? all.find((c) => c.id === preferredChampId)
      : undefined;
    const nextChampId = validChamp?.id ?? actives[0]?.id ?? all[0]?.id ?? "";

    setSelectedChampId(nextChampId);
    if (nextChampId) {
      localStorage.setItem(CHAMP_STORAGE_KEY, nextChampId);
    } else {
      localStorage.removeItem(CHAMP_STORAGE_KEY);
    }
    return nextChampId;
  }

  useEffect(() => {
    (async () => {
      try {
        const rGroups = await fetch("/api/groups", { cache: "no-store" });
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

        const savedChampId = localStorage.getItem(CHAMP_STORAGE_KEY) || "";
        const firstChampId = await fetchGroupChamps(firstGroupId, savedChampId);

        await load(firstChampId || undefined, firstGroupId || undefined);
      } catch {
        await load();
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedChampId && !selectedGroupId) return;
    const t = setInterval(
      () => load(selectedChampId || undefined, selectedGroupId || undefined),
      30_000
    );
    return () => clearInterval(t);
  }, [selectedChampId, selectedGroupId]);

  const title = useMemo(() => {
    const champLabel = data?.championship
      ? formatChampLabel(data.championship.name, data.championship.year)
      : data?.group?.name || "GagBolão";
    if (!data?.block) return champLabel;
    return `${champLabel} — Rodada ${data.block.round}`;
  }, [data?.championship, data?.block, data?.group?.name]);

  const hasChamp = !!data?.championship;
  const hasBlock = !!data?.block;
  const hasGames = (data?.games?.length || 0) > 0;

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? data?.group ?? null,
    [groups, selectedGroupId, data?.group]
  );
  const leagueBannerSrc = getLeagueBanner(activeGroup?.name, activeGroup?.invite_code);
  const champBadgeSrc = getChampBadge(data?.championship?.name);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <a
        href="#"
        onClick={(e) => {
          e.preventDefault();
          const pass = prompt("");
          if (pass === "10") window.location.href = "/admin/games";
        }}
        className="fixed right-3 top-3 z-50 select-none text-xl opacity-30 hover:opacity-80"
        aria-label="."
        title="."
      >
        🧩
      </a>

      {/* SELETOR DE GRUPO + BANNER DA LIGA */}
      {groups.length > 0 && (
        <div className="mx-auto mb-3 flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Liga:
            </span>
            {groups.map((g) => {
              const isSelected = g.id === selectedGroupId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={async () => {
                    setSelectedGroupId(g.id);
                    localStorage.setItem(GROUP_STORAGE_KEY, g.id);
                    const nextChampId = await fetchGroupChamps(g.id);
                    await load(nextChampId || undefined, g.id);
                  }}
                  className={[
                    "rounded-2xl px-3.5 py-1.5 text-xs font-bold transition shadow-sm ring-1",
                    isSelected
                      ? "bg-emerald-700 text-white ring-emerald-700"
                      : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-100",
                  ].join(" ")}
                >
                  {g.name}
                </button>
              );
            })}
          </div>

          {leagueBannerSrc && (
            <img
              src={leagueBannerSrc}
              alt={activeGroup?.name || "Liga"}
              className="h-12 w-auto self-start object-contain drop-shadow-sm sm:h-14 sm:self-auto"
            />
          )}
        </div>
      )}

      {/* SELETOR DE CAMPEONATOS ATIVOS SIMULTÂNEOS */}
      {activeChamps.length > 1 && (
        <div className="mx-auto mb-4 flex max-w-6xl flex-wrap gap-2">
          {activeChamps.map((c) => {
            const isSelected = c.id === selectedChampId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedChampId(c.id);
                  localStorage.setItem(CHAMP_STORAGE_KEY, c.id);
                  load(c.id, selectedGroupId || undefined);
                }}
                className={[
                  "rounded-2xl px-4 py-2 text-sm font-bold transition shadow-sm ring-1",
                  isSelected
                    ? "bg-slate-900 text-white ring-slate-900"
                    : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {formatChampLabel(c.name, c.year)}
              </button>
            );
          })}
        </div>
      )}

      {/* AÇÕES PRINCIPAIS (TOPO) */}
      <div className="mx-auto mb-4 grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2">
        <a
          href="/palpitar"
          className="group rounded-2xl bg-emerald-600 p-6 text-center shadow-sm ring-1 ring-emerald-600 transition hover:bg-emerald-700"
        >
          <div className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Dê seus Palpites
          </div>
        </a>

        <a
          href="/resultados"
          className="group rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200 transition hover:bg-blue-50 hover:ring-blue-200"
        >
          <div className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl group-hover:text-blue-800">
            Confira o Extrato da Rodada
          </div>
        </a>
      </div>

      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {champBadgeSrc && (
              <img
                src={champBadgeSrc}
                alt={data?.championship?.name || "Campeonato"}
                className="h-14 w-auto shrink-0 object-contain sm:h-16"
              />
            )}
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
              <p className="mt-1 text-sm text-slate-600">
                Antes do kickoff do primeiro jogo, você só vê se o palpite foi enviado (🔴/🟢). No kickoff, revela.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          {loading && <p className="text-sm text-slate-600">Carregando…</p>}
          {err && <p className="text-sm text-rose-600">{err}</p>}

          {!loading && !err && data && (
            <>
              {!hasChamp ? (
                <p className="text-sm text-slate-700">
                  Nenhum campeonato vinculado a este grupo ainda. Use a tela Admin para criar ou vincular um campeonato.
                </p>
              ) : !hasBlock ? (
                <p className="text-sm text-slate-700">
                  Nenhum bloco cadastrado ainda para este campeonato. Use a tela Admin para lançar a rodada e os jogos.
                </p>
              ) : !hasGames ? (
                <p className="text-sm text-slate-700">Bloco existe, mas não há jogos cadastrados nele.</p>
              ) : (
                <>
                  {/* ===== MOBILE: cards ===== */}
                  <div className="space-y-3 sm:hidden">
                    {data.games.map((g, rowIdx) => (
                      <div key={g.id} className="rounded-2xl border border-slate-200 bg-white p-4">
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

                          <Badge revealed={data.isRevealed} />
                        </div>

                        <div className="mt-3 overflow-hidden rounded-xl border border-slate-100">
                          {data.players.map((p, colIdx) => {
                            const cell = data.grid?.[rowIdx]?.[colIdx];
                            const status = cell?.status ?? "MISSING";

                            return (
                              <div
                                key={p.id}
                                className="flex items-center justify-between px-3 py-2 odd:bg-white even:bg-slate-50"
                              >
                                <div className="text-sm font-medium text-slate-800">{p.name}</div>

                                {!data.isRevealed ? (
                                  <div title={status === "SENT" ? "Palpite enviado" : "Sem palpite"}>
                                    {status === "SENT" ? <Dot kind="green" /> : <Dot kind="red" />}
                                  </div>
                                ) : (
                                  <div className="text-sm font-semibold text-slate-900">
                                    {cell?.text ?? "—"}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    <div className="pt-1 text-xs text-slate-500">
                      <span className="font-semibold">Status:</span>{" "}
                      <span className="inline-flex items-center gap-1">
                        <Dot kind="green" /> enviado
                      </span>{" "}
                      <span className="mx-2">•</span>
                      <span className="inline-flex items-center gap-1">
                        <Dot kind="red" /> pendente
                      </span>
                    </div>
                  </div>

                  {/* ===== DESKTOP: tabela ===== */}
                  <div className="hidden sm:block">
                    <div className="-mx-4 sm:mx-0 overflow-x-auto">
                      <table className="min-w-[900px] w-full border-separate border-spacing-0">
                        <thead>
                          <tr>
                            <th className="sticky left-0 z-10 bg-white px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                              Jogo (data/hora)
                            </th>
                            {data.players.map((p) => (
                              <th
                                key={p.id}
                                className="px-3 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200"
                              >
                                {p.name}
                              </th>
                            ))}
                          </tr>
                        </thead>

                        <tbody>
                          {data.games.map((g, rowIdx) => (
                            <tr key={g.id} className={rowIdx % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                              <td className="sticky left-0 z-10 min-w-[240px] bg-white px-3 py-3 text-sm text-slate-900 ring-1 ring-slate-200">
                                <div className="grid grid-cols-[1fr_auto_auto_auto_1fr] items-center gap-1.5 font-semibold">
                                  <span className="truncate text-right">{g.team1}</span>
                                  <TeamBadge team={g.team1} size={18} />
                                  <span className="px-0.5 text-center text-slate-400">x</span>
                                  <TeamBadge team={g.team2} size={18} />
                                  <span className="truncate text-left">{g.team2}</span>
                                </div>
                                <div className="mt-1 text-center text-xs text-slate-500">{fmtKickoff(g.kickoff_at)}</div>
                              </td>

                              {data.players.map((p, colIdx) => {
                                const cell = data.grid?.[rowIdx]?.[colIdx];
                                const status = cell?.status ?? "MISSING";

                                if (!data.isRevealed) {
                                  return (
                                    <td
                                      key={p.id}
                                      className="px-3 py-3 text-center ring-1 ring-slate-200"
                                      title={status === "SENT" ? "Palpite enviado" : "Sem palpite"}
                                    >
                                      {status === "SENT" ? <Dot kind="green" /> : <Dot kind="red" />}
                                    </td>
                                  );
                                }

                                return (
                                  <td
                                    key={p.id}
                                    className="px-3 py-3 text-center text-sm font-medium text-slate-900 ring-1 ring-slate-200"
                                  >
                                    {cell?.text ?? "—"}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-3 text-xs text-slate-500">
                      <span className="font-semibold">Status:</span>{" "}
                      <span className="inline-flex items-center gap-1">
                        <Dot kind="green" /> enviado
                      </span>{" "}
                      <span className="mx-2">•</span>
                      <span className="inline-flex items-center gap-1">
                        <Dot kind="red" /> pendente
                      </span>
                      <span className="mx-2">•</span>
                      <span>revela automaticamente no kickoff do 1º jogo do bloco</span>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}