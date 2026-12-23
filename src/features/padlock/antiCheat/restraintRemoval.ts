import { createScopeFlag, hookOptional, HookPriority } from "@/sdk/hooks";
import { isExternalContext } from "../guards";
import { block, ownerRuleMessage, refuseForPadlock } from "./protection";
import { selfRemovalBlocked } from "./senseGuards";

const SCREENS: readonly string[] = ["MainHall", "ChatSearch"];

const allowedRemoval = createScopeFlag();

export function keepsRestraints(target: Character): boolean {
    return target.IsPlayer() && isExternalContext() && !allowedRemoval.active && !ownerRuleMessage.active &&
        (ServerPlayerIsInChatRoom() || SCREENS.includes(CurrentScreen)) && selfRemovalBlocked();
}

export function swapsRestraint(target: Character, group: AssetGroupName, assetName: string): boolean {
    const worn = InventoryGet(target, group);
    return !!worn?.Asset.IsRestraint && worn.Asset.Name !== assetName && keepsRestraints(target);
}

function registerStruggleRefusal(): void {
    for (const fn of ["DialogStruggleStart", "StruggleMinigameStart"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => {
            const [target, action, worn, added] = args as [Character, string, Item | null, DialogInventoryItem | null];
            if (action === "LockPick" || added?.Asset.IsLock || !worn?.Asset.IsRestraint || !keepsRestraints(target)) return next(args);
            return refuseForPadlock();
        });
    }
    hookOptional("StruggleChatRoomStart", HookPriority.TOP, (args, next) =>
        (args[0] as Item).Asset.IsRestraint && keepsRestraints(Player) ? refuseForPadlock() : next(args));
}

function registerSwapGuards(): void {
    // BC removes the worn item before putting the new one on: a refused removal there would leave both.
    hookOptional("CharacterAppearanceSetItem", HookPriority.TOP, (args, next) => {
        const [target, group, asset] = args as [Character, AssetGroupName, Asset | null];
        if (!asset) return next(args);
        if (swapsRestraint(target, group, asset.Name)) {
            block("replace restraint", target, false);
            return InventoryGet(target, group);
        }
        return allowedRemoval.run(() => next(args));
    });
    hookOptional("InventoryWearItems", HookPriority.TOP, (args, next) => {
        const [target, added, ...rest] = args as [Character, Item | readonly Item[], ...unknown[]];
        const items = [added].flat() as Item[];
        const kept = items.filter((item) => !item?.Asset || !swapsRestraint(target, item.Asset.Group.Name, item.Asset.Name));
        if (kept.length < items.length) block("replace restraint", target, false);
        return allowedRemoval.run(() => next([target, kept, ...rest]));
    });
}

// "Player.Appearance = ..." and outfit loads end here.
function registerAppearanceGuard(): void {
    hookOptional("InventoryReplaceAppearance", HookPriority.TOP, (args, next) => {
        const [target, items, ...rest] = args as [Character, readonly Item[], ...unknown[]];
        if (!keepsRestraints(target)) return next(args);
        const lost = target.Appearance.filter((worn) => worn.Asset.IsRestraint && !items.some((item) => item.Asset === worn.Asset));
        if (lost.length === 0) return next(args);
        block("outfit/appearance override", target, false);
        const others = items.filter((item) => !lost.some((worn) => worn.Asset.Group === item.Asset.Group));
        return next([target, [...others, ...lost], ...rest]);
    });
}

export function registerRestraintRemovalGuards(): void {
    registerStruggleRefusal();
    registerSwapGuards();
    registerAppearanceGuard();
    hookOptional("TimerInventoryRemove", HookPriority.TOP, (args, next) => allowedRemoval.run(() => next(args)));
}
