/** Never list the safeword or anything calling it: the safeword must always work. */

/** Other mods' cheat commands (ULTRAbc, BCAR, WCE...), refused in strict mode on top of the padlock's list. */
export const STRICT_BLOCKED_COMMANDS: readonly string[] = [
    "/totalrelease", "/wardrobe", "/boost", "/infolock", "/removecollar",
    "/resetdifficulty", "/safeworditem", "/solidity", "/unlock", "/untie",
    "/free", "/unrestrain", "/unbind", "/strip", "/bcc", "/cheat", "/escape",
    "/removelocks", "/unlockall", "/releaseall",
    "/difficulty", "/resetinventory", "/maxstatistics", "/weaken", "/setdevious",
    "/mapkeys", "/mapfog", "/naked", "/underwear", "/clothes", "/randomize",
    "/outfit", "/wrobe", "/wimport1", "/wimport2", "/wimport3", "/importlooks"
];

/** Leave the room or cell regardless of what holds the player there. */
export const ROOM_EXIT_COMMANDS: readonly string[] = [
    "/leave", "/quit", "/slowleave", "/poof", "/leaveroom", "/forceleave", "/wcegotoroom",
    "/asylum", "/prison", "/npcprison", "/store", "/search", "/mission", "/college"
];

/** Cheat commands whose first argument is a target. */
export const TARGETED_COMMANDS: readonly string[] = [
    "/release", "/totalrelease", "/untie", "/unlock", "/free", "/unrestrain", "/unbind",
    "/strip", "/removelocks", "/unlockall", "/releaseall", "/removecollar",
    "/naked", "/underwear", "/clothes", "/randomize", "/wardrobe", "/wrobe"
];

export interface CommandContext {
    /** A worn padlock has "prevent cheat commands" on. */
    padlockProtects: boolean;
    strict: boolean;
    /** Without a padlock, nothing is blocked. */
    wearsPadlock: boolean;
    /** BC's own rules: leash, tether, cannot walk, locked room... */
    canLeave: () => boolean;
    /** The argument names someone else. */
    targetsOther?: (target: string) => boolean;
}

/** Lowercase with its slash, or null when not a command. */
export function commandName(input: unknown): string | null {
    const first = String(input ?? "").trim().toLowerCase().split(/\s+/)[0] ?? "";
    return first.startsWith("/") && first.length > 1 ? first : null;
}

/** Null when the command may run. */
export function blockedCommand(input: unknown, padlockCommands: readonly string[], ctx: CommandContext): string | null {
    const command = commandName(input);
    if (!command || !ctx.wearsPadlock) return null;
    // Cheats on someone else are allowed.
    const target = String(input ?? "").trim().split(/\s+/)[1];
    if (target && TARGETED_COMMANDS.includes(command) && ctx.targetsOther?.(target)) return null;
    if (ctx.padlockProtects && padlockCommands.includes(command)) return command;
    if (!ctx.strict) return null;
    if (STRICT_BLOCKED_COMMANDS.includes(command)) return command;
    // Only refuse exits that would skip BC's own leave rules.
    if (ROOM_EXIT_COMMANDS.includes(command) && !ctx.canLeave()) return command;
    return null;
}
