import { isEqual } from "lodash-es";
import type { PadlockConfig } from "./types";

const CONFIG_FIELDS = ["timer", "combination", "keyholders", "base_lock", "sole_key", "note", "protection", "wearer", "penalty"] as const;
export type ConfigField = typeof CONFIG_FIELDS[number];

const flag = (value: unknown) => value === true;
const members = (value: number[] | undefined) => [...(value ?? [])].sort((a, b) => a - b);

const READERS: Record<ConfigField, (config: PadlockConfig) => unknown> = {
    timer: (c) => [c.unlockTime ?? "", flag(c.hideTimer), flag(c.onlineTimer), c.realTime ?? "", flag(c.bothTimers), flag(c.removeOnTimer)],
    combination: (c) => c.combination ?? null,
    keyholders: (c) => [c.minimumRole ?? null, members(c.memberNumbers)],
    base_lock: (c) => c.baseLock ?? null,
    sole_key: (c) => flag(c.soleKey),
    note: (c) => c.note ?? "",
    protection: (c) => [flag(c.preventCheatCommands), flag(c.preventCheatButtons)],
    wearer: (c) => flag(c.opaque),
    penalty: (c) => c.penaltyMinutes ?? 0
};

export function changedConfigFields(before: PadlockConfig, after: PadlockConfig): ConfigField[] {
    return CONFIG_FIELDS.filter((field) => !isEqual(READERS[field](before), READERS[field](after)));
}

export function isConfigField(value: string): value is ConfigField {
    return (CONFIG_FIELDS as readonly string[]).includes(value);
}
