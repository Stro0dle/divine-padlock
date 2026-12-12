/** All player/network-visible ids live here. No BC globals: imported by unit tests. */

declare const __MOD_VERSION__: string | undefined;

export const MOD_NAME = "Divine Padlock";

/** Storage key, packet channel and SDK name. Changing it breaks compatibility with older clients. */
export const MOD_KEY = "ULTIMATE_PADLOCK";

/** Injected at build time from package.json. */
export const MOD_VERSION: string = typeof __MOD_VERSION__ === "string" ? __MOD_VERSION__ : "0.0.0-dev";

/** `null` hides the issues/source buttons. */
export const MOD_REPOSITORY_URL: string | null = "https://github.com/Stro0dle/divine-padlock";

/** GoatCounter endpoint counting players and logins (version only, nothing personal). `null` turns it off. Its "Sessions" setting must be off so that every ping counts. */
export const TELEMETRY_URL: string | null = "https://divine-padlock.goatcounter.com/count";

/** Custom lock asset in the `ItemMisc` group. */
export const PADLOCK_ASSET_NAME = "UltimatePadlock";

export const INSPECT_SCREEN_NAME = "InspectUltimatePadlock";

export const STRICT_REMOTE_SCREEN_NAME = "UltimatePadlockStrictRemote";

/** `OnlineSharedSettings` key marking permanent strict mode. */
export const STRICT_MARK_KEY = "UltimatePadlockStrict";

/** Milliseconds. */
export const TIMING = {
    /** More restores than this within `cooldownWindow` trips the safety cooldown. */
    maxTriggerCount: 12,
    cooldownWindow: 20_000,
    /** Padlocks stop restoring for this long. */
    cooldownDuration: 120_000,
    watchdogInterval: 1_000,
    /** A slot must stay tampered this long before the watchdog restores it. */
    watchdogGracePeriod: 1_500,
    /** Ignore our own appearance echoes for this long after pushing an update. */
    selfSyncSuppression: 2_500,
    /** Max age of a click the anti-cheat treats as user-initiated. */
    trustedClickWindow: 500,
    bypassNoticeThrottle: 4_000,
    /** How long a remotely applied padlock waits to be registered by the wearer. */
    pendingRemotePadlockTtl: 8_000,
    /** How long the inspect screen waits for the wearer's padlock data. */
    padlockDataTimeout: 1_500
} as const;

/** Applied to every value from the network or user input. */
export const LIMITS = {
    pinLength: 6,
    passwordMaxLength: 25,
    noteMaxLength: 1_000,
    memberNumbersMax: 100,
    groupNamesMax: 64,
    profilesMax: 50,
    profileNameMaxLength: 60,
    /** Wrong combinations allowed per sender within `combinationAttemptWindow`. */
    combinationAttempts: 5,
    combinationAttemptWindow: 60_000,
    /** Doubles at each new lockout. */
    combinationLockout: 60_000,
    combinationMaxLockout: 24 * 60 * 60_000,
    /** Escalation resets after this long without a wrong combination. */
    combinationStrikeReset: 24 * 60 * 60_000,
    attemptRecordsMax: 100,
    /** PBKDF2-SHA-256. */
    combinationHashIterations: 600_000,
    /** Strict mode refuses PINs. */
    strictPasswordMinLength: 8,
    eventLogMax: 60,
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

/** Cosmetic groups other mods animate (BCAR ears, tail, wings); never padlocked, so not a wardrobe bypass. */
export const WARDROBE_GUARD_IGNORED_GROUPS: readonly string[] = [
    "HairAccessory1", "HairAccessory2", "HairAccessory3", "TailStraps", "Wings"
];

/** Properties that must match the saved item for a padlocked slot to count as intact. */
export const COMPARED_ITEM_PROPERTIES: readonly string[] = [
    "TypeRecord", "LockMemberName", "OverridePriority", "PunishOrgasm", "PunishStandup", "PunishStruggle",
    "PunishStruggleOther", "ShockLevel", "ShowText", "TriggerValues"
];
/** Crafting fields compared to detect a swapped item. */
export const COMPARED_CRAFT_KEYS: readonly string[] = [
    "Name", "MemberName", "MemberNumber", "Description", "Effects", "Private"
];
