import { colorsEqual } from "@/core/items";
import { remoteControlState } from "@/features/remoteControl/state";
import { createScopeFlag, hookOptional, HookPriority } from "@/sdk/hooks";
import { hadRecentTrustedClick, isExternalContext } from "../guards";
import { slotHeld, slotLockedFor } from "../registry";
import { explainBlock, type ExplainedBlock } from "./explainBlock";
import { block, ownerRuleMessage } from "./protection";
import { clothesBlocked, isClothesGroup, selfRemovalBlocked } from "./senseGuards";

const SCREENS: readonly string[] = ["MainHall", "ChatSearch"];
const WARDROBE_SCREENS: readonly string[] = ["Appearance", "Wardrobe"];

const allowedRemoval = createScopeFlag();

const guardsSelf = (target: Character): boolean =>
    target.IsPlayer() && isExternalContext() && !allowedRemoval.active && !ownerRuleMessage.active &&
    (ServerPlayerIsInChatRoom() || SCREENS.includes(CurrentScreen));

export function removalBlockedBy(target: Character, item: Item | null | undefined): ExplainedBlock | null {
    if (!item?.Asset || !guardsSelf(target)) return null;
    if (item.Asset.IsRestraint && selfRemovalBlocked()) return "removal";
    return slotHeld(target, item.Asset.Group.Name) ? "slots" : null;
}

export function swapBlockedBy(target: Character, group: AssetGroupName, assetName: string): ExplainedBlock | null {
    const worn = InventoryGet(target, group);
    return worn && worn.Asset.Name !== assetName ? removalBlockedBy(target, worn) : null;
}

export function refuse(label: string, target: Character, reason: ExplainedBlock): void {
    block(label, target, false);
    explainBlock(reason);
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

function struggleBlockedBy(target: Character, item: Item | null): ExplainedBlock | null {
    if (target.IsPlayer() || !item) return removalBlockedBy(target, item);
    return slotLockedFor(Player, target, item.Asset.Group.Name) ? "slots" : null;
}

function registerStruggleRefusal(): void {
    for (const fn of ["DialogStruggleStart", "StruggleMinigameStart"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => {
            const [target, action, worn, added] = args as [Character, string, Item | null, DialogInventoryItem | null];
            const reason = action === "LockPick" || added?.Asset.IsLock ? null : struggleBlockedBy(target, worn);
            return reason ? explainBlock(reason, target) : next(args);
        });
    }
    hookOptional("StruggleChatRoomStart", HookPriority.TOP, (args, next) => {
        const reason = removalBlockedBy(Player, args[0] as Item);
        return reason ? explainBlock(reason) : next(args);
    });
}

function registerSwapGuards(): void {
    // BC removes the worn item before putting the new one on: a refused removal there would leave both.
    hookOptional("CharacterAppearanceSetItem", HookPriority.TOP, (args, next) => {
        const [target, group, asset] = args as [Character, AssetGroupName, Asset | null];
        if (!asset) return next(args);
        const reason = swapBlockedBy(target, group, asset.Name);
        if (reason) {
            refuse("replace restraint", target, reason);
            return InventoryGet(target, group);
        }
        if (isClothesGroup(group) && keepsClothes(target)) {
            refuse("external wardrobe button", target, "cloth");
            return InventoryGet(target, group);
        }
        return allowedRemoval.run(() => next(args));
    });
    hookOptional("InventoryWearItems", HookPriority.TOP, (args, next) => {
        const [target, added, ...rest] = args as [Character, Item | readonly Item[], ...unknown[]];
        const items = [added].flat() as Item[];
        const reasons = items.map((item) => (item?.Asset ? swapBlockedBy(target, item.Asset.Group.Name, item.Asset.Name) : null));
        const unswapped = items.filter((_, index) => !reasons[index]);
        const reason = reasons.find(Boolean);
        const kept = keepsClothes(target) ? unswapped.filter((item) => !item?.Asset || !isClothes(item)) : unswapped;
        if (kept.length < items.length) refuse(reason ? "replace restraint" : "external wardrobe button", target, reason ?? "cloth");
        return allowedRemoval.run(() => next([target, kept, ...rest]));
    });
}

// "Player.Appearance = ..." and outfit loads end here. BC empties the appearance, then calls InventoryWearItems: that call must not be judged again.
function registerAppearanceGuard(): void {
    hookOptional("InventoryReplaceAppearance", HookPriority.TOP, (args, next) => {
        const [target, items, ...rest] = args as [Character, readonly Item[], ...unknown[]];
        const dressed = keepsClothes(target) ? withWornClothes(target, items) : items;
        const lost = guardsSelf(target) ? target.Appearance.filter((worn) => !items.some((item) => item.Asset === worn.Asset) && removalBlockedBy(target, worn)) : [];
        if (dressed === items && lost.length === 0) return allowedRemoval.run(() => next(args));
        refuse("outfit/appearance override", target, (lost[0] && removalBlockedBy(target, lost[0])) ?? "cloth");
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
