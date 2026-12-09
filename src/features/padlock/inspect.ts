/**
 * The custom "inspect padlock" screen, opened when clicking a Divine Lockpadlock.
 */
import { INSPECT_SCREEN_NAME, MOD_NAME, TIMING } from "@/config";
import { PadlockEditorScreen } from "@/ui/screens/PadlockEditorScreen";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { getPadlockSettings, isUltimatePadlock } from "./registry";
import { sendPutPadlock } from "./network";
import { markRemoteLocks } from "./integration";
import { logger } from "@/sdk/log";
import { sendLocal } from "@/sdk/messaging";
import { waitFor } from "@/sdk/async";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/screen";

type Group = AssetGroupItemName;

function waitForSettings(target: Character, group: Group, timeoutMs: number): Promise<boolean> {
    return waitFor(() => !!getPadlockSettings(target, group), { timeoutMs, intervalMs: 100 });
}

export function returnFromInspectScreen(): void {
    if (ChatRoomData !== null) void CommonSetScreen("Online", "ChatRoom");
    else void CommonSetScreen("Room", "MainHall");
}

let opening = false;

/** Opens the inspect screen for the focused padlock of `CurrentCharacter`. */
export async function inspectPadlock(): Promise<void> {
    const target = CurrentCharacter;
    const focusGroup = target?.FocusGroup;
    if (opening || !target || !focusGroup) return;
    const group = focusGroup.Name as Group;
    opening = true;
    try {
        let found = !!getPadlockSettings(target, group);
        if (!found && !target.IsPlayer() && target.UltimatePadlock) {
            // We just locked it ourselves: remind the wearer in case the first packet was lost.
            const item = InventoryGet(target, group);
            if (item && isUltimatePadlock(item, target) && item.Property?.LockMemberNumber === Player.MemberNumber) {
                sendPutPadlock(target, group);
            }
            found = await waitForSettings(target, group, TIMING.padlockDataTimeout);
        }
        if (!found) {
            logger.warn(`Padlock data missing for ${target.MemberNumber} on ${group}`);
            sendLocal(`${MOD_NAME}: this padlock's details did not arrive. You both need the latest ${MOD_NAME}, with padlocks allowed.`);
            DialogLeave();
            return;
        }
        markRemoteLocks(target);
        await CommonSetScreen("Character", INSPECT_SCREEN_NAME as ModuleScreens["Character"]);
        DialogLeave();
    } finally {
        opening = false;
    }
}

/** Whether `item` on `target` should open the Divine Lockpadlock screen instead of BC's lock screen. */
export function opensInspectScreen(item: Item | null | undefined, target: Character | null | undefined): boolean {
    return !!item && !!target && isUltimatePadlock(item, target) && (target.IsPlayer() || !!target.UltimatePadlock);
}

export function registerInspectScreen(): void {
    const screen = window as unknown as Record<string, unknown>;
    screen[`${INSPECT_SCREEN_NAME}Background`] = "Sheet";
    screen[`${INSPECT_SCREEN_NAME}Load`] = () => {
        const target = CurrentCharacter;
        const focusGroup = target?.FocusGroup;
        if (!target || !focusGroup || !getPadlockSettings(target, focusGroup.Name as Group)) {
            returnFromInspectScreen();
            return;
        }
        markRemoteLocks(target);
        openScreen(new PadlockEditorScreen({ mode: "inspect", group: focusGroup, target }));
    };
    screen[`${INSPECT_SCREEN_NAME}Run`] = () => currentScreen()?.run();
    screen[`${INSPECT_SCREEN_NAME}Click`] = () => currentScreen()?.click();
    screen[`${INSPECT_SCREEN_NAME}Resize`] = () => currentScreen()?.relayout();
    // BC leaving the screen by any route must not leave our widgets behind.
    screen[`${INSPECT_SCREEN_NAME}Unload`] = () => closeScreens();

    // Stay "in the room" for other players while inspecting.
    ServerPlayerChatRoom.register({
        screen: INSPECT_SCREEN_NAME as ScreenName,
        callback: () => currentScreen() instanceof PadlockEditorScreen
    });

    // The screen has no CSV text file.
    hook("TextLoad", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if ((CurrentScreen as string) === INSPECT_SCREEN_NAME) return undefined as never;
        return next(args);
    });

    // Clicking our padlock in the item menu opens the inspect screen.
    hook("DialogExtendItem", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [, sourceItem] = args;
        if (opensInspectScreen(sourceItem, CurrentCharacter)) {
            void inspectPadlock();
            return;
        }
        return next(args);
    });

    // Fallback when BC draws the base lock's extended screen directly. Since R134 the per-asset
    // `...DrawHook` globals are captured by reference, so the generated `...Draw` ones are hooked.
    for (const lock of ["OwnerPadlock", "LoversPadlock", "ExclusivePadlock"]) {
        hookOptional(`InventoryItemMisc${lock}Draw`, HookPriority.ADD_BEHAVIOR, (args, next) => {
            const C = CurrentCharacter;
            const item = C?.FocusGroup ? InventoryGet(C, C.FocusGroup.Name) : null;
            if (opensInspectScreen(item, C)) {
                void inspectPadlock();
                return;
            }
            return next(args);
        });
    }
}
