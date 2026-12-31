import { PUT_ROLES, PutRole } from "./roles";

type Dict = Record<string, unknown>;

const rank = (role: unknown): number => PUT_ROLES.indexOf((role === "family" ? PutRole.LOVER : role ?? PutRole.PUBLIC) as PutRole);

// Until 1.30 each padlock had its own "lockOutfit".
export function moveOutfitLocks(padlock: Dict): void {
    const locks = Object.entries((padlock.locks ?? {}) as Record<string, Dict>);
    const synced = (padlock.synced ?? []) as (Dict & { groupNames: string[] })[];
    const profiles = (padlock.profiles ?? []) as Dict[];
    const locking = locks.map(([group, entry]) => synced.find((config) => config.groupNames.includes(group)) ?? entry).filter((config) => config.lockOutfit);
    if (locking.length > 0) {
        const ranks = locking.map((config) => rank(config.soleKey ? PutRole.OWNER : config.minimumRole));
        padlock.clothChangesOff = true;
        padlock.clothesRole = PUT_ROLES[Math.max(rank(padlock.clothesRole), ...ranks)];
    }
    for (const config of [...locks.map(([, entry]) => entry), ...synced, ...profiles]) delete config.lockOutfit;
}
