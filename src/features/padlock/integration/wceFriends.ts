import { HIDDEN_NUMBER, maskPresence } from "@/core/hideFriends";
import { t } from "@/i18n";
import { hook, HookPriority } from "@/sdk/hooks";
import { canBeepFriend, isFriendHidden } from "./hideFriends";

const NOTICE = "bce-notification";

const maskFriends = (text: string) => maskPresence(text, isFriendHidden, `${t("hide_friends.someone")} (${HIDDEN_NUMBER})`);

function maskNotice(notice: Element): void {
    for (const node of notice.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) node.textContent = maskFriends(node.textContent ?? "");
    }
}

export function registerFriendPresence(): void {
    hook("ChatRoomAppendChat", HookPriority.TOP, (args, next) => {
        if (args[0].classList.contains(NOTICE)) maskNotice(args[0]);
        return next(args);
    });
    hook("ServerShowBeep", HookPriority.TOP, ([message, ...rest], next) => next([maskFriends(message), ...rest]));
    document.querySelectorAll(`#TextAreaChatLog .${NOTICE}`).forEach(maskNotice);
}

function setShown(element: HTMLElement, shown: boolean): void {
    const display = shown ? "" : "none";
    if (element.style.display !== display) element.style.display = display;
}

export function hideMessengerFriends(): void {
    let chatShown = true;
    for (const entry of document.querySelectorAll<HTMLElement>(".bce-friend-list-entry")) {
        const shown = canBeepFriend(Number(entry.id.split("-").pop()));
        setShown(entry, shown);
        if (!shown && entry.classList.contains("bce-friend-list-selected")) chatShown = false;
    }
    const chat = document.getElementById("bce-message-right-container");
    if (chat) setShown(chat, chatShown);
}
