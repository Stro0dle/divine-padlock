/**
 * Remote control: allowed players can edit the wearer's appearance from anywhere with
 * `/connect <member number>`. Transport: BC beeps (works across rooms).
 */
import { MOD_KEY, MOD_NAME } from "@/config";
import { canRemoteConnect } from "@/core/roles";
import { relationshipWithPlayer } from "@/features/padlock/relations";
import { modStorage } from "@/storage";
import { hook, HookPriority } from "@/utils/hooks";
import { remoteControlState } from "./state";
import { logger } from "@/sdk/log";
import { toasts } from "@/sdk/ui/toasts";
import { nickname } from "@/sdk/characters";
import { onRequest, request, sendAction, sendLocal, type RequestSender } from "@/sdk/messaging";

const REQUEST = {
    connect: "remoteControlConnect",
    update: "remoteControlUpdate"
} as const;

/** Members currently allowed to submit one appearance update. */
const activeControllers = new Set<number>();

export function canControlPlayer(memberNumber: number): boolean {
    if (!modStorage.remoteControl.enabled) return false;
    return canRemoteConnect(modStorage.remoteControl.connectMinimumRole, relationshipWithPlayer(memberNumber));
}

/** "<b>Name (number)</b> text" as a chat-log node (the name comes from the network: never HTML). */
function noteFrom(sender: RequestSender, text: string): Node {
    const note = document.createElement("span");
    const who = document.createElement("b");
    who.textContent = `${sender.name} (${sender.memberNumber})`;
    note.append(who, ` ${text}`);
    return note;
}

interface ConnectResponse {
    rejectReason?: string
    bundle?: ServerAccountDataSynced
}

/** `CharacterLoadOnline` needs a non-empty ID; `Player.OnlineID` no longer exists since R134. */
function safeCharacterId(memberNumber: number, preferred?: unknown): string {
    if (typeof preferred === "string" && preferred.trim() !== "") return preferred;
    const roomCharacter = ChatRoomCharacter?.find((c) => c.MemberNumber === memberNumber);
    if (roomCharacter?.CharacterID) return roomCharacter.CharacterID;
    return `${MOD_KEY}_RC_${memberNumber}`;
}

function buildPlayerBundle(controller: number): ServerAccountDataSynced {
    const permissions = ServerPackItemPermissions(Player.PermissionItems);
    return {
        ID: safeCharacterId(Player.MemberNumber, Player.CharacterID),
        Name: Player.Name,
        ActivePose: Player.ActivePose,
        ArousalSettings: Player.ArousalSettings,
        AssetFamily: Player.AssetFamily,
        // Only reveal whether the controller themselves is black/whitelisted.
        BlackList: Player.BlackList.includes(controller) ? [controller] : [],
        WhiteList: Player.WhiteList.includes(controller) ? [controller] : [],
        BlockItems: permissions.BlockItems,
        LimitedItems: permissions.LimitedItems,
        Creation: Player.Creation,
        Description: Player.Description,
        Difficulty: Player.Difficulty,
        FavoriteItems: {},
        Game: {},
        Inventory: {},
        ItemPermission: Player.AllowedInteractions,
        AllowedInteractions: Player.AllowedInteractions,
        Lovership: Player.Lovership,
        LabelColor: Player.LabelColor,
        MemberNumber: Player.MemberNumber,
        Nickname: Player.Nickname,
        OnlineSharedSettings: Player.OnlineSharedSettings,
        Owner: Player.Owner,
        Ownership: Player.Ownership,
        Reputation: Player.Reputation,
        Title: Player.Title,
        Appearance: ServerAppearanceBundle(Player.Appearance)
    } as unknown as ServerAccountDataSynced;
}

function registerRequestHandlers(): void {
    onRequest(REQUEST.connect, null, (_data, sender): ConnectResponse => {
        const controller = sender.memberNumber;
        if (!canControlPlayer(controller)) return { rejectReason: "You don't meet the minimum role" };
        if (!ServerPlayerIsInChatRoom()) return { rejectReason: "Target player is not in a chat room right now" };
        activeControllers.add(controller);
        sendLocal(noteFrom(sender, "remotely connected to you."));
        return { bundle: buildPlayerBundle(controller) };
    });

    onRequest<{ bundle?: AppearanceBundle }>(REQUEST.update, null, (data, sender) => {
        const controller = sender.memberNumber;
        if (!canControlPlayer(controller) || !activeControllers.has(controller) || !Array.isArray(data?.bundle) || !ServerPlayerIsInChatRoom()) {
            return { wasChanged: false };
        }
        activeControllers.delete(controller);
        ServerAppearanceLoadFromBundle(Player, Player.AssetFamily, data.bundle, controller);
        ChatRoomCharacterUpdate(Player);
        sendLocal(noteFrom(sender, "remotely changed your appearance."));
        if (modStorage.remoteControl.notifyOthers ?? true) {
            sendAction(`${nickname(Player)}'s appearance was remotely changed`);
        }
        return { wasChanged: true };
    });
}

