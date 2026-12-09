/** Extended lovers from the AFC mod, as listed in its shared settings. */
export function afcLoverNumbers(shared: unknown): number[] {
    const lovers = (shared as { AFC?: { lovers?: unknown } } | null | undefined)?.AFC?.lovers;
    if (!Array.isArray(lovers)) return [];
    return lovers.slice(0, 50)
        .map((lover) => Number((lover as { memberNumber?: unknown } | null)?.memberNumber))
        .filter((member) => Number.isSafeInteger(member) && member > 0);
}
