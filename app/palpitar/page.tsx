"use client";

import { getTeamBadge, getTeamShortName } from "@/lib/badges";
import { getChampBadge, getLeagueBanner } from "@/lib/branding";
import { formatChampLabel } from "@/lib/season";
import { useEffect, useState } from "react";

type Choice = "TEAM1" | "DRAW" | "TEAM2";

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
};

type ApiResp = {
  group?: Group | null;
  championship?: Championship | null;
  block: { id: string; round: number; kickoffMin: string | null } | null;
  players: { id: string; name: string }[];
  games: { id: string; kickoff_at: string; team1: string; team2: string }[];
  isRevealed: boolean;
  grid: any[][];
};

type MeResp = { ok: boolean; player?: { id: string; name: string } };

const CHAMP_STORAGE_KEY = "gagbolao_selected_champ_id";
const GROUP_STORAGE_KEY = "gagbolao_selected_group_id";

function fmt(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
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

function TeamBadge({ team, size = 20 }: { team: string; size?: number }) {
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

export default function PalpitarPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [inviteCode, setInviteCode] = useState<string>("");
  const [busyJoin, setBusyJoin] = useState(false);

  const [activeChamps, setActiveChamps] = useState<Championship[]>([]);
  const [selectedChampId, setSelectedChampId] = useState<string>("");

  const [data, setData] = useState<ApiResp | null>(null);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [saved, setSaved] = useState<Record<string, Choice>>({});

  const [msg, setMsg] = useState<string | null>(null);
  const [msgKind, setMsgKind] = useState<"ok" | "err" | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const activeGroup = groups.find((g) => g.id === selectedGroupId) ?? data?.group ?? null;
  const leagueBannerSrc = getLeagueBanner(activeGroup?.name, activeGroup?.invite_code);
  const champBadgeSrc = getChampBadge(data?.championship?.name);

  async function load(champId?: string, groupId?: string) {
    const params = new URLSearchParams();
    if (champId) params.set("championshipId", champId);
    if (groupId) params.set("groupId", groupId);
    const qs = params.toString() ? `?${params.toString()}` : "";

    const r = await fetch(`/api/block/current${qs}`, { cache: "no-store" });
    const j = await r.json();
    setData(j);
    if (!champId && j?.championship?.id) {
      setSelectedChampId(j.championship.id);
      localStorage.setItem(CHAMP_STORAGE_KEY, j.championship.id);
    }
    if (!groupId && j?.group?.id) {
      setSelectedGroupId(j.group.id);
      localStorage.setItem(GROUP_STORAGE_KEY, j.group.id);
    }
  }

  async function loadMe() {
    const r = await fetch("/api/auth/me", { cache: "no-store" });
    const j = (await r.json()) as MeResp;
    if (!r.ok || !j?.ok || !j.player) {
      setMe(null);
      return;
    }
    setMe(j.player);
  }

  async function loadSaved(groupId?: string) {
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    const r = await fetch(`/api/pick/get${qs}`, { cache: "no-store" });
    const j = await r.json();
    setSaved(j?.picks || {});
  }

  async function refreshGroups(preferredId?: string) {
    const r = await fetch("/api/groups", { cache: "no-store" });
    const j = await r.json();
    const list: Group[] = j?.groups ?? [];
    setGroups(list);

    const savedId = preferredId || localStorage.getItem(GROUP_STORAGE_KEY) || "";
    const valid = list.find((g) => g.id === savedId);
    const targetId = valid?.id ?? list[0]?.id ?? "";
    if (targetId) {
      setSelectedGroupId(targetId);
      localStorage.setItem(GROUP_STORAGE_KEY, targetId);
    }
    return targetId;
  }

  async function fetchGroupChamps(groupId: string, preferredChampId?: string) {
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    const r = await fetch(`/api/championships${qs}`, { cache: "no-store" });
    const j = await r.json();
    const all: Championship[] = j?.championships ?? [];
    const actives = all.filter((c) => c.active);
    setActiveChamps(actives);

    const validSaved = preferredChampId
      ? actives.find((c) => c.id === preferredChampId) ?? all.find((c) => c.id === preferredChampId)
      : undefined;
    const nextChampId = validSaved?.id ?? actives[0]?.id ?? all[0]?.id ?? "";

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
      await loadMe();
      const firstGroupId = await refreshGroups();

      try {
        const savedId = localStorage.getItem(CHAMP_STORAGE_KEY) || "";
        const firstChampId = await fetchGroupChamps(firstGroupId, savedId);
        await load(firstChampId || undefined, firstGroupId || undefined);
      } catch {
        await load(undefined, firstGroupId || undefined);
      }
      await loadSaved(firstGroupId || undefined);
    })();
  }, []);

  async function joinGroup() {
    if (!inviteCode.trim()) return;
    setBusyJoin(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Código inválido.");
        setMsgKind("err");
        return;
      }

      setInviteCode("");
      const newGroupId = await refreshGroups(j.group?.id);
      const nextChampId = await fetchGroupChamps(newGroupId);
      await load(nextChampId || undefined, newGroupId || undefined);
      await loadSaved(newGroupId || undefined);
      setMsg(`✅ Você entrou no grupo "${j.group?.name}"!`);
      setMsgKind("ok");
    } finally {
      setBusyJoin(false);
    }
  }

  async function sendPick(gameId: string, choice: Choice) {
    if (!me?.id) {
      setMsg("Você não está logado.");
      setMsgKind("err");
      return;
    }

    if (data?.isRevealed) {
      setMsg("Palpites travados (kickoff do bloco já iniciou).");
      setMsgKind("err");
      return;
    }

    setMsg(null);
    setMsgKind(null);

    const key = `${gameId}:${choice}`;
    setBusyKey(key);

    try {
      const r = await fetch("/api/pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, choice, groupId: selectedGroupId }),
      });

      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Erro ao enviar palpite");
        setMsgKind("err");
        return;
      }

      setSaved((prev) => ({ ...prev, [gameId]: choice }));
      setMsg("✅ Palpite salvo.");
      setMsgKind("ok");

      await load(selectedChampId || undefined, selectedGroupId || undefined);
    } finally {
      setBusyKey(null);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Palpitar
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Envie seus palpites do bloco atual na Liga selecionada.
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

            <div className="flex items-center gap-2">
              <a
                href="/"
                className="rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
              >
                Home
              </a>

              {me && (
                <button
                  onClick={logout}
                  className="rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
                >
                  Sair
                </button>
              )}
            </div>
          </div>
        </div>

        {/* SELETOR DE GRUPO + ENTRAR POR CÓDIGO */}
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
                Liga ativa
              </label>
              <select
                value={selectedGroupId}
                onChange={async (e) => {
                  const gid = e.target.value;
                  setSelectedGroupId(gid);
                  localStorage.setItem(GROUP_STORAGE_KEY, gid);
                  setMsg(null);
                  const nextChampId = await fetchGroupChamps(gid);
                  await load(nextChampId || undefined, gid);
                  await loadSaved(gid);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {me && (
              <div className="flex items-center gap-2">
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Código de convite"
                  className="w-40 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="button"
                  disabled={busyJoin || !inviteCode.trim()}
                  onClick={joinGroup}
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {busyJoin ? "Entrando…" : "Entrar"}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* SELETOR DE CAMPEONATOS ATIVOS SIMULTÂNEOS */}
        {activeChamps.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {activeChamps.map((c) => {
              const isSelected = c.id === selectedChampId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedChampId(c.id);
                    localStorage.setItem(CHAMP_STORAGE_KEY, c.id);
                    setMsg(null);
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

        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {champBadgeSrc && (
                <img
                  src={champBadgeSrc}
                  alt={data?.championship?.name || "Campeonato"}
                  className="h-12 w-auto shrink-0 object-contain"
                />
              )}
              <div>
                <div className="text-sm font-semibold text-slate-700">Jogador</div>
                <div className="mt-0.5 text-base font-extrabold text-slate-900">
                  {me ? me.name : "—"}
                </div>
              </div>
            </div>

            {data?.block && <Badge revealed={!!data.isRevealed} />}
          </div>

          {data?.championship ? (
            <div className="mt-3 text-xs text-slate-500">
              Campeonato:{" "}
              <span className="font-semibold text-slate-700">
                {formatChampLabel(data.championship.name, data.championship.year)}
              </span>
              {data?.block && (
                <>
                  {" "}• Rodada{" "}
                  <span className="font-semibold text-slate-700">
                    {data.block.round}
                  </span>{" "}
                  — {data.isRevealed ? "Revelado" : "Aberto para palpites"}
                </>
              )}
            </div>
          ) : (
            <div className="mt-3 text-xs text-amber-700">
              Nenhum campeonato vinculado a esta Liga ainda.
            </div>
          )}

          {msg && (
            <div
              className={[
                "mt-3 rounded-xl px-3 py-2 text-sm ring-1",
                msgKind === "ok"
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-100"
                  : "bg-rose-50 text-rose-700 ring-rose-100",
              ].join(" ")}
            >
              {msg}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3">
          {data?.games?.map((g) => {
            const current = saved[g.id];

            return (
              <div
                key={g.id}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <span>{g.team1}</span>
                      <TeamBadge team={g.team1} size={20} />
                      <span className="text-slate-400">x</span>
                      <TeamBadge team={g.team2} size={20} />
                      <span>{g.team2}</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {fmt(g.kickoff_at)}
                    </div>

                    {current ? (
                      <div className="mt-1 text-xs font-semibold text-emerald-700">
                        ✅ Salvo
                      </div>
                    ) : (
                      <div className="mt-1 text-xs text-slate-400">Pendente</div>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button
                    onClick={() => sendPick(g.id, "TEAM1")}
                    disabled={busyKey !== null || !!data?.isRevealed}
                    className={[
                      "flex items-center justify-center gap-1.5 rounded-xl px-2 sm:px-3 py-2 text-sm font-semibold border transition active:scale-[0.99]",
                      current === "TEAM1"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white text-slate-900 border-slate-300 hover:bg-slate-50",
                      busyKey !== null || !!data?.isRevealed
                        ? "opacity-70 cursor-not-allowed"
                        : "",
                    ].join(" ")}
                  >
                    {busyKey === `${g.id}:TEAM1` ? (
                      "Salvando…"
                    ) : (
                      <>
                        <TeamBadge team={g.team1} size={18} />
                        <span className="sm:hidden">
                          {getTeamShortName(g.team1)}
                        </span>
                        <span className="hidden sm:inline truncate">
                          {g.team1}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => sendPick(g.id, "DRAW")}
                    disabled={busyKey !== null || !!data?.isRevealed}
                    className={[
                      "rounded-xl px-2 sm:px-3 py-2 text-sm font-semibold border transition active:scale-[0.99]",
                      current === "DRAW"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white text-slate-900 border-slate-300 hover:bg-slate-50",
                      busyKey !== null || !!data?.isRevealed
                        ? "opacity-70 cursor-not-allowed"
                        : "",
                    ].join(" ")}
                  >
                    {busyKey === `${g.id}:DRAW` ? "Salvando…" : "Empate"}
                  </button>

                  <button
                    onClick={() => sendPick(g.id, "TEAM2")}
                    disabled={busyKey !== null || !!data?.isRevealed}
                    className={[
                      "flex items-center justify-center gap-1.5 rounded-xl px-2 sm:px-3 py-2 text-sm font-semibold border transition active:scale-[0.99]",
                      current === "TEAM2"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white text-slate-900 border-slate-300 hover:bg-slate-50",
                      busyKey !== null || !!data?.isRevealed
                        ? "opacity-70 cursor-not-allowed"
                        : "",
                    ].join(" ")}
                  >
                    {busyKey === `${g.id}:TEAM2` ? (
                      "Salvando…"
                    ) : (
                      <>
                        <TeamBadge team={g.team2} size={18} />
                        <span className="sm:hidden">
                          {getTeamShortName(g.team2)}
                        </span>
                        <span className="hidden sm:inline truncate">
                          {g.team2}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                {data?.isRevealed && (
                  <div className="mt-3 text-xs text-amber-700">
                    Palpites travados (kickoff do bloco já iniciou).
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 text-xs text-slate-500">
          Dica: abra a Home para ver as bolinhas mudando para 🟢 conforme envia.
        </div>
      </div>
    </main>
  );
}