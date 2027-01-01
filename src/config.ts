declare const __MOD_VERSION__: string | undefined;

export const MOD_NAME = "Divine Padlock";

export const MOD_KEY = "ULTIMATE_PADLOCK";

export const MOD_VERSION: string = typeof __MOD_VERSION__ === "string" ? __MOD_VERSION__ : "0.0.0-dev";

export const MOD_REPOSITORY_URL: string | null = "https://github.com/Stro0dle/divine-padlock";

export const LATEST_VERSION_URL = `https://stro0dle.github.io/divine-padlock/${MOD_VERSION.endsWith("-dev") ? "dev/" : ""}version.json`;

export const TELEMETRY_URL: string | null = "https://divine-padlock.goatcounter.com/count";

export const PADLOCK_ASSET_NAME = "UltimatePadlock";

export const INSPECT_SCREEN_NAME = "InspectUltimatePadlock";

export const STRICT_REMOTE_SCREEN_NAME = "UltimatePadlockStrictRemote";

export const STRICT_MARK_KEY = "UltimatePadlockStrict";
export const STRICT_MARK_VALUE = "permanent-confirmed";

export const SAVE_KEY = "Vq7Ld";

export const SAVE_BACKUP_KEY = "Vq7Lb";

export const LEGACY_SAVE_KEYS = { save: MOD_KEY, backup: "UltimatePadlockBackup", local: MOD_KEY } as const;

export const TIMING = {
    maxTriggerCount: 12,
    cooldownWindow: 20_000,
    cooldownDuration: 120_000,
    watchdogInterval: 1_000,
    watchdogGracePeriod: 1_500,
    pausedRestoreDelay: 5_000,
    selfSyncSuppression: 2_500,
    trustedClickWindow: 500,
    bypassNoticeThrottle: 4_000,
    pendingRemotePadlockTtl: 8_000,
    padlockDataTimeout: 1_500
} as const;

export const LIMITS = {
    pinMinLength: 8,
    pinMaxLength: 16,
    passwordMaxLength: 64,
    noteMaxLength: 1_000,
    memberNumbersMax: 100,
    groupNamesMax: 64,
    profilesMax: 50,
    profileNameMaxLength: 60,
    combinationAttempts: 5,
    combinationAttemptWindow: 60_000,
    combinationLockout: 60_000,
    combinationMaxLockout: 24 * 60 * 60_000,
    combinationStrikeReset: 24 * 60 * 60_000,
    attemptRecordsMax: 100,
    combinationHashIterations: 600_000,
    strictPasswordMinLength: 8,
    eventLogMax: 30,
    eventLogReceivedMax: 60,
    ledgerWearersMax: 50
} as const;

export const BLOCKED_CHEAT_COMMANDS: readonly string[] = [
    "/release", "/totalrelease", "/quit", "/wardrobe", "/boost", "/removecollar",
    "/resetdifficulty", "/safeworditem", "/solidity", "/unlock", "/untie",
    "/free", "/unrestrain", "/unbind", "/strip", "/bcc", "/cheat", "/escape",
    "/removelocks", "/unlockall", "/releaseall", "/leaveroom", "/forceleave",
    "/hint", "/lock", "/rdress", "/setdevious", "/sfchaste", "/shock", "/sleep",
    "/spin", "/strict", "/trsee", "/vibe", "/vrsee", "/weaken", "/wheel", "/restrain", "/pet"
];

export const WARDROBE_GUARD_IGNORED_GROUPS: readonly string[] = [
    "HairAccessory1", "HairAccessory2", "HairAccessory3", "TailStraps", "Wings"
];

export const COMPARED_ITEM_PROPERTIES: readonly string[] = [
    "TypeRecord", "LockMemberName", "OverridePriority", "PunishOrgasm", "PunishStandup", "PunishStruggle",
    "PunishStruggleOther", "ShockLevel", "ShowText", "TriggerValues"
];
export const COMPARED_CRAFT_KEYS: readonly string[] = [
    "Name", "MemberName", "MemberNumber", "Description", "Effects", "Private"
];
