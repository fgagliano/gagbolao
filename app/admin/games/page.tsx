"use client";

import { formatChampLabel } from "@/lib/season";
import { useEffect, useMemo, useState, type ReactNode } from "react";

type Championship = {
  id: string;
  name: string;
  year: number;
  active: boolean;
  total_rounds: number;
  games_per_round: number;
  double_points_from: number | null;
};

type AdminGroup = {
  id: string;
  name: string;
  invite_code: string;
  active: boolean;
  members: { id: string; name: string; role: string }[];
};

type ApiByRoundResp = {
  championship?: Championship;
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
  grid: any[][];
};

type GameForm = {
  id?: string;
  kickoff_at: string;
  team1: string;
  team2: string;
  score1: string;
  score2: string;
};

function emptyGames(count: number): GameForm[] {
  return Array.from({ length: Math.max(1, count) }).map(() => ({
    kickoff_at: "",
    team1: "",
    team2: "",
    score1: "",
    score2: "",
  }));
}

function isoToDatetimeLocal(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoWithLocalTz(datetimeLocal: string) {
  const d = new Date(datetimeLocal);
  const pad = (n: number) => String(n).padStart(2, "0");
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function Pill({ kind, children }: { kind: "ok" | "warn" | "info"; children: ReactNode }) {
  const cls =
    kind === "ok"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
      : kind === "warn"
        ? "bg-amber-50 text-amber-800 ring-amber-100"
        : "bg-blue-50 text-blue-700 ring-blue-100";

  return (
    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${cls}`}>
      {children}
    </span>
  );
}

function Notice({ kind, text }: { kind: "ok" | "err"; text: string }) {
  const cls =
    kind === "ok"
      ? "bg-emerald-50 text-emerald-800 ring-emerald-100"
      : "bg-rose-50 text-rose-700 ring-rose-100";
  return <div className={`mt-3 rounded-2xl px-4 py-3 text-sm ring-1 ${cls}`}>{text}</div>;
}

export default function AdminGamesPage() {
  const [championships, setChampionships] = useState<Championship[]>([]);
  const [selectedChampId, setSelectedChampId] = useState<string>("");

  const [showChampForm, setShowChampForm] = useState(false);
  const [editingChampId, setEditingChampId] = useState<string | null>(null);
  const [champName, setChampName] = useState("");
  const [champYear, setChampYear] = useState(String(new Date().getFullYear() + 1));
  const [champTotalRounds, setChampTotalRounds] = useState("38");
  const [champGamesPerRound, setChampGamesPerRound] = useState("5");
  const [champDoubleFrom, setChampDoubleFrom] = useState("");
  const [champActive, setChampActive] = useState(true);
  const [busyChamp, setBusyChamp] = useState(false);

  const [round, setRound] = useState<number>(1);
  const [games, setGames] = useState<GameForm[]>(() => emptyGames(5));

  const [loadingRound, setLoadingRound] = useState(false);
  const [busySaveGames, setBusySaveGames] = useState(false);
  const [busySaveScores, setBusySaveScores] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [msgKind, setMsgKind] = useState<"ok" | "err" | null>(null);

  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  const [resetPlayerId, setResetPlayerId] = useState<string>("");
  const [busyResetPass, setBusyResetPass] = useState(false);

  // Gerenciamento de Grupos e Participantes
  const [adminGroups, setAdminGroups] = useState<AdminGroup[]>([]);
  const [selectedAdminGroupId, setSelectedAdminGroupId] = useState<string>("");
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupCode, setGroupCode] = useState("");
  const [groupActive, setGroupActive] = useState(true);
  const [busyGroup, setBusyGroup] = useState(false);
  const [addMemberPlayerId, setAddMemberPlayerId] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");
  const [busyNewPlayer, setBusyNewPlayer] = useState(false);

  async function fetchAdminGroups(preferredId?: string) {
    const r = await fetch(`/api/groups?all=1&ts=${Date.now()}`, { cache: "no-store" });
    const j = await r.json();
    const list: AdminGroup[] = j?.groups ?? [];
    setAdminGroups(list);

    const target =
      list.find((g) => g.id === (preferredId || selectedAdminGroupId)) ??
      list[0] ??
      null;
    if (target) setSelectedAdminGroupId(target.id);
  }

  function openNewGroupForm() {
    setEditingGroupId(null);
    setGroupName("");
    setGroupCode("");
    setGroupActive(true);
    setShowGroupForm(true);
  }

  function openEditGroupForm() {
    const g = adminGroups.find((x) => x.id === selectedAdminGroupId);
    if (!g) return;
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupCode(g.invite_code);
    setGroupActive(g.active);
    setShowGroupForm(true);
  }

  async function saveGroup() {
    setBusyGroup(true);
    setMsg(null);
    setMsgKind(null);
    try {
      const r = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingGroupId,
          name: groupName,
          invite_code: groupCode,
          active: groupActive,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Erro ao salvar grupo.");
        setMsgKind("err");
        return;
      }
      setShowGroupForm(false);
      await fetchAdminGroups(j.group?.id);
      setMsg(`✅ Grupo "${j.group?.name}" (${j.group?.invite_code}) salvo.`);
      setMsgKind("ok");
    } finally {
      setBusyGroup(false);
    }
  }

  async function handleMember(
    action: "add_member" | "remove_member",
    playerId: string,
    playerName?: string
  ) {
    if (!selectedAdminGroupId || !playerId) return;
    if (action === "remove_member") {
      const ok = window.confirm(
        `Remover "${playerName || "este participante"}" do grupo "${currentAdminGroup?.name}"?\n\nOs palpites já registrados não são apagados e voltam se ele for readicionado.`
      );
      if (!ok) return;
    }

    const r = await fetch("/api/groups/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, groupId: selectedAdminGroupId, playerId }),
    });
    if (r.ok) {
      setAddMemberPlayerId("");
      await fetchAdminGroups(selectedAdminGroupId);
      setMsg(
        action === "add_member"
          ? "✅ Participante adicionado ao grupo."
          : "✅ Participante removido do grupo."
      );
      setMsgKind("ok");
    }
  }

  async function createAndAddPlayer() {
    const trimmed = newPlayerName.trim();
    if (!trimmed || !selectedAdminGroupId) return;
    setBusyNewPlayer(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, groupId: selectedAdminGroupId }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Erro ao cadastrar participante.");
        setMsgKind("err");
        return;
      }

      setNewPlayerName("");
      await fetchAdminGroups(selectedAdminGroupId);
      if (j.player) {
        setPlayers((prev) =>
          prev.some((p) => p.id === j.player.id)
            ? prev
            : [...prev, { id: j.player.id, name: j.player.name }].sort((a, b) =>
              a.name.localeCompare(b.name)
            )
        );
      }
      setMsg(
        `✅ Participante "${j.player?.name}" cadastrado e incluído em "${currentAdminGroup?.name}". No 1º acesso, ele cria a senha.`
      );
      setMsgKind("ok");
    } finally {
      setBusyNewPlayer(false);
    }
  }

  async function resetPlayerPassword() {
    if (!resetPlayerId) return;
    const target = players.find((p) => p.id === resetPlayerId);
    if (!target) return;

    setBusyResetPass(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch("/api/admin/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: resetPlayerId }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Erro ao resetar senha.");
        setMsgKind("err");
        return;
      }

      setMsg(`✅ Senha de "${target.name}" resetada. No próximo login, poderá cadastrar uma nova.`);
      setMsgKind("ok");
      setResetPlayerId("");
    } catch {
      setMsg("Falha de rede ao resetar senha.");
      setMsgKind("err");
    } finally {
      setBusyResetPass(false);
    }
  }

  const currentChamp = useMemo(
    () => championships.find((c) => c.id === selectedChampId) ?? null,
    [championships, selectedChampId]
  );

  const currentAdminGroup = useMemo(
    () => adminGroups.find((g) => g.id === selectedAdminGroupId) ?? null,
    [adminGroups, selectedAdminGroupId]
  );

  const totalRounds = currentChamp?.total_rounds ?? 38;

  const hasIds = useMemo(() => games.length > 0 && games.every((g) => !!g.id), [games]);

  const canSaveGames = useMemo(() => {
    if (!selectedChampId || !round || round < 1 || round > totalRounds) return false;
    if (games.length < 1) return false;
    return games.every(
      (g) => g.kickoff_at.trim() && g.team1.trim().length >= 2 && g.team2.trim().length >= 2
    );
  }, [selectedChampId, round, totalRounds, games]);

  const isEmptyRound = useMemo(() => games.every((g) => !g.id), [games]);

  function setGame(i: number, patch: Partial<GameForm>) {
    setGames((prev) => prev.map((g, idx) => (idx === i ? { ...g, ...patch } : g)));
  }

  function addGameSlot() {
    setGames((prev) => [...prev, ...emptyGames(1)]);
  }

  function removeGameSlot(index: number) {
    setGames((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  }

  async function fetchChampionships(preferredId?: string) {
    const r = await fetch(`/api/championships?ts=${Date.now()}`, { cache: "no-store" });
    const j = await r.json();
    const list: Championship[] = j?.championships ?? [];
    setChampionships(list);

    const target =
      list.find((c) => c.id === preferredId) ??
      list.find((c) => c.active) ??
      list[0] ??
      null;

    if (target) {
      setSelectedChampId(target.id);
      return target;
    }
    return null;
  }

  async function loadRound(rnd: number, champ: Championship | null = currentChamp) {
    if (!champ) return;
    setLoadingRound(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch(
        `/api/block/by-round?championshipId=${encodeURIComponent(champ.id)}&round=${encodeURIComponent(String(rnd))}&ts=${Date.now()}`,
        { cache: "no-store" }
      );
      const j = (await r.json()) as ApiByRoundResp;
      if (Array.isArray(j.players)) {
        setPlayers(j.players);
      }

      const defaultCount = champ.games_per_round || 5;

      if (!j.block || !j.games || j.games.length === 0) {
        setRound(rnd);
        setGames(emptyGames(defaultCount));
        setMsg(
          `Rodada ${rnd} ainda não cadastrada. Iniciada com ${defaultCount} jogo(s) padrão (você pode adicionar ou remover).`
        );
        setMsgKind("ok");
        return;
      }

      setRound(j.block.round);

      const mapped: GameForm[] = j.games.map((g) => ({
        id: g.id,
        kickoff_at: isoToDatetimeLocal(g.kickoff_at),
        team1: g.team1 ?? "",
        team2: g.team2 ?? "",
        score1: g.score1 === null || g.score1 === undefined ? "" : String(g.score1),
        score2: g.score2 === null || g.score2 === undefined ? "" : String(g.score2),
      }));

      setGames(mapped);
      setMsg(`Rodada ${j.block.round} carregada (${mapped.length} jogo(s)).`);
      setMsgKind("ok");
    } catch {
      setMsg("Falha ao carregar a rodada (rede/servidor).");
      setMsgKind("err");
    } finally {
      setLoadingRound(false);
    }
  }

  async function initForChampionship(champ: Championship) {
    try {
      const r = await fetch(
        `/api/admin/last-round?championshipId=${encodeURIComponent(champ.id)}&ts=${Date.now()}`,
        { cache: "no-store" }
      );
      const j = await r.json();
      const last = Number(j?.lastRound);
      const target = Number.isFinite(last) && last >= 1 && last <= champ.total_rounds ? last : 1;
      await loadRound(target, champ);
    } catch {
      await loadRound(1, champ);
    }
  }

  useEffect(() => {
    (async () => {
      await fetchAdminGroups();
      const champ = await fetchChampionships();
      if (champ) await initForChampionship(champ);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openNewChampForm() {
    setEditingChampId(null);
    setChampName("");
    setChampYear(String(new Date().getFullYear() + 1));
    setChampTotalRounds("38");
    setChampGamesPerRound("5");
    setChampDoubleFrom("");
    setChampActive(true);
    setShowChampForm(true);
  }

  function openEditChampForm() {
    if (!currentChamp) return;
    setEditingChampId(currentChamp.id);
    setChampName(currentChamp.name);
    setChampYear(String(currentChamp.year));
    setChampTotalRounds(String(currentChamp.total_rounds));
    setChampGamesPerRound(String(currentChamp.games_per_round));
    setChampDoubleFrom(
      currentChamp.double_points_from ? String(currentChamp.double_points_from) : ""
    );
    setChampActive(currentChamp.active);
    setShowChampForm(true);
  }

  async function saveChampionship() {
    setBusyChamp(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch("/api/championships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingChampId,
          groupId: selectedAdminGroupId,
          name: champName,
          year: Number(champYear),
          total_rounds: Number(champTotalRounds),
          games_per_round: Number(champGamesPerRound),
          double_points_from: champDoubleFrom.trim() === "" ? null : Number(champDoubleFrom),
          active: champActive,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error || "Erro ao salvar campeonato");
        setMsgKind("err");
        return;
      }

      setShowChampForm(false);
      const savedId = j.championship?.id;
      const updatedChamp = await fetchChampionships(savedId);
      if (updatedChamp) await initForChampionship(updatedChamp);
      setMsg(
        `✅ Campeonato "${formatChampLabel(j.championship.name, j.championship.year)}" salvo${!editingChampId && currentAdminGroup ? ` e vinculado a "${currentAdminGroup.name}"` : ""
        }.`
      );
      setMsgKind("ok");
    } catch {
      setMsg("Erro de rede ao salvar campeonato.");
      setMsgKind("err");
    } finally {
      setBusyChamp(false);
    }
  }

  async function linkUnlinkChampionship(action: "link" | "unlink") {
    if (!currentChamp || !currentAdminGroup) return;
    setMsg(null);
    setMsgKind(null);

    try {
      const r = await fetch("/api/championships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          groupId: currentAdminGroup.id,
          championshipId: currentChamp.id,
        }),
      });
      if (!r.ok) {
        setMsg("Erro ao atualizar vínculo do campeonato.");
        setMsgKind("err");
        return;
      }
      setMsg(
        action === "link"
          ? `✅ "${formatChampLabel(currentChamp.name, currentChamp.year)}" vinculado ao grupo "${currentAdminGroup.name}".`
          : `✅ "${formatChampLabel(currentChamp.name, currentChamp.year)}" desvinculado do grupo "${currentAdminGroup.name}".`
      );
      setMsgKind("ok");
    } catch {
      setMsg("Falha de rede ao vincular/desvincular.");
      setMsgKind("err");
    }
  }

  async function saveGamesStructure() {
    if (!selectedChampId) return;
    setBusySaveGames(true);
    setMsg(null);
    setMsgKind(null);

    try {
      const payload = {
        championshipId: selectedChampId,
        round,
        games: games.map((g) => ({
          id: g.id ?? null,
          kickoff_at: toIsoWithLocalTz(g.kickoff_at),
          team1: g.team1.trim(),
          team2: g.team2.trim(),
        })),
      };

      const r = await fetch("/api/admin/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const ct = r.headers.get("content-type") || "sem content-type";
      const raw = await r.text();
      let j: any = null;
      try {
        j = raw ? JSON.parse(raw) : null;
      } catch { }

      if (!r.ok) {
        const snippet = (j?.error || j?.message) ?? (raw ? raw.slice(0, 300) : "(sem body)");
        setMsg(`Erro: HTTP ${r.status} ${r.statusText} • ${ct} • ${snippet}`);
        setMsgKind("err");
        return;
      }

      setMsg(`✅ Estrutura salva (rodada ${round} • ${games.length} jogo(s)).`);
      setMsgKind("ok");
      await loadRound(round);
    } catch (e: any) {
      setMsg(`Erro ao salvar (rede/servidor): ${e?.message ?? String(e)}`);
      setMsgKind("err");
    } finally {
      setBusySaveGames(false);
    }
  }

  async function saveScoresOnly() {
    if (!selectedChampId) return;
    setBusySaveScores(true);
    setMsg(null);
    setMsgKind(null);

    try {
      if (!hasIds) {
        setMsg("Clique primeiro em 'Salvar jogos' para gravar a estrutura da rodada.");
        setMsgKind("err");
        return;
      }

      const payload = {
        championshipId: selectedChampId,
        round,
        scores: games.map((g) => {
          const s1 = g.score1.trim();
          const s2 = g.score2.trim();
          const score1 = s1 === "" ? null : Number(s1);
          const score2 = s2 === "" ? null : Number(s2);

          return {
            gameId: g.id!,
            score1: Number.isFinite(score1 as any) ? (score1 as any) : null,
            score2: Number.isFinite(score2 as any) ? (score2 as any) : null,
          };
        }),
      };

      const r = await fetch("/api/admin/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const j = await r.json();
      if (!r.ok) {
        setMsg(j?.error ? `Erro: ${j.error}` : "Erro ao salvar placares");
        setMsgKind("err");
        return;
      }

      setMsg("✅ Placares salvos.");
      setMsgKind("ok");
      await loadRound(round);
    } catch {
      setMsg("Erro ao salvar placares (rede/servidor).");
      setMsgKind("err");
    } finally {
      setBusySaveScores(false);
    }
  }

  const nonMembers = useMemo(() => {
    const memberIds = new Set((currentAdminGroup?.members || []).map((m) => m.id));
    return players.filter((p) => !memberIds.has(p.id));
  }, [players, currentAdminGroup]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto max-w-3xl">
        {/* HEADER */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Admin</h1>
            <p className="mt-1 text-sm text-slate-600">
              Gerencie os grupos, participantes, campeonatos, jogos e placares.
            </p>
          </div>

          <a
            href="/"
            className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            Home
          </a>
        </div>

        {/* CARD DE GRUPOS E PARTICIPANTES */}
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-slate-800">Grupos</label>
              <select
                value={selectedAdminGroupId}
                onChange={(e) => {
                  setSelectedAdminGroupId(e.target.value);
                  setShowGroupForm(false);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {adminGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} • Código: {g.invite_code} ({g.members?.length || 0} membros)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              {currentAdminGroup && (
                <button
                  type="button"
                  onClick={() => (showGroupForm ? setShowGroupForm(false) : openEditGroupForm())}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {showGroupForm ? "Fechar Edição" : "Editar"}
                </button>
              )}
              <button
                type="button"
                onClick={openNewGroupForm}
                className="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                + Novo Grupo
              </button>
            </div>
          </div>

          {showGroupForm && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm font-bold text-slate-900">
                {editingGroupId ? "Editar Grupo" : "Novo Grupo"}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">Nome do Grupo</label>
                  <input
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Ex.: Turma do Trabalho"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">Código de Convite</label>
                  <input
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                    placeholder="Ex.: TRABALHO27"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900"
                  />
                </div>
                <div className="flex items-center">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupActive}
                      onChange={(e) => setGroupActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Grupo ativo
                  </label>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGroupForm(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busyGroup || !groupName.trim() || !groupCode.trim()}
                  onClick={saveGroup}
                  className="rounded-xl bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyGroup ? "Salvando…" : "Salvar Grupo"}
                </button>
              </div>
            </div>
          )}

          {/* Membros do grupo selecionado */}
          {currentAdminGroup && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Membros em {currentAdminGroup.name} ({currentAdminGroup.members?.length || 0})
                </div>
                {showGroupForm && (
                  <span className="text-[11px] font-medium text-amber-700">
                    Modo edição: clique no × para remover
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {(currentAdminGroup.members || []).map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800"
                  >
                    {m.name}
                    {showGroupForm && (
                      <button
                        type="button"
                        title="Remover do grupo"
                        onClick={() => handleMember("remove_member", m.id, m.name)}
                        className="ml-0.5 rounded-full px-1 text-rose-600 hover:bg-rose-100"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {/* Adicionar jogador existente + Cadastrar novo participante */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Incluir participante já cadastrado
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <select
                      value={addMemberPlayerId}
                      onChange={(e) => setAddMemberPlayerId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                    >
                      <option value="">
                        {nonMembers.length > 0
                          ? "Selecione o jogador…"
                          : "Todos já estão no grupo"}
                      </option>
                      {nonMembers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addMemberPlayerId}
                      onClick={() => handleMember("add_member", addMemberPlayerId)}
                      className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      + Incluir
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Cadastrar novo participante no grupo
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      placeholder="Nome do novo jogador"
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={busyNewPlayer || newPlayerName.trim().length < 2}
                      onClick={createAndAddPlayer}
                      className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      {busyNewPlayer ? "Salvando…" : "+ Criar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* CARD DE CAMPEONATO */}
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-slate-800">Campeonato</label>
              <select
                value={selectedChampId}
                onChange={async (e) => {
                  const id = e.target.value;
                  setSelectedChampId(id);
                  const found = championships.find((c) => c.id === id) ?? null;
                  if (found) await initForChampionship(found);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {championships.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatChampLabel(c.name, c.year)} — {c.active ? "Ativo" : "Encerrado"} [{c.total_rounds} rod. / padrão {c.games_per_round} jogos]
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentChamp && (
                <button
                  type="button"
                  onClick={openEditChampForm}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Editar
                </button>
              )}
              <button
                type="button"
                onClick={openNewChampForm}
                className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                + Novo Campeonato
              </button>
            </div>
          </div>

          {/* Vínculo rápido entre o Campeonato selecionado e o Grupo selecionado */}
          {currentChamp && currentAdminGroup && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-600">
                Vínculo com o grupo <b>{currentAdminGroup.name}</b>:
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => linkUnlinkChampionship("link")}
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  + Vincular a este grupo
                </button>
                <button
                  type="button"
                  onClick={() => linkUnlinkChampionship("unlink")}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Desvincular
                </button>
              </div>
            </div>
          )}

          {showChampForm && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm font-bold text-slate-900">
                {editingChampId ? "Editar Campeonato" : "Novo Campeonato"}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">Nome</label>
                  <input
                    value={champName}
                    onChange={(e) => setChampName(e.target.value)}
                    placeholder="Ex.: Baianão"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">Ano</label>
                  <input
                    type="number"
                    value={champYear}
                    onChange={(e) => setChampYear(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">Total de Rodadas</label>
                  <input
                    type="number"
                    value={champTotalRounds}
                    onChange={(e) => setChampTotalRounds(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">
                    Jogos por Rodada (padrão inicial)
                  </label>
                  <input
                    type="number"
                    value={champGamesPerRound}
                    onChange={(e) => setChampGamesPerRound(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">
                    Pontos em dobro a partir da rodada (opcional)
                  </label>
                  <input
                    type="number"
                    value={champDoubleFrom}
                    onChange={(e) => setChampDoubleFrom(e.target.value)}
                    placeholder="Ex.: 34 (deixe vazio se não houver)"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="flex items-center pt-5">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={champActive}
                      onChange={(e) => setChampActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Campeonato ativo (em andamento)
                  </label>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowChampForm(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busyChamp || !champName.trim()}
                  onClick={saveChampionship}
                  className="rounded-xl bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyChamp ? "Salvando…" : "Salvar Campeonato"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* TOP CARD RODADA */}
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-800">Rodada</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  value={round}
                  onChange={(e) => loadRound(Number(e.target.value))}
                  className="w-40 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {Array.from({ length: totalRounds }).map((_, i) => {
                    const rnd = i + 1;
                    return (
                      <option key={rnd} value={rnd}>
                        Rodada {rnd}
                      </option>
                    );
                  })}
                </select>

                {isEmptyRound ? <Pill kind="warn">não cadastrada</Pill> : <Pill kind="ok">carregada</Pill>}
                <Pill kind="info">{games.length} jogo(s) na tela</Pill>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={addGameSlot}
                className="rounded-2xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
              >
                + Adicionar jogo
              </button>

              <button
                onClick={saveGamesStructure}
                disabled={!canSaveGames || busySaveGames}
                className={[
                  "rounded-2xl px-4 py-2 text-sm font-semibold shadow-sm",
                  canSaveGames && !busySaveGames
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "bg-slate-200 text-slate-500 cursor-not-allowed",
                ].join(" ")}
              >
                {busySaveGames ? "Salvando…" : "Salvar jogos"}
              </button>
            </div>
          </div>

          {msg && msgKind && <Notice kind={msgKind} text={msg} />}

          <div className="mt-3 text-xs text-slate-500">
            Use <b>+ Adicionar jogo</b> ou <b>Remover</b> para ajustar a quantidade de jogos desta rodada e clique em <b>Salvar jogos</b>.
          </div>
        </div>

        {/* GAMES */}
        <div className="mt-4 space-y-3">
          {games.map((g, i) => (
            <div key={i} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Jogo {i + 1}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    {g.id ? (
                      <span className="inline-flex items-center gap-2">
                        <Pill kind="info">id ok</Pill>
                        <span className="truncate max-w-[200px] sm:max-w-[380px]">{g.id}</span>
                      </span>
                    ) : (
                      <Pill kind="warn">sem id (ainda não salvo)</Pill>
                    )}
                  </div>
                </div>

                {games.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeGameSlot(i)}
                    className="rounded-xl bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-100 hover:bg-rose-100"
                  >
                    Remover
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Data/Hora
                  </label>
                  <input
                    type="datetime-local"
                    value={g.kickoff_at}
                    onChange={(e) => setGame(i, { kickoff_at: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Mandante
                  </label>
                  <input
                    value={g.team1}
                    onChange={(e) => setGame(i, { team1: e.target.value })}
                    placeholder="Ex.: Bahia"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Visitante
                  </label>
                  <input
                    value={g.team2}
                    onChange={(e) => setGame(i, { team2: e.target.value })}
                    placeholder="Ex.: Vitória"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Placar (opcional)
                </label>

                <div className="mt-2 flex items-stretch gap-2">
                  <div className="inline-flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white">
                    <input
                      inputMode="numeric"
                      value={g.score1}
                      onChange={(e) => setGame(i, { score1: e.target.value })}
                      placeholder="—"
                      className="w-16 px-3 py-2 text-center text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <div className="flex items-center justify-center px-3 text-sm font-semibold text-slate-400">
                      x
                    </div>
                    <input
                      inputMode="numeric"
                      value={g.score2}
                      onChange={(e) => setGame(i, { score2: e.target.value })}
                      placeholder="—"
                      className="w-16 px-3 py-2 text-center text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <button
                    type="button"
                    title="Salvar placares"
                    onClick={saveScoresOnly}
                    disabled={!hasIds || busySaveScores}
                    className={[
                      "shrink-0 rounded-xl px-3 py-2 text-sm font-extrabold shadow-sm ring-1 transition",
                      hasIds && !busySaveScores
                        ? "bg-blue-700 text-white ring-blue-700 hover:bg-blue-800"
                        : "bg-slate-200 text-slate-500 ring-slate-200 cursor-not-allowed",
                    ].join(" ")}
                  >
                    {busySaveScores ? "…" : "Salvar"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* RESETAR SENHA DE JOGADOR */}
        {players.length > 0 && (
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label className="block text-sm font-semibold text-slate-800">
                  Resetar senha de jogador
                </label>
                <p className="mt-0.5 text-xs text-slate-500">
                  Limpa a senha atual para que o jogador defina uma nova no próximo acesso.
                </p>
                <select
                  value={resetPlayerId}
                  onChange={(e) => setResetPlayerId(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="">Selecione o jogador...</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!resetPlayerId || busyResetPass}
                onClick={resetPlayerPassword}
                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                {busyResetPass ? "Resetando…" : "Resetar Senha"}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}