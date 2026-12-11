import { INSPECT_SCREEN_NAME, MOD_NAME, TIMING } from "@/config";
import { BASE_LOCKS } from "@/core/roles";
import { PadlockEditorScreen } from "@/ui/screens/PadlockEditorScreen";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { getPadlockSettings, isUltimatePadlock } from "./registry";
import { sendPutPadlock } from "./network";
import { markRemoteLocks } from "./integration";
import { logger } from "@/sdk/log";
import { t } from "@/i18n";
import { sendLocal } from "@/sdk/messaging";
import { waitFor } from "@/sdk/async";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/screen";
import { openRemoteItems, remoteControlState } from "@/features/remoteControl/state";
import { openPadlockDraft } from "@/features/remoteControl/drafts";

type Group = AssetGroupItemName;

function waitForSettings(target: Character, group: Group, timeoutMs: number): Promise<boolean> {
    return waitFor(() => !!getPadlockSettings(target, group), { timeoutMs, intervalMs: 100 });
}

export function returnFromInspectScreen(): void {
    const group = remoteControlState.inspecting;
    const target = remoteControlState.target;
    remoteControlState.inspecting = null;
    // During /rdress: back to the item menu where the padlock was.
    if (group && target && remoteControlState.interacting && ChatRoomData !== null) {
        void CommonSetScreen("Online", "ChatRoom").then(() => openRemoteItems(target, group));
        return;
    }
    if (ChatRoomData !== null) void CommonSetScreen("Online", "ChatRoom");
    else void CommonSetScreen("Room", "MainHall");
}

let opening = false;

/** Uses the focused group of `CurrentCharacter`. */
export async function inspectPadlock(): Promise<void> {
    const target = CurrentCharacter;
    const focusGroup = target?.FocusGroup;
    if (opening || !target || !focusGroup) return;
    const group = focusGroup.Name as Group;
    opening = true;
    const remote = remoteControlState.interacting && target === remoteControlState.target;
    try {
        let found = !!getPadlockSettings(target, group);
        // Placed during this /rdress: the wearer knows it only once the changes are sent.
        // In the same room its settings follow them; from another room nothing would carry them.
        if (!found && remote) {
            const inRoom = ChatRoomCharacter?.some((c) => c.MemberNumber === target.MemberNumber) ?? false;
            if (!inRoom || !openPadlockDraft(target, group)) {
                sendLocal(t("remote.inspect_after_send"));
                return;
            }
            found = true;
        }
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
            sendLocal(`${MOD_NAME}: ${t("common.no_answer")}`);
            DialogLeave();
            return;
        }
        markRemoteLocks(target);
        if (remote) remoteControlState.inspecting = group;
        await CommonSetScreen("Character", INSPECT_SCREEN_NAME as ModuleScreens["Character"]);
        DialogLeave();
    } finally {
        opening = false;
    }
}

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
    // Leaving by any BC route must not leave our widgets behind.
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

    // Fallback for BC's base-lock screen; since R134 `...DrawHook` is captured by reference, so hook `...Draw`.
    for (const lock of BASE_LOCKS) {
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
