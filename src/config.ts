/**
 * Central mod configuration.
 *
 * Every identifier that is visible to players or to the network (mod key, asset name,
 * screen name, item marker) is defined here and only here, so that renaming the mod is a
 * one-file change. This module must stay free of Bondage Club globals so it can be imported
 * by unit tests.
 */

declare const __MOD_VERSION__: string | undefined;

/** Display name of the mod. */
export const MOD_NAME = "Divine Lockpadlock";

/**
 * Technical key of the mod. Used as:
 * - the `Player.ExtensionSettings` key the storage is saved under,
 * - the channel of every hidden packet (see src/sdk/protocol.ts),
 * - the bcModSdk registration name.
 * Changing it makes the mod incompatible with players running a previous key.
 */
export const MOD_KEY = "ULTIMATE_PADLOCK";

/** Version injected at build time from package.json. */
export const MOD_VERSION: string = typeof __MOD_VERSION__ === "string" ? __MOD_VERSION__ : "0.0.0-dev";

/**
 * Public repository of the mod (issues / source buttons in the settings menu).
 * Leave `null` to hide those buttons.
 */
export const MOD_REPOSITORY_URL: string | null = "https://github.com/Stro0dle/ultimate-padlock";

/** Name of the custom lock asset registered in the `ItemMisc` group. */
export const PADLOCK_ASSET_NAME = "UltimatePadlock";

/** Name of the custom screen used to inspect / edit a padlock. */
export const INSPECT_SCREEN_NAME = "InspectUltimatePadlock";

/** Prefix used for the Magic School rescue dialog globals (`MagicSchoolLaboratory<prefix>...`). */
export const DIALOG_FUNCTION_PREFIX = "UltimatePadlock";

/** Restore / anti-tamper timings (milliseconds). */
export const TIMING = {
    /** Max restores allowed inside `cooldownWindow` before the safety cooldown trips. */
    maxTriggerCount: 12,
    /** If `maxTriggerCount` restores happen faster than this, the safety cooldown trips. */
    cooldownWindow: 20_000,
    /** Duration of the safety cooldown during which padlocks stop restoring. */
    cooldownDuration: 120_000,
    /** Interval of the unlock-timer / tamper watchdog. */
    watchdogInterval: 1_000,
    /** A protected slot must stay tampered this long before the watchdog restores it. */
    watchdogGracePeriod: 1_500,
    /** Ignore our own appearance echoes for this long after pushing an update. */
    selfSyncSuppression: 2_500,
    /** A user click older than this is not considered "recent" by the anti-cheat. */
    trustedClickWindow: 500,
    /** Minimal delay between two "tried to bypass" chat messages. */
    bypassNoticeThrottle: 4_000,
    /** How long a remotely applied padlock waits to be registered by the wearer. */
    pendingRemotePadlockTtl: 8_000,
    /** How long the inspect screen waits for the wearer's padlock data. */
    padlockDataTimeout: 1_500
} as const;

/** Hard limits applied to every value received from the network or typed by the user. */
export const LIMITS = {
    pinLength: 6,
    passwordMaxLength: 25,
    noteMaxLength: 1_000,
    memberNumbersMax: 100,
    groupNamesMax: 64,
    profilesMax: 50,
    profileNameMaxLength: 60,
    /** Wrong combinations allowed per sender inside `combinationAttemptWindow`. */
    combinationAttempts: 5,
    combinationAttemptWindow: 60_000,
    /** First lockout after too many wrong combinations; doubles at each new lockout. */
    combinationLockout: 60_000,
    combinationMaxLockout: 24 * 60 * 60_000,
    /** Lockout escalation is forgotten after this long without a wrong combination. */
    combinationStrikeReset: 24 * 60 * 60_000,
    /** Senders whose wrong attempts are remembered (persisted in the wearer's storage). */
    attemptRecordsMax: 100,
    /** PBKDF2-SHA-256 iterations used to hash combinations. */
    combinationHashIterations: 600_000,
    /** Minimum password length when the wearer uses strict mode (PINs are refused). */
    strictPasswordMinLength: 8,
    /** Entries kept in the padlock event log. */
    eventLogMax: 60,
    /** Wearers remembered by a keyholder's ledger. */
    ledgerWearersMax: 50
} as const;

/** Price, in BC money, the Magic School teacher asks for each padlock removed. */
export const RESCUE_PRICE_PER_PADLOCK = 750;

/** Chat commands blocked while a padlock with "prevent cheat commands" is worn. */
export const BLOCKED_CHEAT_COMMANDS: readonly string[] = [
    "/release", "/totalrelease", "/quit", "/wardrobe", "/boost", "/infolock", "/removecollar",
    "/resetdifficulty", "/safeworditem", "/solidity", "/unlock", "/untie",
    "/free", "/unrestrain", "/unbind", "/strip", "/bcc", "/cheat", "/escape",
    "/removelocks", "/unlockall", "/releaseall", "/leaveroom", "/forceleave"
];

/**
 * Cosmetic body groups that other mods legitimately animate on the wearer (BCAR ear wiggling, tail
 * wagging, wing flapping...). They can never hold a padlock, so changing them while restrained is
 * not treated as an "external wardrobe" bypass.
 */
export const WARDROBE_GUARD_IGNORED_GROUPS: readonly string[] = [
    "HairAccessory1", "HairAccessory2", "HairAccessory3", "TailStraps", "Wings"
];

/** Item properties that must match the saved item for a padlocked slot to be considered intact. */
export const COMPARED_ITEM_PROPERTIES: readonly string[] = [
    "TypeRecord", "LockMemberName", "OverridePriority", "PunishOrgasm", "PunishStandup", "PunishStruggle",
    "PunishStruggleOther", "ShockLevel", "ShowText", "TriggerValues", "InflateLevel", "Intensity"
];

/** Crafting fields compared when checking whether a padlocked item was swapped. */
export const COMPARED_CRAFT_KEYS: readonly string[] = [
    "Name", "MemberName", "MemberNumber", "Description", "Effects", "Private"
];
