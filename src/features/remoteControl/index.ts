/** `/rdress`: allowed players edit the wearer's appearance from any room, over BC beeps. */
import { isEqual } from "lodash-es";
import { MOD_KEY, MOD_NAME, MOD_VERSION } from "@/config";
import { buildPublicSnapshot, sanitizeRemoteStorage } from "@/core/snapshot";
import { loadRemoteBundle } from "@/features/padlock/enforcement";
import { serverSync } from "@/features/padlock/guards";
import { canRemoteConnect } from "@/core/roles";
import { relationshipWithPlayer } from "@/features/padlock/relations";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { announce, repeated } from "@/features/padlock/announce";
import { sanitizeMemberNumbers } from "@/core/updates";
import { afterRemoteChange, beforeRemoteChange, canUndoRemoteChange, undoRemoteChange, type RemoteChange } from "./undo";
import { changedGroups, withGroupsFrom } from "@/core/items";

const isBundleEntry = (entry: unknown): entry is ItemBundle =>
    typeof entry === "object" && entry !== null && typeof (entry as ItemBundle).Group === "string";

/** Any difference counts, difficulty included: these slots are applied as sent. */
function differingGroups(before: AppearanceBundle, after: AppearanceBundle): string[] {
    const slot = (items: AppearanceBundle, group: string) => items.find((item) => item.Group === group);
    const groups = new Set([...before, ...after].map((item) => item.Group));
    return [...groups].filter((group) => !isEqual(slot(before, group), slot(after, group)));
}
import { playerOutfitLockedFor } from "@/features/padlock/registry";
import { modStorage } from "@/storage";
import { hook, HookPriority } from "@/utils/hooks";
import { openRemoteItems, remoteControlState } from "./state";
import { applyRemotePadlockChanges, registerPadlockChangeRequests, takePadlockChanges } from "./padlockChanges";
import { registerRemoteLock } from "./ownerLock";
import { logger } from "@/sdk/log";
import { showModal } from "@/sdk/ui/modal";
import { toasts } from "@/sdk/ui/toasts";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request, sendLocal, type RequestSender } from "@/sdk/messaging";
import { noteOpened, noteOwnAction } from "@/features/padlock/receipts";

const REQUEST = {
    connect: "remoteControlConnect",
    update: "remoteControlUpdate"
} as const;

/** Each may submit one appearance update. */
const activeControllers = new Set<number>();

export function canControlPlayer(memberNumber: number): boolean {
    if (!modStorage.remoteControl.enabled) return false;
    if (sanitizeMemberNumbers(modStorage.remoteControl.memberNumbers).includes(memberNumber)) return true;
    return canRemoteConnect(modStorage.remoteControl.connectMinimumRole, relationshipWithPlayer(memberNumber));
}

const CONNECT_LIMIT = 3;
const CONNECT_WINDOW_MS = 60_000;
const connectAttempts = new Map<number, number[]>();

function tooManyAttempts(memberNumber: number): boolean {
    const now = Date.now();
    const recent = (connectAttempts.get(memberNumber) ?? []).filter((at) => now - at < CONNECT_WINDOW_MS);
    recent.push(now);
    connectAttempts.set(memberNumber, recent);
    return recent.length > CONNECT_LIMIT;
}

/** The name comes from the network: never set it as HTML. */
function noteFrom(sender: RequestSender, text: string): HTMLElement {
    const note = document.createElement("span");
    const who = document.createElement("b");
    who.textContent = `${sender.name} (${sender.memberNumber})`;
    note.append(who, ` ${text}`);
    return note;
}

function undoButton(change: RemoteChange): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "up-button up-button--primary up-local__action";
    button.textContent = t("remote.undo");
    button.addEventListener("click", () => {
        button.disabled = true;
        undoRemoteChange(change);
    }, { once: true });
    return button;
}

const REJECT_REASONS = ["role", "outfit", "room", "rate"] as const;
type RejectReason = (typeof REJECT_REASONS)[number];

interface ConnectResponse {
    rejectReason?: RejectReason | string
    bundle?: ServerAccountDataSynced
    /** The wearer's public mod data: the controller needs it to offer the Divine Padlock. */
    storage?: unknown
    /** Takes padlock changes with the outfit. */
    padlocks?: boolean
    /** Also takes syncs and answers log requests. */
    padlockSync?: boolean
}

