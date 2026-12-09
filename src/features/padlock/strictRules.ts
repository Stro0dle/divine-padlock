/**
 * Strict mode rules on the wearer's account:
 * - the item permission can only open up (a stricter level is refused, the safeword's included);
 * - the BC owner and the keyholders of worn padlocks (who put them on, listed member numbers)
 *   cannot be put on the black or ghost list;
 * - permanent strict mode: the wearer cannot break their ownership themselves (the owner still can
 *   release them);
 * - while a Divine Lockpadlock is worn, the wearer cannot change their own outfit (wardrobe,
 *   appearance paste). Others can still dress them.
 */
import { clampPermission, stripProtectedAdditions } from "@/core/timerRules";
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { getPadlockSettings, playerLockGroups } from "./registry";

type ListKey = "BlackList" | "GhostList";
const LIST_KEYS: readonly ListKey[] = ["BlackList", "GhostList"];
const PERMISSION_KEYS = ["ItemPermission", "AllowedInteractions"] as const;

const isStrict = () => modStorage.padlock.strict === true;
const isPermanent = () => modStorage.padlock.strictPermanent === true;
const wardrobeLocked = () => isStrict() && playerLockGroups().length > 0;

/** Last item permission level accepted for the account (strict mode never goes above it). */
let permissionFloor: number | null = null;
/** Black and ghost lists as last sent, to tell who is being added. */
const knownLists: Record<ListKey, number[]> = { BlackList: [], GhostList: [] };

/** The BC owner, and who put on or holds by number a key to a padlock the player wears. */
function protectedMembers(): Set<number> {
    const members = new Set<number>();
    const owner = Player.Ownership?.MemberNumber;
    if (typeof owner === "number") members.add(owner);
    for (const group of playerLockGroups()) {
        const settings = getPadlockSettings(Player, group);
        if (!settings) continue;
        members.add(settings.owner);
        for (const member of settings.memberNumbers ?? []) members.add(member);
    }
    members.delete(Player.MemberNumber);
    return members;
}

function guardPermission(data: Record<string, unknown>): void {
    let requested: number | null = null;
    for (const key of PERMISSION_KEYS) if (typeof data[key] === "number") requested = data[key] as number;
    if (requested === null) return;
    const { level, refused } = clampPermission(requested, permissionFloor ?? requested, isStrict());
    permissionFloor = level;
    if (!refused) return;
    for (const key of PERMISSION_KEYS) if (key in data) data[key] = level;
    Player.AllowedInteractions = level as typeof Player.AllowedInteractions;
    toasts.warning({ message: t("strict_rules.permission_kept"), duration: 6000 });
}

function guardLists(data: Record<string, unknown>): void {
    for (const key of LIST_KEYS) {
        const list = data[key];
        if (!Array.isArray(list)) continue;
        if (isStrict()) {
            const { list: kept, removed } = stripProtectedAdditions(list as number[], knownLists[key], protectedMembers());
            if (removed.length > 0) {
                data[key] = kept;
                Player[key].splice(0, Player[key].length, ...kept);
                toasts.warning({ message: t("strict_rules.list_refused", { members: removed.join(", ") }), duration: 6000 });
            }
        }
        knownLists[key] = [...(data[key] as number[])];
    }
}

/** Shown when the wearer tries to break their ownership in permanent strict mode. */
function refuseBreak(): void {
    toasts.error({ message: t("strict_rules.ownership_locked"), duration: 6000 });
}

function refuseWardrobe(): void {
    toasts.error({ message: t("strict_rules.wardrobe_locked"), duration: 5000 });
}

export function registerStrictRules(): void {
    permissionFloor = typeof Player.AllowedInteractions === "number" ? Player.AllowedInteractions : null;
    for (const key of LIST_KEYS) knownLists[key] = [...(Player[key] ?? [])];

    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, unknown];
        if (typeof data !== "object" || data === null) return next(args);
        const payload = data as Record<string, unknown>;
        if (command === "AccountUpdate") {
            guardPermission(payload);
            guardLists(payload);
        } else if (command === "AccountOwnership" && payload.Action === "Break" && isPermanent()) {
            return refuseBreak();
        }
        return next(args);
    });

    // Black / ghost list buttons and commands: refuse before BC changes anything.
    hookOptional("ChatRoomListUpdate", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [list, adding, memberNumber] = args as [number[], boolean, number];
        if (isStrict() && adding && (list === Player.BlackList || list === Player.GhostList) &&
            protectedMembers().has(memberNumber)) {
            toasts.warning({ message: t("strict_rules.list_refused", { members: String(memberNumber) }), duration: 6000 });
            return;
        }
        return next(args);
    });

    // Permanent strict mode: no breaking the ownership from the wearer's side.
    for (const fn of ["ManagementCanReleaseFromOwnerFirst", "ManagementCanReleaseFromOwner", "ManagementCanBreakTrialOnline"]) {
        hookOptional(fn, HookPriority.OVERRIDE_BEHAVIOR, (args, next) => (isPermanent() ? false : next(args)));
    }
    for (const fn of ["ManagementReleaseFromOwner", "ManagementBreakOnlineOwnership"]) {
        hookOptional(fn, HookPriority.OVERRIDE_BEHAVIOR, (args, next) => (isPermanent() ? refuseBreak() : next(args)));
    }
    hookOptional("CharacterClearOwnership", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [C, push = true] = args as [Character | undefined, boolean | undefined];
        // push === false: the server tells us the owner released the player, which stays possible.
        if (C?.IsPlayer() && push !== false && isPermanent() && C.IsOwned()) return refuseBreak();
        return next(args);
    });

    // Strict mode with a padlock worn: no changing one's own outfit.
    for (const fn of ["ChatRoomAppearanceLoadCharacter", "CharacterAppearanceLoadCharacter"]) {
        hookOptional(fn, HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
            if (args[0] === Player && wardrobeLocked()) return refuseWardrobe();
            return next(args);
        });
    }
    hookOptional("CharacterAppearancePaste", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if (args[0] === Player && wardrobeLocked()) return refuseWardrobe();
        return next(args);
    });
}
