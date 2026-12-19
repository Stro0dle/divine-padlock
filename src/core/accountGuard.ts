import { isRecord } from "./guards";
export interface AccountGuard {
    key: string
    saved: string | null
    backupKey: string
    backup: string | null
    markKey: string
    permanent: boolean
}

interface AccountGuardResult {
    saveEdited: boolean
    backupDropped: boolean
    markDropped: boolean
}

export function guardAccountUpdate(data: unknown, guard: AccountGuard): AccountGuardResult {
    const result: AccountGuardResult = { saveEdited: false, backupDropped: false, markDropped: false };
    if (!isRecord(data)) return result;
    if (guard.saved !== null) {
        result.saveEdited = keep(data, "ExtensionSettings", guard.key, guard.saved);
    }
    if (guard.backup !== null) {
        if (keep(data, "ExtensionSettings", guard.backupKey, guard.backup)) result.backupDropped = true;
        if (keep(data, "OnlineSettings", guard.backupKey, guard.backup)) result.backupDropped = true;
    }
    if (guard.permanent) {
        result.markDropped = keep(data, "OnlineSharedSettings", guard.markKey, "permanent");
    }
    return result;
}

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