function rejectMessage(reason: string): string {
    return (REJECT_REASONS as readonly string[]).includes(reason) ? t(`remote.reject.${reason}`) : reason;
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
        if (tooManyAttempts(controller)) return { rejectReason: "rate" };
        if (!canControlPlayer(controller)) return { rejectReason: "role" };
        if (playerOutfitLockedFor(controller)) return { rejectReason: "outfit" };
        if (!ServerPlayerIsInChatRoom()) return { rejectReason: "room" };
        activeControllers.add(controller);
        sendLocal(noteFrom(sender, t("remote.connected_to_you")));
        return { bundle: buildPlayerBundle(controller), storage: buildPublicSnapshot(modStorage, MOD_VERSION), padlocks: true, padlockSync: true };
    });

    onRequest<{ bundle?: AppearanceBundle; groups?: unknown; mode?: unknown; padlocks?: unknown; padlockSyncs?: unknown }>(REQUEST.update, null, async (data, sender) => {
        const controller = sender.memberNumber;
        if (!canControlPlayer(controller) || playerOutfitLockedFor(controller) || !activeControllers.has(controller) || !Array.isArray(data?.bundle) || !ServerPlayerIsInChatRoom()) {
            return { wasChanged: false };
        }
        activeControllers.delete(controller);
        const before = beforeRemoteChange();
        // Only the slots the controller changed: changes made by others meanwhile stay.
        const groups = Array.isArray(data.groups) ? data.groups.filter((group): group is string => typeof group === "string") : null;
        const bundle = groups ? withGroupsFrom(ServerAppearanceBundle(Player.Appearance), data.bundle.filter(isBundleEntry), groups) : data.bundle;
        loadRemoteBundle(bundle, controller);
        const restraints = data.mode === "items";
        const change = afterRemoteChange(before, restraints);
        const by = findCharacter(controller);
        const name = by ? nickname(by) : sender.name;
        if (change) {
            ChatRoomCharacterUpdate(Player);
            logPadlockEvent({ kind: "remote_changed", by: controller });
            const note = noteFrom(sender, t(restraints ? "remote.changed_your_restraints" : "remote.changed_your_look"));
            if (canUndoRemoteChange(change)) note.append(" ", undoButton(change));
            sendLocal(note);
            if (modStorage.remoteControl.notifyOthers ?? true) {
                const text = t(restraints ? "room.restraint_changes" : "room.look_changes", { name, target: nickname(Player) });
                announce(restraints ? "remote:restraints" : "remote", (times) => text + repeated(times));
            }
        }
        // After the outfit: padlocks put on in this session exist by now.
        const padlocksChanged = await applyRemotePadlockChanges(data.padlocks, data.padlockSyncs, controller, name);
        if (!change && !padlocksChanged) return { wasChanged: false, unchanged: true };
        return { wasChanged: true };
    });
}

type RemoteMode = "items" | "wardrobe";

function chooseMode(name: string): Promise<RemoteMode | null> {
    return new Promise((resolve) => {
        showModal({
            title: name,
            body: [t("remote.choose", { name })],
            closeButton: true,
            wideButtons: true,
            buttons: [
                { text: t("remote.restraints"), variant: "secondary", onClick: () => resolve("items") },
                { text: t("remote.wardrobe"), onClick: () => resolve("wardrobe") }
            ],
            onDismiss: () => resolve(null)
        });
    });
}

/** Accepting sends the outfit; cancelling sends nothing. */
function openWardrobe(character: Character): void {
    CharacterAppearanceLoadCharacter(character, (accepted) => {
        void (async () => {
            await CommonSetScreen("Online", "ChatRoom");
            if (accepted) await submitRemoteChanges(character);
            else stopInteracting();
        })();
    });
}

function stopInteracting(): void {
    takePadlockChanges(remoteControlState.target);
    remoteControlState.interacting = false;
    remoteControlState.target = null;
    remoteControlState.opened = [];
    remoteControlState.restraints = false;
    remoteControlState.padlockChanges = false;
    remoteControlState.padlockSync = false;
}

