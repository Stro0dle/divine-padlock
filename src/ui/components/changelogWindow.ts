import { CHANGELOG, type ChangelogEntry } from "@/changelog";
import { MOD_NAME } from "@/config";
import { t } from "@/i18n";
import { el } from "@/sdk/ui/dom";
import { showModal } from "@/sdk/ui/modal";

const KINDS = ["added", "changed", "fixed"] as const;
type Kind = (typeof KINDS)[number];

const KIND_LABEL = /^(?:Fix(?:es)?:|New:?) /;

function changeKind(change: string): Kind {
    if (/^Fix(?:es|ed)?\b/.test(change)) return "fixed";
    return /^New\b/.test(change) ? "added" : "changed";
}

function changeElement(change: string): HTMLElement {
    const text = change.replace(KIND_LABEL, "");
    const item = el("li");
    const parts = (text.charAt(0).toUpperCase() + text.slice(1)).split(/"([^"]+)"/);
    parts.forEach((part, index) => item.append(index % 2 === 1 ? el("strong", "", part) : part));
    return item;
}

function entryContent(entry: ChangelogEntry): HTMLElement[] {
    const groups = KINDS.flatMap((kind) => {
        const changes = entry.changes.filter((change) => changeKind(change) === kind);
        if (changes.length === 0) return [];
        const list = el("ul");
        list.append(...changes.map(changeElement));
        return [el("h4", "", t(`changelog.${kind}`)), list];
    });
    return [el("h3", "up-log__version", entry.version), ...groups];
}

function versionButton(entry: ChangelogEntry): HTMLButtonElement {
    const button = el("button", "up-toc__item");
    button.type = "button";
    button.append(el("span", "up-toc__label", entry.version), el("i", "up-toc__leader"), el("em", "", String(entry.changes.length)));
    return button;
}

function changelogElement(): HTMLElement {
    const log = el("div", "up-log");
    const versions = el("nav", "up-toc");
    const page = el("div", "up-log__entry");
    page.tabIndex = 0;
    const buttons = CHANGELOG.map(versionButton);
    const show = (index: number) => {
        page.replaceChildren(...entryContent(CHANGELOG[index]));
        page.scrollTop = 0;
        buttons.forEach((button, at) => {
            if (at === index) button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        });
    };
    buttons.forEach((button, index) => button.addEventListener("click", () => show(index)));
    versions.append(...buttons);
    log.append(versions, page);
    show(0);
    return log;
}

export function showChangelog(): void {
    showModal({
        title: t("changelog.title", { name: MOD_NAME }),
        body: [changelogElement()],
        wide: true,
        buttons: [{ text: t("changelog.close") }]
    });
}
