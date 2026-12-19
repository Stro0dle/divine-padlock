import { INSPECT_SCREEN_NAME, MOD_NAME, TIMING } from "@/config";
import { BASE_LOCKS } from "@/core/roles";
import { PadlockEditorScreen } from "@/ui/screens/padlockEditor/PadlockEditorScreen";
import { hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { getPadlockSettings, isUltimatePadlock } from "../registry";
import { sendPutPadlock } from "../network/network";
import { markRemoteLocks } from "./integration";
import { logger } from "@/sdk/log";
import { t } from "@/i18n";
import { sendLocal } from "@/sdk/messaging";
import { waitFor } from "@/sdk/async";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/host";
import { openRemoteItems, remoteControlState } from "@/features/remoteControl/state";
import { openPadlockDraft } from "@/features/remoteControl/padlockChanges";

type Group = AssetGroupItemName;

function waitForSettings(target: Character, group: Group, timeoutMs: number): Promise<boolean> {
    return waitFor(() => !!getPadlockSettings(target, group), { timeoutMs, intervalMs: 100 });
}

export function returnFromInspectScreen(): void {
    const group = remoteControlState.inspecting;
    const target = remoteControlState.target;
    remoteControlState.inspecting = null;
    if (group && target && remoteControlState.interacting && ChatRoomData !== null) {
        void CommonSetScreen("Online", "ChatRoom").then(() => openRemoteItems(target, group));
        return;
    }
    if (ChatRoomData !== null) void CommonSetScreen("Online", "ChatRoom");
    else void CommonSetScreen("Room", "MainHall");
}

let opening = false;

async function inspectPadlock(): Promise<void> {
    const target = CharacterGetCurrent();
    const focusGroup = target?.FocusGroup;
    if (opening || !target || !focusGroup) return;
    const group = focusGroup.Name as Group;
    opening = true;
    const remote = remoteControlState.interacting && target === remoteControlState.target;
    try {
        let found = !!getPadlockSettings(target, group);
        if (!found && remote) {
            if (!openPadlockDraft(target, group)) {
                sendLocal(t("remote.inspect_after_send"));
                return;
            }
            found = true;
        }
        if (!found && !target.IsPlayer() && target.UltimatePadlock) {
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

function opensInspectScreen(item: Item | null | undefined, target: Character | null | undefined): boolean {
    return !!item && !!target && isUltimatePadlock(item, target) && (target.IsPlayer() || !!target.UltimatePadlock);
}

export function registerInspectScreen(): void {
    const screen = window as unknown as Record<string, unknown>;
    screen[`${INSPECT_SCREEN_NAME}Background`] = "Sheet";
    screen[`${INSPECT_SCREEN_NAME}Load`] = () => {
        const target = CharacterGetCurrent();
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
    screen[`${INSPECT_SCREEN_NAME}Unload`] = () => closeScreens();

    ServerPlayerChatRoom.register({
        screen: INSPECT_SCREEN_NAME as ScreenName,
        callback: () => currentScreen() instanceof PadlockEditorScreen
    });

    hook("TextLoad", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if ((CurrentScreen as string) === INSPECT_SCREEN_NAME) return undefined as never;
        return next(args);
    });

    hook("DialogExtendItem", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [, sourceItem] = args;
        if (opensInspectScreen(sourceItem, CharacterGetCurrent())) {
            void inspectPadlock();
            return;
        }
        return next(args);
    });

    // Since R134 `...DrawHook` is captured by reference, so hook `...Draw`.
    for (const lock of BASE_LOCKS) {
        hookOptional(`InventoryItemMisc${lock}Draw`, HookPriority.ADD_BEHAVIOR, (args, next) => {
            const C = CharacterGetCurrent();
            const item = C?.FocusGroup ? InventoryGet(C, C.FocusGroup.Name) : null;
            if (opensInspectScreen(item, C)) {
                void inspectPadlock();
                return;
            }
            return next(args);
        });
    }
}