async function submitRemoteChanges(target: Character): Promise<void> {
    const padlocks = takePadlockChanges(target);
    const bundle = ServerAppearanceBundle(target.Appearance);
    if (!padlocks && changedGroups(remoteControlState.opened, bundle).length === 0) {
        stopInteracting();
        if (CurrentCharacter) DialogLeave();
        return;
    }
    remoteControlState.sendingUpdate = true;
    const opened = remoteControlState.opened;
    const toastId = toasts.spinner({ title: t("remote.updating"), message: t("remote.member_number", { number: target.MemberNumber! }) });
    let applied = false;
    let unchanged = false;
    try {
        noteOwnAction(target.MemberNumber, true);
        noteOpened(target, bundle);
        const response = await request<{ wasChanged?: boolean; unchanged?: boolean }>(REQUEST.update, {
            transport: "beep",
            data: { bundle, groups: differingGroups(remoteControlState.opened, bundle), mode: remoteControlState.restraints ? "items" : "wardrobe", padlocks: padlocks?.changes, padlockSyncs: padlocks?.syncs },
            target: target.MemberNumber!,
            // Combinations are checked with a slow hash.
            timeoutMs: padlocks ? 30_000 : undefined
        });
        applied = response.ok && response.data?.wasChanged === true;
        unchanged = response.ok && response.data?.unchanged === true;
    } catch (error) {
        logger.error("Failed to send remote control update:", error);
    } finally {
        toasts.dismiss(toastId);
        stopInteracting();
        remoteControlState.sendingUpdate = false;
        if (CurrentCharacter) DialogLeave();
        // Nothing applied: no sync will come, so drop what was only changed here.
        if (!applied) showAsOpened(target, opened);
    }
    if (unchanged) return;
    if (applied) toasts.success({ message: t("remote.applied"), duration: 5000 });
    else toasts.error({ message: t("remote.not_applied"), duration: 5000 });
}

/** A target in the room shows the outfit it had when the session opened. */
function showAsOpened(target: Character, opened: AppearanceBundle): void {
    if (!ChatRoomCharacter?.some((c) => c === target)) return;
    serverSync.run(() => ServerAppearanceLoadFromBundle(target, target.AssetFamily, opened, target.MemberNumber));
    CharacterRefresh(target, false);
}

function registerDialogHooks(): void {
    hook("DialogMenuButtonBuild", HookPriority.ADD_BEHAVIOR, (args, next) => {
        next(args);
        if (remoteControlState.interacting && Array.isArray(DialogMenuButton)) {
            DialogMenuButton = DialogMenuButton.filter((button) => button !== "Activity");
        }
    });

    hook("DialogLeave", HookPriority.ADD_BEHAVIOR, (args, next) => {
        // Opening the padlock settings really leaves the dialog: it comes back on return.
        if (!remoteControlState.interacting || remoteControlState.inspecting) return next(args);
        if (!remoteControlState.restraints) return DialogLeaveFocusItem();
        // In a room BC leaves the dialog after each action (lock, unlock, swap, extended item, struggle):
        // back to the refreshed item list instead, the session stays open.
        for (let i = 0; i < 3 && (DialogFocusItem || DialogTightenLoosenItem); i++) DialogLeaveFocusItem(false);
        if (StruggleMinigameIsRunning()) StruggleMinigameStop();
        DialogChangeMode("items");
    });

    hook("DialogMenuBack", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const target = CurrentCharacter;
        // Inside an extended item screen, "back" only closes that screen.
        if (!remoteControlState.interacting || !target || DialogFocusItem) return next(args);
        if (!remoteControlState.sendingUpdate) void submitRemoteChanges(target);
    });

    // The wearer's mod announces the change: BC's own action lines never go out, before any other mod sees them.
    hook("ChatRoomPublishAction", HookPriority.TOP, (args, next) => {
        if (remoteControlState.interacting) return false;
        return next(args);
    });

    hook("ChatRoomPublishCustomAction", HookPriority.TOP, (args, next) => {
        if (!remoteControlState.interacting) return next(args);
        if (args[1]) DialogLeave();
    });

    // In the same room BC would apply each change itself: everything goes through the wearer's mod instead.
    hook("ServerSend", HookPriority.TOP, (args, next) => {
        if (!remoteControlState.interacting) return next(args);
        const [command, data] = args as [string, Record<string, unknown> | undefined];
        if (command === "ChatRoomChat" && data?.Type === "Action") return;
        const target = remoteControlState.target;
        if (target && !target.IsPlayer()) {
            if (command === "ChatRoomCharacterItemUpdate" && data?.Target === target.MemberNumber) return;
            if (command === "ChatRoomCharacterUpdate" && data?.ID === target.CharacterID) return;
        }
        return next(args);
    });

    // The canvases' opacity only matters while building: reset it then, not every frame.
    hook("CharacterAppearanceBuildCanvas", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const [C] = args;
        if (remoteControlState.interacting && C && C === remoteControlState.target) makeOpaque(C);
        return next(args);
    });
}

