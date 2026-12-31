import { friendHidden, HIDDEN_NUMBER, isFullyBlind } from "@/core/hideFriends";
import { t } from "@/i18n";
import { hook, HookPriority } from "@/sdk/hooks";
import { el } from "@/sdk/ui/dom";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage } from "@/storage";

const BEEPS_TAB = 1;

interface MaskedCell { children: Node[]; mask: HTMLElement }
const maskedCells = new Map<Element, MaskedCell>();
let drawnState = "";

export const fullyBlind = () => isFullyBlind(Player.GetBlindLevel());
export const isFriendHidden = (member: number) => friendHidden(modStorage.padlock, Player.GetBlindLevel(), member);

export function canBeepFriend(member: number): boolean {
    return !isFriendHidden(member) || FriendListBeepLog.some((beep) => beep.MemberNumber === member && !beep.Sent);
}

function cellMask(cell: Element): HTMLElement {
    if (cell.classList.contains("MemberName")) return el("span", "friend-list-search-cell", t("hide_friends.someone"));
    if (cell.classList.contains("MemberNumber")) return el("span", "friend-list-search-cell", HIDDEN_NUMBER);
    return el("span", "", "-");
}

function maskRow(row: Element): void {
    for (const cell of row.children) {
        const mask = cellMask(cell);
        maskedCells.set(cell, { children: [...cell.childNodes], mask });
        cell.replaceChildren(mask);
    }
}

function unmaskRows(): void {
    for (const [cell, { children, mask }] of maskedCells) {
        if (cell.firstChild === mask) cell.replaceChildren(...children);
    }
    maskedCells.clear();
}

function refreshRows(): void {
    unmaskRows();
    for (const row of document.querySelectorAll("#friend-list .friend-list-row")) {
        const member = Number(row.querySelector(".MemberNumber")?.textContent);
        const hidden = FriendListModeIndex !== BEEPS_TAB && isFriendHidden(member);
        row.toggleAttribute("inert", hidden);
        if (hidden) maskRow(row);
    }
}

function refreshOnChange(): void {
    const { hideFriends, visibleFriends } = modStorage.padlock;
    const state = JSON.stringify([fullyBlind(), hideFriends, visibleFriends]);
    if (state === drawnState) return;
    drawnState = state;
    FriendListSearchByProperties(document.querySelector<HTMLInputElement>("#friend-list-search-input")?.value ?? "");
}

export function registerHideFriends(): void {
    for (const fn of ["FriendListSort", "FriendListSearchByProperties"] as const) {
        hook(fn, HookPriority.TOP, (args, next) => {
            refreshRows();
            return next(args);
        });
    }
    hook("FriendListDraw", HookPriority.TOP, (args, next) => {
        refreshOnChange();
        return next(args);
    });
    hook("FriendListBeep", HookPriority.TOP, (args, next) => {
        const [member, , chatKey] = args;
        if (chatKey || canBeepFriend(member)) return next(args);
    });
    hook("CommandExecute", HookPriority.TOP, (args, next) => {
        const member = /^\/beep\s+(\d+)/i.exec(args[0])?.[1];
        if (member === undefined || canBeepFriend(Number(member))) return next(args);
        toasts.error({ message: t("hide_friends.beep_blocked") });
        return false;
    });
}
