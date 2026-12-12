/** Keeps the mod's save and the permanent strict mark in AccountUpdate packets. */
export interface AccountGuard {
    key: string
    /** Last value the mod saved; null before anything was read or written. */
    saved: string | null
    markKey: string
    permanent: boolean
}

export interface AccountGuardResult {
    saveEdited: boolean
    markDropped: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Mutates `data` so it keeps the mod's save and the mark. */
export function guardAccountUpdate(data: unknown, guard: AccountGuard): AccountGuardResult {
    const result: AccountGuardResult = { saveEdited: false, markDropped: false };
    if (!isRecord(data)) return result;
    if (guard.saved !== null) {
        result.saveEdited = keep(data, "ExtensionSettings", guard.key, guard.saved);
    }
    if (guard.permanent) {
        result.markDropped = keep(data, "OnlineSharedSettings", guard.markKey, "permanent");
    }
    return result;
}

/** Puts `value` back under `field.key`, dotted or nested. Returns true if it had to. */
function keep(data: Record<string, unknown>, field: string, key: string, value: string): boolean {
    let changed = false;
    const dotted = `${field}.${key}`;
    if (dotted in data && data[dotted] !== value) {
        data[dotted] = value;
        changed = true;
    }
    if (!(field in data)) return changed;
    const whole = data[field];
    if (!isRecord(whole)) {
        delete data[field];
        return true;
    }
    if (whole[key] !== value) {
        data[field] = { ...whole, [key]: value };
        changed = true;
    }
    return changed;
}
