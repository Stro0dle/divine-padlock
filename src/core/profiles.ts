import type { PadlockProfile } from "./types";

export function withProfile(list: readonly PadlockProfile[], profile: PadlockProfile, max: number, previous: string = profile.name): PadlockProfile[] | null {
    const result = list.filter((p) => p.name === previous || p.name !== profile.name);
    const index = result.findIndex((p) => p.name === previous);
    if (index !== -1) {
        result[index] = profile;
        return result;
    }
    return result.length >= max ? null : [...result, profile];
}

export function copyName(name: string, taken: readonly string[], maxLength: number): string {
    const base = name.replace(/ \(\d+\)$/, "");
    const names = new Set(taken);
    for (let n = 2; ; n++) {
        const suffix = ` (${n})`;
        const candidate = base.slice(0, maxLength - suffix.length) + suffix;
        if (!names.has(candidate)) return candidate;
    }
}
