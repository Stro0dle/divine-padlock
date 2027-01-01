import { t } from "@/i18n";
import { showModal } from "@/sdk/ui/modal";

const QUESTIONS = ["lasting", "no_erase", "only_way", "last"] as const;

export function yesSides(count: number, random: () => number = Math.random): boolean[] {
    const sides = Array.from({ length: count }, () => random() < 0.5);
    if (sides.every((left) => left === sides[0])) {
        const switched = Math.floor(random() * count);
        sides[switched] = !sides[switched];
    }
    return sides;
}

function ask(index: number, yesOnLeft: boolean): Promise<boolean> {
    return new Promise((resolve) => {
        const yes = { text: t("common.yes"), variant: "secondary" as const, onClick: () => resolve(true) };
        const no = { text: t("common.no"), variant: "secondary" as const, onClick: () => resolve(false) };
        showModal({
            title: `${t("settings.padlock.strict_permanent_title")} (${index + 1}/${QUESTIONS.length})`,
            body: [t(`dialogs.strict_permanent.${QUESTIONS[index]!}`), t("dialogs.strict_permanent.read")],
            warning: true,
            buttons: yesOnLeft ? [yes, no] : [no, yes],
            onDismiss: () => resolve(false)
        });
    });
}

export async function confirmPermanentStrict(): Promise<boolean> {
    for (const [index, yesOnLeft] of yesSides(QUESTIONS.length).entries()) {
        if (!(await ask(index, yesOnLeft))) return false;
    }
    return true;
}
