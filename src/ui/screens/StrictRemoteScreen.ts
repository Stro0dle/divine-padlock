import { MOD_NAME } from "@/config";
import { strictMinimumEndsAt } from "@/core/strict";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { sendStrictRequest, strictOptions, type StrictAction, type StrictOptionLabel } from "@/features/padlock/strict/strict";
import { proposeCollarLock } from "@/features/padlock/strict/collarLock";
import { swapLocks, swappableLocks } from "@/features/padlock/integration/dlock";
import { readOwnerSetting, sendOwnerSetting, type OwnerSettingValue } from "@/features/padlock/strict/ownerSettings";
import type { OwnerSetting, StoredOwnerSetting } from "@/core/ownerSettings";
import { sendRemoteLockRequest } from "@/features/remoteControl/ownerLock";
import { interactionsPermission } from "@/core/interactions";
import { sendInteractionLevel } from "@/features/padlock/strict/interactionsLock";
import { sendSlots } from "@/features/padlock/strict/slotLock";
import { SlotPage } from "./SlotPage";
import { sendAntiSwitch } from "@/features/padlock/strict/antiDeaf";
import { relationshipBetween } from "@/features/padlock/relations";
import { antiDeafPermission, BLOCK_FLAGS, type BlockKind } from "@/core/antiDeaf";
import { knowsFeature, type SharedFeature } from "@/core/featureVersions";
import type { RemoteLockAction } from "@/core/remoteLock";
import type { ModStorage } from "@/core/types";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import { t } from "@/i18n";
import { findCharacter, memberName, nickname } from "@/sdk/characters";
import { el } from "@/sdk/ui/dom";
import { storageOf } from "@/storage";
import { formatDateTime, interactionLevels, memberLabel, roleLabel, strictLabel } from "@/ui/components/labels";
import { renderMemberNumbersEditor } from "@/ui/components/memberNumbersEditor";

const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);
const tr = (key: string) => t(`settings.remote_control.${key}`);
const onOff = (on: boolean) => t(on ? "common.on" : "common.off");
const lockedNote = (name: string) => t("settings.padlock.strict_status_locked", { name });

export class StrictRemoteScreen extends SlotPage {
    public constructor(private readonly member: number, private readonly back: () => void) {
        super();
    }

    private get target(): Character | null {
        return findCharacter(this.member) ?? null;
    }

    public get title(): string {
        return memberName(this.member);
    }

    protected override get subtitle(): string {
        return MOD_NAME;
    }

    protected override get brandImage(): string {
        return PADLOCK_IMAGE;
    }

    private signature(): string {
        const target = this.target;
        const storage = target ? storageOf(target) : undefined;
        if (!target || !storage) return "";
        const { strict, strictSince, strictBy, strictPermanent, strictLockedBy, allowStrictLock, remoteUndoOff, collarLockedTo } = storage.padlock;
        const { enabled: padlocksEnabled, putMinimumRole, settingsLockedBy, antiGarbleOff, antiGarbleRole, antiDeafOff, antiDeafRole, deafOocOff, bcxOff, bcxRole, itemRemovalOff, clothChangesOff, clothesRole, changesRole, slotLock, slotsRole, slotsMembers, hideFriends, hideFriendsRole, visibleFriends, interactionsLocked, interactionsRole, blockedBy } = storage.padlock;
        const { enabled, lockedBy, connectMinimumRole, notifyOthers } = storage.remoteControl;
        return JSON.stringify([storage.version, strict, strictSince, strictBy, strictPermanent, strictLockedBy, allowStrictLock, remoteUndoOff, collarLockedTo,
            padlocksEnabled, putMinimumRole, settingsLockedBy, antiGarbleOff, antiGarbleRole, antiDeafOff, antiDeafRole, deafOocOff, bcxOff, bcxRole, itemRemovalOff, clothChangesOff, clothesRole, changesRole, slotLock, slotsRole, slotsMembers, hideFriends, hideFriendsRole, visibleFriends, interactionsLocked, interactionsRole, blockedBy, enabled, lockedBy, connectMinimumRole, notifyOthers,
            target.IsOwnedByCharacter(Player), target.IsFullyOwned(), target.AllowedInteractions]);
    }

