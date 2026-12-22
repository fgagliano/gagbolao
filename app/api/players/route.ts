import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const name = String(body?.name || "").trim();
    const groupId = String(body?.groupId || "").trim();

    if (name.length < 2) {
        return NextResponse.json(
            { error: "Informe um nome com pelo menos 2 caracteres." },
            { status: 400 }
        );
    }

    // Verifica se já existe jogador com esse nome (case-insensitive)
    let [player] = await sql`
    select id, name, active
    from public.players
    where lower(name) = lower(${name})
    limit 1
  `;

    if (!player) {
        [player] = await sql`
      insert into public.players (name, active)
      values (${name}, true)
      returning id, name, active
    `;
    } else if (!player.active) {
        [player] = await sql`
      update public.players
      set active = true
      where id = ${player.id}
      returning id, name, active
    `;
    }

    if (groupId && player?.id) {
        await sql`
      insert into public.group_members (group_id, player_id, role)
      values (${groupId}, ${player.id}, 'MEMBER')
      on conflict (group_id, player_id) do nothing
    `;
    }

    return NextResponse.json({ ok: true, player });
}