import { faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { MOD_NAME } from "@/config";
import { strictMinimumEndsAt, type StrictState } from "@/core/strict";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { sendStrictRequest, strictOptions, type StrictAction, type StrictOptionLabel } from "@/features/padlock/strict";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { icon } from "@/sdk/ui/icons";
import { el, Screen, TINT } from "@/sdk/ui/screen";
import { storageOf } from "@/storage";
import { formatDateTime } from "../labels";

const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);

/** Away members: the name kept by the wearer's mod, else their owner's or a friend's name. */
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

/** Another player's strict mode; rebuilt when their snapshot changes. */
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
        const state = target ? storageOf(target)?.padlock : undefined;
        if (!target || !state) return "";
        const { strict, strictSince, strictBy, strictPermanent, strictLockedBy, allowStrictLock, remoteUndoOff } = state;
        return JSON.stringify([strict, strictSince, strictBy, strictPermanent, strictLockedBy, allowStrictLock, remoteUndoOff, target.IsOwnedByCharacter(Player)]);
    }

    protected override onLoad(): void {
        this.nav({
            items: [{ label: t("settings.padlock.strict_title"), icon: icon(faShieldHalved), tint: TINT.red, load: (page) => this.loadPage(page) }]
        });
    }

    private loadPage(page: HTMLElement): void {
        // Gone, or out of the room: back to the profile.
        const shown = this.signature();
        this.onRefresh(() => {
            const now = this.signature();
            if (!now) this.exit();
            else if (now !== shown) {
                this.unload();
                this.load();
            }
        });
        const target = this.target;
        const state = target ? storageOf(target)?.padlock : undefined;
        if (!target || !state) return;

        this.pageHead(page, t("settings.padlock.strict_title"));
        const status = this.section({ parent: page });
        const value = (label: string, text: string) => this.row({ parent: status, label }).append(el("span", "up-form-row__value", text));
        value(t("settings.padlock.strict_title"), strictValue(state));
        if (state.strict) {
            if (state.strictBy !== undefined) value(tx("strict_by"), memberLabel(state.strictBy, target, state.strictByName));
            if (typeof state.strictSince === "number") value(tx("strict_since"), formatDateTime(state.strictSince));
            const minimum = strictMinimumEndsAt(state);
            if (minimum !== null && !state.strictPermanent) value(tx("strict_minimum"), formatDateTime(minimum));
            if (!state.strictPermanent) value(tx("strict_locker"), state.strictLockedBy !== undefined ? memberLabel(state.strictLockedBy, target, state.strictLockedByName) : "—");
        }
        value(t("settings.padlock.strict_allow_lock"), state.allowStrictLock ? t("common.on") : t("common.off"));
        value(t("settings.padlock.strict_remote_undo"), state.remoteUndoOff ? t("common.off") : t("common.on"));

        // Every action is shown; those not allowed stay disabled.
        const allowed = strictOptions(target, Object.keys(state.locks ?? {}) as AssetGroupItemName[]);
        const pick = (actions: StrictAction[], fallback: StrictOptionLabel): [StrictOptionLabel, StrictAction | null] => {
            const found = allowed.find(([, action]) => actions.includes(action));
            return found ?? [fallback, null];
        };
        const buttons = [
            pick(state.strict ? ["off"] : ["on"], state.strict ? "strict_turn_off" : "strict_turn_on"),
            pick(state.strictLockedBy !== undefined ? ["unlock"] : ["lock"], state.strictLockedBy !== undefined ? "strict_unlock" : "strict_lock")
        ];
        const section = this.section({ parent: page, description: tx("strict_control_description") });
        let sent = false;
        for (const [label, action] of buttons) {
            this.button({
                parent: section, text: tx(label), className: "up-link-row",
                disabled: () => sent || action === null,
                onClick: async () => {
                    if (action === null) return;
                    sent = true;
                    if (!(await sendStrictRequest(this.member, action))) sent = false;
                }
            });
        }
    }

    protected override onExit(): void {
        this.back();
    }
}