    protected override onLoad(): void {
        this.nav({
            initial: this.page,
            onSelect: (index) => {
                this.page = index;
            },
            items: [
                { label: t("settings.padlock.strict_title"), load: (page) => this.loadStrictPage(page) },
                { label: tr("name"), load: (page) => this.loadRemotePage(page) },
                { label: t("owner_settings.title"), load: (page) => this.loadSettingsPage(page) },
                { label: t("lock_slots.name"), load: (page) => this.loadSlotsPage(page), run: () => this.drawStage() }
            ]
        });
    }

    private page = 0;

    private watch(): { target: Character; storage: NonNullable<ReturnType<typeof storageOf>> } | null {
        const shown = this.signature();
        let seen: unknown = this.target ? storageOf(this.target) : undefined;
        let owned = this.target?.IsOwnedByCharacter(Player);
        let level = this.target?.AllowedInteractions;
        this.onRefresh(() => {
            const storage = this.target ? storageOf(this.target) : undefined;
            const nowOwned = this.target?.IsOwnedByCharacter(Player);
            if (storage && storage === seen && nowOwned === owned && this.target?.AllowedInteractions === level) return;
            seen = storage;
            level = this.target?.AllowedInteractions;
            owned = nowOwned;
            const now = this.signature();
            if (!now) this.exit();
            else if (now !== shown) this.reload();
        });
        const target = this.target;
        const storage = target ? storageOf(target) : undefined;
        return target && storage ? { target, storage } : null;
    }

    private values(page: HTMLElement): (label: string, text: string) => void {
        const status = this.section({ parent: page });
        return (label, text) => this.row({ parent: status, label }).append(el("span", "up-form-row__value", text));
    }

    private actions(page: HTMLElement, description: string, buttons: [string, (() => Promise<boolean>) | null][]): void {
        const section = this.section({ parent: page, description });
        let sent = false;
        for (const [text, send] of buttons) {
            this.button({
                parent: section, text, className: "up-link-row",
                disabled: () => sent || send === null,
                onClick: async () => {
                    if (send === null) return;
                    sent = true;
                    if (!(await send())) sent = false;
                }
            });
        }
    }

    private loadStrictPage(page: HTMLElement): void {
        const watched = this.watch();
        if (!watched) return;
        const { target } = watched;
        const state = watched.storage.padlock;

        this.pageHead(t("settings.padlock.strict_title"));
        const value = this.values(page);
        value(t("settings.padlock.strict_title"), strictLabel(state));
        if (state.strict) {
            if (state.strictBy !== undefined) value(tx("strict_by"), memberLabel(state.strictBy, state.strictByName, target));
            if (typeof state.strictSince === "number") value(tx("strict_since"), formatDateTime(state.strictSince));
            const minimum = strictMinimumEndsAt(state);
            if (minimum !== null && !state.strictPermanent) value(tx("strict_minimum"), formatDateTime(minimum));
            if (!state.strictPermanent) value(tx("strict_locker"), memberLabel(state.strictLockedBy, state.strictLockedByName, target));
        }
        value(t("settings.padlock.strict_allow_lock"), onOff(!!state.allowStrictLock));
        value(t("settings.padlock.strict_remote_undo"), onOff(!state.remoteUndoOff));

        const allowed = strictOptions(target, Object.keys(state.locks ?? {}) as AssetGroupItemName[]);
        const pick = (actions: StrictAction[], fallback: StrictOptionLabel): [string, (() => Promise<boolean>) | null] => {
            const found = allowed.find(([, action]) => actions.includes(action));
            return found ? [tx(found[0]), () => sendStrictRequest(this.member, found[1])] : [tx(fallback), null];
        };
        const locked = state.strictLockedBy !== undefined;
        this.actions(page, tx("strict_control_description"), [
            pick(state.strict ? ["off"] : ["on"], state.strict ? "strict_turn_off" : "strict_turn_on"),
            pick(locked ? ["unlock"] : ["lock"], locked ? "strict_unlock" : "strict_lock"),
            pick(["unpermanent"], "strict_lift_permanent")
        ]);

        const fullCollar = target.IsOwnedByCharacter(Player) && target.IsFullyOwned();
        const collarLocked = state.collarLockedTo !== undefined;
        const canPropose = fullCollar && (!collarLocked || state.collarLockedTo === Player.MemberNumber);
        value(t("collar_lock.title"), onOff(collarLocked));
        this.actions(page, t("collar_lock.description"), [
            [t(collarLocked ? "collar_lock.lock_off" : "collar_lock.lock_on"), canPropose ? () => proposeCollarLock(this.member, !collarLocked) : null]
        ]);
    }

