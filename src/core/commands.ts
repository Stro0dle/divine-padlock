/** Never list the safeword or anything calling it: the safeword must always work. */

/** Other mods' cheat commands (ULTRAbc, BCAR, WCE...), refused in strict mode on top of the padlock's list. */
export const STRICT_BLOCKED_COMMANDS: readonly string[] = [
    "/totalrelease", "/wardrobe", "/boost", "/removecollar",
    "/resetdifficulty", "/safeworditem", "/solidity", "/unlock", "/untie",
    "/free", "/unrestrain", "/unbind", "/strip", "/bcc", "/cheat", "/escape",
    "/removelocks", "/unlockall", "/releaseall",
    "/difficulty", "/resetinventory", "/maxstatistics", "/weaken", "/setdevious",
    "/mapkeys", "/mapfog", "/naked", "/underwear", "/clothes", "/randomize", "/dissolve",
    "/outfit", "/wrobe", "/wimport1", "/wimport2", "/wimport3", "/importlooks", "/apppaste", "/pose2"
];

/** Refused on the wearer while a worn padlock locks the outfit. */
export const OUTFIT_COMMANDS: readonly string[] = [
    "/allcolor", "/apppaste", "/clothes", "/colorchanger", "/dissolve", "/importlooks", "/itemcolor", "/layerset", "/layershow",
    "/naked", "/outfit", "/randomize", "/rdress", "/underwear", "/wimport1", "/wimport2", "/wimport3",
    "/wrobe", "/wtoggle"
];

/** Refused only while a padlock with cheat protection hides its settings or timer. */
const HIDDEN_INFO_COMMANDS: readonly string[] = ["/infolock"];

/** Leave the room or cell, or move on the map, regardless of what holds the player there. */
export const ROOM_EXIT_COMMANDS: readonly string[] = [
    "/leave", "/quit", "/slowleave", "/poof", "/leaveroom", "/forceleave", "/wcegotoroom",
    "/asylum", "/prison", "/npcprison", "/store", "/search", "/mission", "/college", "/timercell", "/login",
    "/mapx", "/mapy"
];

/** Cheat commands that name a target. */
export const TARGETED_COMMANDS: readonly string[] = [
    "/release", "/totalrelease", "/untie", "/unlock", "/free", "/unrestrain", "/unbind",
    "/strip", "/removelocks", "/unlockall", "/releaseall", "/removecollar",
    "/naked", "/underwear", "/clothes", "/randomize", "/wardrobe", "/wrobe",
    "/wimport1", "/wimport2", "/wimport3", "/dlock", "/hint", "/lock", "/rdress", "/sleep",
    "/spin", "/strict", "/restrain", "/pet", "/solidity", "/pose2", "/allcolor"
];

/** Targeted commands whose target is not the first argument. */
const TARGET_ARGUMENT: Readonly<Record<string, number>> = { "/solidity": 2, "/pose2": 2, "/allcolor": 3 };

export interface CommandContext {
    /** A worn padlock has "prevent cheat commands" on. */
    padlockProtects: boolean;
    /** A worn padlock locks the outfit. */
    outfitLocked?: boolean;
    /** A worn padlock hides its settings or timer. */
    hidesInfo?: boolean;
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
    const words = String(input ?? "").trim().split(/\s+/);
    const target = words[TARGET_ARGUMENT[command] ?? 1];
    if (target && TARGETED_COMMANDS.includes(command) && ctx.targetsOther?.(target)) return null;
    if (ctx.outfitLocked && OUTFIT_COMMANDS.includes(command)) return command;
    if (HIDDEN_INFO_COMMANDS.includes(command)) return ctx.padlockProtects && ctx.hidesInfo ? command : null;
    if (ctx.padlockProtects && padlockCommands.includes(command)) return command;
    if (!ctx.strict) return null;
    if (STRICT_BLOCKED_COMMANDS.includes(command)) return command;
    // Only refuse exits that would skip BC's own leave rules.
    if (ROOM_EXIT_COMMANDS.includes(command) && !ctx.canLeave()) return command;
    return null;
}