/** A remote character can be left translucent. */
function makeOpaque(C: Character): void {
    for (const canvas of [C.Canvas, C.CanvasBlink]) {
        const ctx = canvas?.getContext("2d");
        if (ctx) ctx.globalAlpha = 1;
    }
}

async function connect(targetNumber: number): Promise<void> {
    if (targetNumber === Player.MemberNumber) {
        toasts.error({ title: t("remote.invalid_target"), message: t("remote.self"), duration: 4000 });
        return;
    }
    const toastId = toasts.spinner({ title: t("remote.connecting"), message: t("remote.member_number", { number: targetNumber }) });
    const response = await request<ConnectResponse>(REQUEST.connect, { transport: "beep", target: targetNumber });
    toasts.dismiss(toastId);

    if (!response.ok || typeof response.data !== "object" || response.data === null) {
        toasts.error({
            title: t("remote.not_established"),
            message: t("remote.offline", { name: MOD_NAME }),
            duration: 6000
        });
        return;
    }
    if (response.data.rejectReason) {
        toasts.error({ title: t("remote.rejected"), message: rejectMessage(String(response.data.rejectReason)), duration: 6000 });
        return;
    }
    const bundle = response.data.bundle;
    if (!bundle || !ServerPlayerIsInChatRoom()) return;
    const mode = await chooseMode(bundle.Nickname || bundle.Name || `#${targetNumber}`);
    if (!mode || !ServerPlayerIsInChatRoom()) return;
    if (CurrentScreen !== "ChatRoom") await CommonSetScreen("Online", "ChatRoom");

    try {
        const character = CharacterLoadOnline({
            ...bundle,
            ID: safeCharacterId(targetNumber, (bundle as { ID?: unknown }).ID),
            MemberNumber: bundle.MemberNumber ?? targetNumber,
            AssetFamily: bundle.AssetFamily ?? "Female3DCG",
            Appearance: Array.isArray(bundle.Appearance) ? bundle.Appearance : []
        } as ServerAccountDataSynced, targetNumber);
        takePadlockChanges(null);
        const storage = sanitizeRemoteStorage(response.data.storage);
        if (storage) character.UltimatePadlock = storage;
        remoteControlState.interacting = true;
        remoteControlState.padlockChanges = response.data.padlocks === true;
        remoteControlState.padlockSync = response.data.padlockSync === true;
        remoteControlState.target = character;
        remoteControlState.opened = ServerAppearanceBundle(character.Appearance);
        remoteControlState.restraints = mode === "items";
        character.AllowItem = true;
        if (mode === "items") openRemoteItems(character);
        else openWardrobe(character);
    } catch (error) {
        remoteControlState.interacting = false;
        remoteControlState.target = null;
        logger.error("Failed to open the remote character dialog:", error);
        toasts.error({
            title: t("remote.failed"),
            message: t("remote.failed_menu"),
            duration: 6000
        });
    }
}

export function loadRemoteControl(): void {
    registerRequestHandlers();
    registerPadlockChangeRequests((member) => activeControllers.has(member));
    registerDialogHooks();
    registerRemoteLock();
    CommandCombine({
        Tag: "rdress",
        get Description() {
            return t("remote.command_description", { name: MOD_NAME });
        },
        Action: (_text: string, _message: string, args: string[]) => {
            const targetNumber = Number.parseInt(args[0] ?? "", 10);
            if (!Number.isSafeInteger(targetNumber) || targetNumber <= 0) {
                sendLocal(t("remote.usage"));
                return;
            }
            void connect(targetNumber);
        }
    });
}
