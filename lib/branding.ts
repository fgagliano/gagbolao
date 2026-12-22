function normalizeKey(str: string): string {
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

export function getChampBadge(champName?: string | null): string | null {
    if (!champName) return null;
    const key = normalizeKey(champName);

    if (key.includes("brasileir")) return "/champs/brasileirao.svg";
    if (key.includes("baian")) return "/champs/baianao.svg";

    return null;
}

export function getLeagueBanner(
    groupName?: string | null,
    inviteCode?: string | null
): string | null {
    const combined = normalizeKey(`${groupName ?? ""} ${inviteCode ?? ""}`);
    if (!combined) return null;

    if (combined.includes("futebol") || combined.includes("politica") || combined.includes("futpol")) {
        return "/leagues/futpol.svg";
    }
    if (combined.includes("covidao") || combined.includes("covid")) {
        return "/leagues/covidao.svg";
    }

    return null;
}