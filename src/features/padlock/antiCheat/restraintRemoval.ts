import { colorsEqual } from "@/core/items";
import { remoteControlState } from "@/features/remoteControl/state";
import { createScopeFlag, hookOptional, HookPriority } from "@/sdk/hooks";
import { hadRecentTrustedClick, isExternalContext } from "../guards";
import { block, ownerRuleMessage, refuseForPadlock } from "./protection";
import { clothesBlocked, isClothesGroup, selfRemovalBlocked } from "./senseGuards";

const SCREENS: readonly string[] = ["MainHall", "ChatSearch"];
const WARDROBE_SCREENS: readonly string[] = ["Appearance", "Wardrobe"];

const allowedRemoval = createScopeFlag();

export function keepsRestraints(target: Character): boolean {
    return target.IsPlayer() && isExternalContext() && !allowedRemoval.active && !ownerRuleMessage.active &&
        (ServerPlayerIsInChatRoom() || SCREENS.includes(CurrentScreen)) && selfRemovalBlocked();
}

export function swapsRestraint(target: Character, group: AssetGroupName, assetName: string): boolean {
    const worn = InventoryGet(target, group);
    return !!worn?.Asset.IsRestraint && worn.Asset.Name !== assetName && keepsRestraints(target);
}

// A wardrobe already open when the padlock goes on may be finished.
export function keepsClothes(target: Character): boolean {
    return target.IsPlayer() && isExternalContext() && !allowedRemoval.active && !ownerRuleMessage.active && !remoteControlState.interacting &&
        ServerPlayerIsInChatRoom() && !WARDROBE_SCREENS.includes(CurrentScreen) && hadRecentTrustedClick() && clothesBlocked();
}

const isClothes = (item: Item) => isClothesGroup(item.Asset.Group.Name);

function withWornClothes(target: Character, items: readonly Item[]): readonly Item[] {
    const worn = target.Appearance.filter(isClothes);
    const sent = items.filter(isClothes);
    const same = sent.length === worn.length && sent.every((item) => worn.some((other) => other.Asset === item.Asset && colorsEqual(other.Color, item.Color)));
    return same ? items : [...items.filter((item) => !isClothes(item)), ...worn];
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
        if (isClothesGroup(group) && keepsClothes(target)) {
            block("external wardrobe button", target, false);
            return InventoryGet(target, group);
        }
        return allowedRemoval.run(() => next(args));
    });
    hookOptional("InventoryWearItems", HookPriority.TOP, (args, next) => {
        const [target, added, ...rest] = args as [Character, Item | readonly Item[], ...unknown[]];
        const items = [added].flat() as Item[];
        const unswapped = items.filter((item) => !item?.Asset || !swapsRestraint(target, item.Asset.Group.Name, item.Asset.Name));
        const kept = keepsClothes(target) ? unswapped.filter((item) => !item?.Asset || !isClothes(item)) : unswapped;
        if (kept.length < items.length) block(unswapped.length < items.length ? "replace restraint" : "external wardrobe button", target, false);
        return allowedRemoval.run(() => next([target, kept, ...rest]));
    });
}

// "Player.Appearance = ..." and outfit loads end here. BC empties the appearance, then calls InventoryWearItems: that call must not be judged again.
function registerAppearanceGuard(): void {
    hookOptional("InventoryReplaceAppearance", HookPriority.TOP, (args, next) => {
        const [target, items, ...rest] = args as [Character, readonly Item[], ...unknown[]];
        const dressed = keepsClothes(target) ? withWornClothes(target, items) : items;
        const lost = keepsRestraints(target) ? target.Appearance.filter((worn) => worn.Asset.IsRestraint && !items.some((item) => item.Asset === worn.Asset)) : [];
        if (dressed === items && lost.length === 0) return allowedRemoval.run(() => next(args));
        block("outfit/appearance override", target, false);
        const others = dressed.filter((item) => !lost.some((worn) => worn.Asset.Group === item.Asset.Group));
        return allowedRemoval.run(() => next([target, [...others, ...lost], ...rest]));
    });
}

export function registerRestraintRemovalGuards(): void {
    registerStruggleRefusal();
    registerSwapGuards();
    registerAppearanceGuard();
    hookOptional("TimerInventoryRemove", HookPriority.TOP, (args, next) => allowedRemoval.run(() => next(args)));
}
