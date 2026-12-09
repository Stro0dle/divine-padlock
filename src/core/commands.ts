/**
 * Which chat commands are refused, and why. Pure: the caller supplies the player's state.
 *
 * Never lists the official safeword or anything that calls it: the safeword must always work.
 */

/**
 * Cheat commands of other mods (ULTRAbc, BCAR, WCE...) always refused in strict mode, on top of the
 * padlock's own list: escaping restraints, changing the outfit around the rules, cheating stats or maps.
 */
export const STRICT_BLOCKED_COMMANDS: readonly string[] = [
    "/totalrelease", "/wardrobe", "/boost", "/infolock", "/removecollar",
    "/resetdifficulty", "/safeworditem", "/solidity", "/unlock", "/untie",
    "/free", "/unrestrain", "/unbind", "/strip", "/bcc", "/cheat", "/escape",
    "/removelocks", "/unlockall", "/releaseall",
    "/difficulty", "/resetinventory", "/maxstatistics", "/weaken", "/setdevious",
    "/mapkeys", "/mapfog", "/naked", "/underwear", "/clothes", "/randomize",
    "/outfit", "/wrobe", "/wimport1", "/wimport2", "/wimport3", "/importlooks"
];

/** Commands that leave the room (or the cell) whatever holds the player there. */
export const ROOM_EXIT_COMMANDS: readonly string[] = [
    "/leave", "/quit", "/slowleave", "/poof", "/leaveroom", "/forceleave", "/wcegotoroom",
    "/asylum", "/prison", "/npcprison", "/store", "/search", "/mission", "/college"
];

export interface CommandContext {
    /** A worn padlock has "prevent cheat commands" on. */
    padlockProtects: boolean;
    /** The player is in strict mode. */
    strict: boolean;
    /** The player wears at least one Divine Lockpadlock: without one, no command is ever blocked. */
    wearsPadlock: boolean;
    /** The player may leave where they are (BC's own rules: leash, tether, cannot walk, locked room...). */
    canLeave: () => boolean;
}

/** The command typed in `input` (lowercase, with its slash), or null when it is not a command. */
export function commandName(input: unknown): string | null {
    const first = String(input ?? "").trim().toLowerCase().split(/\s+/)[0] ?? "";
    return first.startsWith("/") && first.length > 1 ? first : null;
}

/** The refused command in `input`, or null when it may run. */
export function blockedCommand(input: unknown, padlockCommands: readonly string[], ctx: CommandContext): string | null {
    const command = commandName(input);
    if (!command || !ctx.wearsPadlock) return null;
    if (ctx.padlockProtects && padlockCommands.includes(command)) return command;
    if (!ctx.strict) return null;
    if (STRICT_BLOCKED_COMMANDS.includes(command)) return command;
    // Leaving is fine when nothing holds the player: only refuse the commands that skip BC's rules.
    if (ROOM_EXIT_COMMANDS.includes(command) && !ctx.canLeave()) return command;
    return null;
}