async function submitRemoteChanges(target: Character): Promise<void> {
    remoteControlState.sendingUpdate = true;
    const toastId = toasts.spinner({ title: "Updating appearance...", message: `Member number: ${target.MemberNumber}` });
    let applied = false;
    try {
        const response = await request<{ wasChanged?: boolean }>(REQUEST.update, {
            transport: "beep",
            data: { bundle: ServerAppearanceBundle(target.Appearance) },
            target: target.MemberNumber!
        });
        applied = response.ok && response.data?.wasChanged === true;
    } catch (error) {
        logger.error("Failed to send remote control update:", error);
    } finally {
        toasts.dismiss(toastId);
        remoteControlState.interacting = false;
        remoteControlState.sendingUpdate = false;
        DialogLeave();
    }
    if (applied) toasts.success({ message: "Your changes were applied", duration: 5000 });
    else toasts.error({ message: "Your changes weren't applied", duration: 5000 });
}

function registerDialogHooks(): void {
    hook("DialogMenuButtonBuild", HookPriority.ADD_BEHAVIOR, (args, next) => {
        next(args);
        if (remoteControlState.interacting && Array.isArray(DialogMenuButton)) {
            DialogMenuButton = DialogMenuButton.filter((button) => button !== "Activity");
        }
    });

    hook("DialogLeave", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (remoteControlState.interacting) return DialogLeaveFocusItem();
        return next(args);
    });

    hook("DialogMenuBack", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const target = CurrentCharacter;
        // Inside an extended item screen, "back" only closes that screen.
        if (!remoteControlState.interacting || !target || DialogFocusItem) return next(args);
        if (!remoteControlState.sendingUpdate) void submitRemoteChanges(target);
    });

    hook("DialogDraw", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        const C = CurrentCharacter;
        if (remoteControlState.interacting && C?.Canvas && C.CanvasBlink) {
            const ctx = C.Canvas.getContext("2d");
            const blinkCtx = C.CanvasBlink.getContext("2d");
            if (ctx && blinkCtx) {
                ctx.globalAlpha = 1;
                blinkCtx.globalAlpha = 1;
                CharacterAppearanceBuildCanvas(C);
            }
        }
        return result;
    });
}

async function connect(targetNumber: number): Promise<void> {
    if (targetNumber === Player.MemberNumber) {
        toasts.error({ title: "Invalid target", message: "You cannot remotely connect to yourself.", duration: 4000 });
        return;
    }
    const toastId = toasts.spinner({ title: "Connecting...", message: `Member number: ${targetNumber}` });
    const response = await request<ConnectResponse>(REQUEST.connect, { transport: "beep", target: targetNumber });
    toasts.dismiss(toastId);

    if (!response.ok || typeof response.data !== "object" || response.data === null) {
        toasts.error({
            title: "Connection was not established",
            message: `The target may be offline or not using ${MOD_NAME}.`,
            duration: 6000
        });
        return;
    }
    if (response.data.rejectReason) {
        toasts.error({ title: "Connection rejected", message: String(response.data.rejectReason), duration: 6000 });
        return;
    }
    const bundle = response.data.bundle;
    if (!bundle || !ServerPlayerIsInChatRoom()) return;
    if (CurrentScreen !== "ChatRoom") await CommonSetScreen("Online", "ChatRoom");

    try {
        const character = CharacterLoadOnline({
            ...bundle,
            ID: safeCharacterId(targetNumber, (bundle as { ID?: unknown }).ID),
            MemberNumber: bundle.MemberNumber ?? targetNumber,
            AssetFamily: bundle.AssetFamily ?? "Female3DCG",
            Appearance: Array.isArray(bundle.Appearance) ? bundle.Appearance : []
        } as ServerAccountDataSynced, targetNumber);
        remoteControlState.interacting = true;
        ChatRoomFocusCharacter(character);
        character.AllowItem = true;
        DialogChangeMode("items");
        DialogChangeFocusToGroup(character, "ItemArms");
    } catch (error) {
        remoteControlState.interacting = false;
        logger.error("Failed to open the remote character dialog:", error);
        toasts.error({
            title: "Remote control failed",
            message: "Could not open the target's menu. Check the browser console for details.",
            duration: 6000
        });
    }
}

export function loadRemoteControl(): void {
    registerRequestHandlers();
    registerDialogHooks();
    CommandCombine({
        Tag: "connect",
        Description: `<member number>: Remotely edit a player's appearance (${MOD_NAME} remote control)`,
        Action: (_text: string, _message: string, args: string[]) => {
            const targetNumber = Number.parseInt(args[0] ?? "", 10);
            if (!Number.isSafeInteger(targetNumber) || targetNumber <= 0) {
                sendLocal("Usage: /connect <member number>");
                return;
            }
            void connect(targetNumber);
        }
    });
}
