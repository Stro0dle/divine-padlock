import { faShieldHalved, faSliders, faTowerBroadcast } from "@fortawesome/free-solid-svg-icons";
import { MOD_NAME } from "@/config";
import { strictMinimumEndsAt, type StrictState } from "@/core/strict";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { sendStrictRequest, strictOptions, type StrictAction, type StrictOptionLabel } from "@/features/padlock/strict";
import { proposeCollarLock } from "@/features/padlock/collarLock";
import { swapLocks, swappableLocks } from "@/features/padlock/dlock";
import { readOwnerSetting, sendOwnerSetting } from "@/features/padlock/ownerSettings";
import type { OwnerSetting } from "@/core/ownerSettings";
import { sendRemoteLockRequest } from "@/features/remoteControl/ownerLock";
import { sendAntiSwitch } from "@/features/padlock/antiDeaf";
import { relationshipBetween } from "@/features/padlock/relations";
import { antiDeafPermission } from "@/core/antiDeaf";
import type { RemoteLockAction } from "@/core/remoteLock";
import { PUT_ROLES, PutRole, REMOTE_ROLES, RemoteRole } from "@/core/roles";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { icon } from "@/sdk/ui/icons";
import { el, Screen, TINT } from "@/sdk/ui/screen";
import { storageOf } from "@/storage";
import { formatDateTime, roleLabel } from "@/ui/labels";

const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);
const tr = (key: string) => t(`settings.remote_control.${key}`);
const onOff = (on: boolean) => t(on ? "common.on" : "common.off");

function memberLabel(member: number, target: Character, kept?: string): string {
    const character = findCharacter(member);
    const name = character ? nickname(character)
        : kept ?? (target.Ownership?.MemberNumber === member ? target.Ownership.Name : Player.FriendNames?.get(member));
    return name ? `${name} (${member})` : `#${member}`;
}

function strictValue(state: StrictState): string {
    if (!state.strict) return t("common.off");
    return state.strictPermanent ? t("settings.padlock.strict_permanent_short") : t("common.on");
}

export class StrictRemoteScreen extends Screen {
    public constructor(private readonly member: number, private readonly back: () => void) {
        super();
    }

    private get target(): Character | null {
        return findCharacter(this.member) ?? null;
    }

    public get title(): string {
        const target = this.target;
        return target ? nickname(target) : `#${this.member}`;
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
        const { enabled: padlocksEnabled, putMinimumRole, settingsLockedBy, antiGarbleOff, antiGarbleRole, antiDeafOff, antiDeafRole, deafOocOff, bcxOff, bcxRole } = storage.padlock;
        const { enabled, lockedBy, connectMinimumRole, notifyOthers } = storage.remoteControl;
        return JSON.stringify([strict, strictSince, strictBy, strictPermanent, strictLockedBy, allowStrictLock, remoteUndoOff, collarLockedTo,
            padlocksEnabled, putMinimumRole, settingsLockedBy, antiGarbleOff, antiGarbleRole, antiDeafOff, antiDeafRole, deafOocOff, bcxOff, bcxRole, enabled, lockedBy, connectMinimumRole, notifyOthers,
            target.IsOwnedByCharacter(Player), target.IsFullyOwned()]);
    }

    protected override onLoad(): void {
        this.nav({
            initial: this.page,
            onSelect: (index) => {
                this.page = index;
            },
            items: [
                { label: t("settings.padlock.strict_title"), icon: icon(faShieldHalved), tint: TINT.red, load: (page) => this.loadStrictPage(page) },
                { label: tr("name"), icon: icon(faTowerBroadcast), tint: TINT.blue, load: (page) => this.loadRemotePage(page) },
                { label: t("owner_settings.title"), icon: icon(faSliders), tint: TINT.gray, load: (page) => this.loadSettingsPage(page) }
            ]
        });
    }

    private page = 0;