    private loadRemotePage(page: HTMLElement): void {
        const watched = this.watch();
        if (!watched) return;
        const { target } = watched;
        const state = watched.storage.remoteControl;

        this.pageHead(tr("name"));
        const value = this.values(page);
        value(t("settings.enabled"), onOff(!!state.enabled));
        value(tx("strict_locker"), memberLabel(state.lockedBy, state.lockedByName, target));

        const isOwner = target.IsOwnedByCharacter(Player);
        const access = this.section({ parent: page });
        this.segmented({
            parent: this.row({ parent: access, label: tr("minimum_role_to_connect_remotely") }),
            menu: true,
            label: tr("minimum_role_to_connect_remotely"),
            items: REMOTE_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: state.connectMinimumRole ?? RemoteRole.FRIEND,
            isDisabled: () => !isOwner,
            onChange: (role) => {
                void sendRemoteLockRequest(this.member, "role", role).then((ok) => this.reloadIfFailed(ok));
            }
        });

        const ask = (action: RemoteLockAction) => () => sendRemoteLockRequest(this.member, action);
        const locked = state.lockedBy !== undefined;
        this.actions(page, tr("owner_description"), [
            [tr("owner_turn_on"), isOwner && !state.enabled ? ask("on") : null],
            [tr(locked ? "owner_unlock" : "owner_lock"), isOwner ? ask(locked ? "unlock" : "lock") : null]
        ]);
    }

    private reloadIfFailed(ok: boolean): void {
        if (!ok) this.reload();
    }

    private loadSettingsPage(page: HTMLElement): void {
        const watched = this.watch();
        if (!watched) return;
        const { target, storage } = watched;
        const isOwner = target.IsOwnedByCharacter(Player);
        const isLocker = storage.padlock.strictLockedBy === Player.MemberNumber;
        const lockedBy = storage.padlock.settingsLockedBy;

        this.pageHead(t("owner_settings.title"), t("owner_settings.description"));
        this.values(page)(tx("strict_locker"), memberLabel(lockedBy, storage.padlock.settingsLockedByName, target));

        const setting = this.settingControls(target, storage, isOwner);
        const padlocks = this.section({ parent: page, title: t("settings.padlock.name") });
        setting.toggle(padlocks, "padlocksEnabled", t("settings.enabled"), isOwner);
        setting.roleMenu(padlocks, t("settings.padlock.minimum_role_to_put_padlock"), "putMinimumRole");
        setting.toggle(padlocks, "allowStrictLock", t("settings.padlock.strict_allow_lock"), isOwner);
        setting.toggle(padlocks, "remoteUndo", t("settings.padlock.strict_remote_undo"), isOwner || isLocker);
        const swappable = swappableLocks(target).length;
        this.actions(page, t("dlock.swap_description"), [
            [t("dlock.swap", { count: swappable, name: nickname(target) }), swappable > 0 ? async () => {
                if (swapLocks(target) === 0) return false;
                this.reload();
                return true;
            } : null]
        ]);
        const remote = this.section({ parent: page, title: tr("name") });
        setting.toggle(remote, "notifyOthers", t("settings.remote_control.notify_others"), isOwner);

        this.loadBlockSections(page, target, storage, isOwner, setting);

        this.actions(page, t("owner_settings.lock_description"), [
            [t(lockedBy !== undefined ? "owner_settings.unlock" : "owner_settings.lock"),
                isOwner ? () => sendOwnerSetting(this.member, { lock: lockedBy === undefined }) : null]
        ]);
    }

