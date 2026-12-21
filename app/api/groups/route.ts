import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
    const url = new URL(req.url);
    const allFlag = url.searchParams.get("all") === "1";
    const playerId = cookies().get("fp_player")?.value || "";

    if (allFlag) {
        const groups = await sql`
      select g.id, g.name, g.invite_code, g.active, g.created_at,
        coalesce(
          json_agg(
            json_build_object('id', p.id, 'name', p.name, 'role', gm.role)
            order by p.name asc
          ) filter (where p.id is not null),
          '[]'
        ) as members
      from public.groups g
      left join public.group_members gm on gm.group_id = g.id
      left join public.players p on p.id = gm.player_id and p.active = true
      group by g.id
      order by g.active desc, g.created_at asc
    `;
        return NextResponse.json({ ok: true, groups });
    }

    // Se logado, traz os grupos do jogador (ou todos os ativos se ainda não entrou em nenhum)
    if (playerId) {
        const myGroups = await sql`
      select g.id, g.name, g.invite_code, g.active, gm.role
      from public.groups g
      join public.group_members gm on gm.group_id = g.id
      where gm.player_id = ${playerId}
        and g.active = true
      order by g.created_at asc
    `;
        if (myGroups.length > 0) {
            return NextResponse.json({ ok: true, groups: myGroups, scoped: true });
        }
    }

    const groups = await sql`
    select id, name, invite_code, active
    from public.groups
    where active = true
    order by created_at asc
  `;
    return NextResponse.json({ ok: true, groups, scoped: false });
}

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const name = String(body?.name || "").trim();
    const inviteCode = String(body?.invite_code || "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
    const active = body?.active !== false;
    const id = body?.id ? String(body.id) : null;

    if (!name || !inviteCode) {
        return NextResponse.json(
            { error: "Informe nome e código de convite do grupo." },
            { status: 400 }
        );
    }

    try {
        if (id) {
            const [updated] = await sql`
        update public.groups
        set name = ${name}, invite_code = ${inviteCode}, active = ${active}
        where id = ${id}
        returning id, name, invite_code, active
      `;
            return NextResponse.json({ ok: true, group: updated });
        }

        const [created] = await sql`
      insert into public.groups (name, invite_code, active)
      values (${name}, ${inviteCode}, ${active})
      returning id, name, invite_code, active
    `;

        // Se houver jogador logado ao criar, já inclui como ADMIN do grupo
        const playerId = cookies().get("fp_player")?.value || "";
        if (playerId && created?.id) {
            await sql`
        insert into public.group_members (group_id, player_id, role)
        values (${created.id}, ${playerId}, 'ADMIN')
        on conflict (group_id, player_id) do nothing
      `;
        }

        return NextResponse.json({ ok: true, group: created });
    } catch (e: any) {
        return NextResponse.json(
            { error: "Código de convite já em uso ou erro ao salvar.", detail: String(e?.message || e) },
            { status: 400 }
        );
    }
}