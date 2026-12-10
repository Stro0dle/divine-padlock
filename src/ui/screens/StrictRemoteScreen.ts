import { faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { MOD_NAME } from "@/config";
import type { StrictState } from "@/core/strict";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { sendStrictRequest, strictOptions } from "@/features/padlock/strict";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { icon } from "@/sdk/ui/icons";
import { el, Screen, TINT } from "@/sdk/ui/screen";
import { storageOf } from "@/storage";

const tx = (key: string, params?: Record<string, string | number>) => t(`settings.padlock_editor.${key}`, params);

function strictValue(state: StrictState): string {
    if (!state.strict) return t("common.off");
    if (state.strictPermanent) return t("settings.padlock.strict_permanent_short");
    if (state.strictLockedBy !== undefined) {
        const locker = findCharacter(state.strictLockedBy);
        return tx("strict_locked_by", { name: locker ? nickname(locker) : `#${state.strictLockedBy}` });
    }
    return t("common.on");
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
        const { strict, strictBy, strictPermanent, strictLockedBy, allowStrictLock } = state;
        return JSON.stringify([strict, strictBy, strictPermanent, strictLockedBy, allowStrictLock, target.IsOwnedByCharacter(Player)]);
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
        this.row({ parent: status, label: t("settings.padlock.strict_title") }).append(el("span", "up-form-row__value", strictValue(state)));

        const actions = strictOptions(target, Object.keys(state.locks ?? {}) as AssetGroupItemName[]);
        if (actions.length === 0) return;
        const section = this.section({ parent: page, description: tx("strict_control_description") });
        let sent = false;
        for (const [label, action] of actions) {
            this.button({
                parent: section, text: tx(label), className: "up-link-row",
                disabled: () => sent,
                onClick: async () => {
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
