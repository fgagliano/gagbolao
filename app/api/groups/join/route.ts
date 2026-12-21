import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const action = String(body?.action || "join");
    const cookiePlayerId = cookies().get("fp_player")?.value || "";

    // Ação administrativa: adicionar ou remover jogador específico de um grupo
    if (action === "add_member" || action === "remove_member") {
        const groupId = String(body?.groupId || "").trim();
        const targetPlayerId = String(body?.playerId || "").trim();
        if (!groupId || !targetPlayerId) {
            return NextResponse.json({ error: "groupId e playerId obrigatórios." }, { status: 400 });
        }

        if (action === "remove_member") {
            await sql`
        delete from public.group_members
        where group_id = ${groupId} and player_id = ${targetPlayerId}
      `;
            return NextResponse.json({ ok: true });
        }

        await sql`
      insert into public.group_members (group_id, player_id, role)
      values (${groupId}, ${targetPlayerId}, 'MEMBER')
      on conflict (group_id, player_id) do nothing
    `;
        return NextResponse.json({ ok: true });
    }

    // Ação do próprio jogador: entrar via código de convite
    if (!cookiePlayerId) {
        return NextResponse.json({ error: "Faça login antes de entrar em um grupo." }, { status: 401 });
    }

    const code = String(body?.inviteCode || "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");

    if (!code) {
        return NextResponse.json({ error: "Informe o código de convite." }, { status: 400 });
    }

    const [group] = await sql`
    select id, name, invite_code
    from public.groups
    where upper(invite_code) = ${code}
      and active = true
    limit 1
  `;

    if (!group) {
        return NextResponse.json({ error: "Código de convite inválido ou grupo inativo." }, { status: 404 });
    }

    await sql`
    insert into public.group_members (group_id, player_id, role)
    values (${group.id}, ${cookiePlayerId}, 'MEMBER')
    on conflict (group_id, player_id) do nothing
  `;

    return NextResponse.json({ ok: true, group });
}