    private outdatedNote(target: Character, storage: ModStorage, feature: SharedFeature): string | undefined {
        return knowsFeature(storage.version, feature) ? undefined : t("owner_settings.outdated", { name: nickname(target) });
    }

    private settingsLockNote(target: Character, storage: ModStorage): string | undefined {
        const { settingsLockedBy, settingsLockedByName } = storage.padlock;
        return settingsLockedBy === undefined ? undefined : lockedNote(memberLabel(settingsLockedBy, settingsLockedByName, target));
    }

    private settingControls(target: Character, storage: ModStorage, isOwner: boolean) {
        const send = (key: OwnerSetting, value: OwnerSettingValue) => {
            void sendOwnerSetting(this.member, { key, value }).then((ok) => this.reloadIfFailed(ok));
        };
        return {
            send,
            toggle: (parent: HTMLElement, key: StoredOwnerSetting, label: string, allowed: boolean) => this.toggle({
                parent, label,
                description: this.settingsLockNote(target, storage),
                checked: readOwnerSetting(storage, key) === true,
                disabled: () => !allowed,
                onChange: (checked) => send(key, checked)
            }),
            roleMenu: (parent: HTMLElement, label: string, key: StoredOwnerSetting) => this.segmented({
                parent: this.row({ parent, label }),
                menu: true,
                label,
                items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
                value: readOwnerSetting(storage, key) as PutRole,
                isDisabled: () => !isOwner || !knowsFeature(storage.version, key),
                onChange: (role) => send(key, role)
            }),
            memberList: (parent: HTMLElement, label: string, key: "visibleFriends" | "slotsMembers", numbers: number[]) => {
                this.text({ parent, text: label });
                renderMemberNumbersEditor(this.container({ parent }), {
                    getNumbers: () => numbers,
                    setNumbers: (next) => {
                        numbers = next;
                        send(key, next);
                    },
                    disabled: !isOwner || !knowsFeature(storage.version, key),
                    disabledReason: this.outdatedNote(target, storage, key) ?? t("hide_friends.exceptions_locked"),
                    wearer: this.member,
                    target
                });
            }
        };
    }