    private watch(): { target: Character; storage: NonNullable<ReturnType<typeof storageOf>> } | null {
        const shown = this.signature();
        let seen: unknown = this.target ? storageOf(this.target) : undefined;
        let owned = this.target?.IsOwnedByCharacter(Player);
        this.onRefresh(() => {
            const storage = this.target ? storageOf(this.target) : undefined;
            const nowOwned = this.target?.IsOwnedByCharacter(Player);
            if (storage && storage === seen && nowOwned === owned) return;
            seen = storage;
            owned = nowOwned;
            const now = this.signature();
            if (!now) this.exit();
            else if (now !== shown) {
                this.unload();
                this.load();
            }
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

        this.pageHead(page, t("settings.padlock.strict_title"));
        const value = this.values(page);
        value(t("settings.padlock.strict_title"), strictValue(state));
        if (state.strict) {
            if (state.strictBy !== undefined) value(tx("strict_by"), memberLabel(state.strictBy, target, state.strictByName));
            if (typeof state.strictSince === "number") value(tx("strict_since"), formatDateTime(state.strictSince));
            const minimum = strictMinimumEndsAt(state);
            if (minimum !== null && !state.strictPermanent) value(tx("strict_minimum"), formatDateTime(minimum));
            if (!state.strictPermanent) value(tx("strict_locker"), state.strictLockedBy !== undefined ? memberLabel(state.strictLockedBy, target, state.strictLockedByName) : "—");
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
            pick(state.strictPermanent ? ["unpermanent"] : ["permanent"], state.strictPermanent ? "strict_lift_permanent" : "strict_make_permanent")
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

        this.pageHead(page, tr("name"));
        const value = this.values(page);
        value(t("settings.enabled"), onOff(!!state.enabled));
        value(tx("strict_locker"), state.lockedBy !== undefined ? memberLabel(state.lockedBy, target, state.lockedByName) : "—");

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
                void sendRemoteLockRequest(this.member, "role", role).then((ok) => {
                    if (!ok) {
                        this.unload();
                        this.load();
                    }
                });
            }
        });

        const ask = (action: RemoteLockAction) => () => sendRemoteLockRequest(this.member, action);
        const locked = state.lockedBy !== undefined;
        this.actions(page, tr("owner_description"), [
            [tr("owner_turn_on"), isOwner && !state.enabled ? ask("on") : null],
            [tr(locked ? "owner_unlock" : "owner_lock"), isOwner ? ask(locked ? "unlock" : "lock") : null]
        ]);
    }

