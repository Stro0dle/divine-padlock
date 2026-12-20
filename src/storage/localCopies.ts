import { LEGACY_SAVE_KEYS } from "@/config";

const LOCAL_KINDS = { backup: "b", unreadable: "u" } as const;
type LocalKind = keyof typeof LOCAL_KINDS;
// Base 36 so the key never holds the plain member number that wipe scripts look for.
const localKey = (kind: LocalKind): string => `Vq7L${LOCAL_KINDS[kind]}${Player.MemberNumber!.toString(36)}`;
const oldLocalKeys = (kind: LocalKind): string[] => [`Vq7L${LOCAL_KINDS[kind]}${Player.MemberNumber}`, `${LEGACY_SAVE_KEYS.local}_${kind}_${Player.MemberNumber}`];
const allLocalKeys = (kind: LocalKind): string[] => [localKey(kind), ...oldLocalKeys(kind)];

export function clearLocalCopies(): void {
    try {
        for (const kind of Object.keys(LOCAL_KINDS) as LocalKind[]) {
            for (const key of allLocalKeys(kind)) localStorage.removeItem(key);
        }
    } catch {
    }
}

export function keepUnreadable(value: string): void {
    try {
        localStorage.setItem(localKey("unreadable"), value);
    } catch {
    }
}

export function tidyLocalCopies(): void {
    try {
        for (const key of allLocalKeys("backup")) localStorage.removeItem(key);
        for (const key of oldLocalKeys("unreadable")) {
            const value = localStorage.getItem(key);
            if (value === null) continue;
            if (localStorage.getItem(localKey("unreadable")) === null) localStorage.setItem(localKey("unreadable"), value);
            localStorage.removeItem(key);
        }
    } catch {
    }
}