    private loadBlockSections(page: HTMLElement, target: Character, storage: ModStorage, isOwner: boolean, setting: ReturnType<StrictRemoteScreen["settingControls"]>): void {
        const relationship = relationshipBetween(Player, target);
        const padlock = storage.padlock;
        const block = (texts: string, main: BlockKind, role: PutRole | undefined, permission = antiDeafPermission(role, relationship)) => {
            const outdated = this.outdatedNote(target, storage, main);
            const hint = permission === "consent" ? t("anti_deaf.consent_hint") : undefined;
            const section = this.section({ parent: page, title: t(`${texts}.title`), description: outdated ?? hint });
            const toggle = (kind: BlockKind, keys: string, checked: boolean, onChange: (checked: boolean) => void) => this.toggle({
                parent: section,
                label: t(`${keys}.block`),
                description: this.settingsLockNote(target, storage) ?? blockerNote(kind) ?? t(`${keys}.description`),
                checked,
                disabled: () => permission === "denied" || outdated !== undefined,
                onChange
            });
            return { section, toggle };
        };
        const blockerNote = (kind: BlockKind) => {
            const by = padlock[BLOCK_FLAGS[kind]] ? padlock.blockedBy?.[kind] : undefined;
            return by ? lockedNote(memberLabel(by.member, by.name, target)) : undefined;
        };
        const switchBlock = (kind: BlockKind) => (checked: boolean) => {
            void sendAntiSwitch(kind, this.member, checked).then((ok) => this.reloadIfFailed(ok));
        };

        const levelPermission = (level: AllowedInteractions) => interactionsPermission(padlock, Player.MemberNumber!, relationship, target.AllowedInteractions, level);
        const interactions = block("lock_interactions", "interactions", padlock.interactionsRole, levelPermission(target.AllowedInteractions));
        interactions.toggle("interactions", "lock_interactions", !!padlock.interactionsLocked, switchBlock("interactions"));
        this.segmented({
            parent: this.row({ parent: interactions.section, label: t("settings.allowed_interactions.name") }),
            menu: true,
            label: t("settings.allowed_interactions.name"),
            items: interactionLevels(),
            value: target.AllowedInteractions,
            isDisabled: (level) => levelPermission(level) === "denied" || !knowsFeature(storage.version, "interactionLevel"),
            onChange: (level) => void sendInteractionLevel(this.member, level).then((ok) => this.reloadIfFailed(ok))
        });
        setting.roleMenu(interactions.section, t("anti_deaf.role"), "interactionsRole");

        const garble = block("anti_garble", "garble", padlock.antiGarbleRole);
        garble.toggle("garble", "anti_garble", !!padlock.antiGarbleOff, (checked) => {
            if (isOwner) setting.send("antiGarble", !checked);
            else switchBlock("garble")(checked);
        });
        setting.roleMenu(garble.section, t("anti_deaf.role"), "antiGarbleRole");

        const deaf = block("anti_deaf", "deaf", padlock.antiDeafRole);
        deaf.toggle("deaf", "anti_deaf", !!padlock.antiDeafOff, (checked) => {
            void sendAntiSwitch("deaf", this.member, checked).then(() => this.reload());
        });
        if (padlock.antiDeafOff) deaf.toggle("deafOoc", "deaf_ooc", !!padlock.deafOocOff, switchBlock("deafOoc"));
        setting.roleMenu(deaf.section, t("anti_deaf.role"), "antiDeafRole");

        const bcx = block("block_bcx", "bcx", padlock.bcxRole);
        bcx.toggle("bcx", "block_bcx", !!padlock.bcxOff, switchBlock("bcx"));
        setting.roleMenu(bcx.section, t("anti_deaf.role"), "bcxRole");

        const changes = block("block_item_removal", "removal", padlock.changesRole);
        changes.toggle("removal", "block_item_removal", !!padlock.itemRemovalOff, switchBlock("removal"));
        changes.toggle("cloth", "block_cloth_changes", !!padlock.clothChangesOff, switchBlock("cloth"));
        setting.roleMenu(changes.section, t("block_cloth_changes.who"), "clothesRole");
        const clothesNote = this.outdatedNote(target, storage, "clothesRole");
        if (clothesNote) this.text({ parent: changes.section, text: clothesNote, tone: "muted" });
        setting.roleMenu(changes.section, t("anti_deaf.role"), "changesRole");

        const friends = block("hide_friends", "friends", padlock.hideFriendsRole);
        friends.toggle("friends", "hide_friends", !!padlock.hideFriends, switchBlock("friends"));
        setting.roleMenu(friends.section, t("anti_deaf.role"), "hideFriendsRole");
        if (isOwner) setting.memberList(friends.section, t("hide_friends.exceptions"), "visibleFriends", padlock.visibleFriends ?? []);
    }

    private loadSlotsPage(page: HTMLElement): void {
        const watched = this.watch();
        if (!watched) return;
        const { target, storage } = watched;
        const { slotLock, slotsMembers, changesRole } = storage.padlock;
        const by = slotLock?.by;
        const denied = antiDeafPermission(changesRole, relationshipBetween(Player, target)) === "denied";
        const outdated = this.outdatedNote(target, storage, "slots");
        const tab = this.loadSlots(page, {
            target,
            groups: slotLock?.groups ?? [],
            note: outdated ?? this.settingsLockNote(target, storage) ?? (by && lockedNote(memberLabel(by.member, by.name, target))),
            locked: () => denied || outdated !== undefined,
            save: (groups) => void sendSlots(this.member, groups).then((ok) => this.reloadIfFailed(ok))
        });
        const setting = this.settingControls(target, storage, target.IsOwnedByCharacter(Player));
        const access = this.section({ parent: tab });
        setting.roleMenu(access, t("lock_slots.who"), "slotsRole");
        setting.memberList(access, t("lock_slots.members"), "slotsMembers", slotsMembers ?? []);
    }

    protected override onExit(): void {
        this.back();
    }
}