    private loadSettingsPage(page: HTMLElement): void {
        const watched = this.watch();
        if (!watched) return;
        const { target, storage } = watched;
        const isOwner = target.IsOwnedByCharacter(Player);
        const isLocker = storage.padlock.strictLockedBy === Player.MemberNumber;
        const lockedBy = storage.padlock.settingsLockedBy;

        this.pageHead(page, t("owner_settings.title"), t("owner_settings.description"));
        this.values(page)(tx("strict_locker"), lockedBy !== undefined ? memberLabel(lockedBy, target, storage.padlock.settingsLockedByName) : "—");

        const send = (key: OwnerSetting, value: boolean | PutRole) => {
            void sendOwnerSetting(this.member, { key, value }).then((ok) => {
                if (!ok) {
                    this.unload();
                    this.load();
                }
            });
        };
        const toggle = (parent: HTMLElement, key: OwnerSetting, label: string, allowed: boolean) => this.toggle({
            parent, label,
            checked: readOwnerSetting(storage, key) === true,
            disabled: () => !allowed,
            onChange: (checked) => send(key, checked)
        });

        const padlocks = this.section({ parent: page, title: t("settings.padlock.name") });
        toggle(padlocks, "padlocksEnabled", t("settings.enabled"), isOwner);
        const putLabel = t("settings.padlock.minimum_role_to_put_padlock");
        this.segmented({
            parent: this.row({ parent: padlocks, label: putLabel }),
            menu: true,
            label: putLabel,
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: readOwnerSetting(storage, "putMinimumRole") as PutRole,
            isDisabled: () => !isOwner,
            onChange: (role) => send("putMinimumRole", role)
        });
        toggle(padlocks, "allowStrictLock", t("settings.padlock.strict_allow_lock"), isOwner);
        toggle(padlocks, "remoteUndo", t("settings.padlock.strict_remote_undo"), isOwner || isLocker);
        const swappable = swappableLocks(target).length;
        this.actions(page, t("dlock.swap_description"), [
            [t("dlock.swap", { count: swappable, name: nickname(target) }), swappable > 0 ? async () => {
                if (swapLocks(target) === 0) return false;
                this.unload();
                this.load();
                return true;
            } : null]
        ]);
        const remote = this.section({ parent: page, title: tr("name") });
        toggle(remote, "notifyOthers", t("settings.remote_control.notify_others"), isOwner);

        const relationship = relationshipBetween(Player, target);
        const garblePermission = antiDeafPermission(storage.padlock.antiGarbleRole, relationship);
        const garble = this.section({ parent: page, title: t("anti_garble.title"), description: garblePermission === "consent" ? t("anti_deaf.consent_hint") : undefined });
        this.toggle({
            parent: garble,
            label: t("anti_garble.block"),
            description: t("anti_garble.description"),
            checked: !!storage.padlock.antiGarbleOff,
            disabled: () => garblePermission === "denied",
            onChange: (checked) => {
                if (isOwner) return send("antiGarble", !checked);
                void sendAntiSwitch("garble", this.member, checked).then((ok) => {
                    if (!ok) {
                        this.unload();
                        this.load();
                    }
                });
            }
        });
        this.segmented({
            parent: this.row({ parent: garble, label: t("anti_deaf.role") }),
            menu: true,
            label: t("anti_deaf.role"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: readOwnerSetting(storage, "antiGarbleRole") as PutRole,
            isDisabled: () => !isOwner,
            onChange: (role) => send("antiGarbleRole", role)
        });

        const permission = antiDeafPermission(storage.padlock.antiDeafRole, relationship);
        const deaf = this.section({ parent: page, title: t("anti_deaf.title"), description: permission === "consent" ? t("anti_deaf.consent_hint") : undefined });
        this.toggle({
            parent: deaf,
            label: t("anti_deaf.block"),
            description: t("anti_deaf.description"),
            checked: !!storage.padlock.antiDeafOff,
            disabled: () => permission === "denied",
            onChange: (checked) => {
                void sendAntiSwitch("deaf", this.member, checked).then(() => {
                    this.unload();
                    this.load();
                });
            }
        });
        if (storage.padlock.antiDeafOff) {
            this.toggle({
                parent: deaf,
                label: t("deaf_ooc.block"),
                description: t("deaf_ooc.description"),
                checked: !!storage.padlock.deafOocOff,
                disabled: () => permission === "denied",
                onChange: (checked) => {
                    void sendAntiSwitch("deafOoc", this.member, checked).then((ok) => {
                        if (!ok) {
                            this.unload();
                            this.load();
                        }
                    });
                }
            });
        }
        this.segmented({
            parent: this.row({ parent: deaf, label: t("anti_deaf.role") }),
            menu: true,
            label: t("anti_deaf.role"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: readOwnerSetting(storage, "antiDeafRole") as PutRole,
            isDisabled: () => !isOwner,
            onChange: (role) => send("antiDeafRole", role)
        });

        const bcxPermission = antiDeafPermission(storage.padlock.bcxRole, relationship);
        const bcx = this.section({ parent: page, title: t("block_bcx.title"), description: bcxPermission === "consent" ? t("anti_deaf.consent_hint") : undefined });
        this.toggle({
            parent: bcx,
            label: t("block_bcx.block"),
            description: t("block_bcx.description"),
            checked: !!storage.padlock.bcxOff,
            disabled: () => bcxPermission === "denied",
            onChange: (checked) => {
                void sendAntiSwitch("bcx", this.member, checked).then((ok) => {
                    if (!ok) {
                        this.unload();
                        this.load();
                    }
                });
            }
        });
        this.segmented({
            parent: this.row({ parent: bcx, label: t("anti_deaf.role") }),
            menu: true,
            label: t("anti_deaf.role"),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            value: readOwnerSetting(storage, "bcxRole") as PutRole,
            isDisabled: () => !isOwner,
            onChange: (role) => send("bcxRole", role)
        });

        this.actions(page, t("owner_settings.lock_description"), [
            [t(lockedBy !== undefined ? "owner_settings.unlock" : "owner_settings.lock"),
                isOwner ? () => sendOwnerSetting(this.member, { lock: lockedBy === undefined }) : null]
        ]);
    }

    protected override onExit(): void {
        this.back();
    }
}
