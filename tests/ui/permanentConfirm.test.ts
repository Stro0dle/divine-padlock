import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModalOptions } from "@/sdk/ui/modal";

const showModal = vi.fn<(options: ModalOptions) => void>();
vi.mock("@/i18n", () => ({ t: (key: string) => key }));
vi.mock("@/sdk/ui/modal", () => ({ showModal }));
const { confirmPermanentStrict, yesSides } = await import("@/ui/components/permanentConfirm");

async function press(text: string): Promise<void> {
    showModal.mock.lastCall![0].buttons.find((button) => button.text === text)!.onClick!();
    await new Promise((resolve) => setTimeout(resolve));
}

beforeEach(() => showModal.mockClear());

describe("confirming a permanent strict mode", () => {
    it("moves Yes at least once, whatever the draw", () => {
        for (const draw of [0, 0.3, 0.6, 0.99]) expect(new Set(yesSides(4, () => draw)).size).toBe(2);
    });

    it("needs four yeses", async () => {
        const confirmed = confirmPermanentStrict();
        for (let asked = 1; asked <= 4; asked++) {
            expect(showModal).toHaveBeenCalledTimes(asked);
            await press("common.yes");
        }
        expect(await confirmed).toBe(true);
    });

    it("stops at the first no, or when the window is closed", async () => {
        const refused = confirmPermanentStrict();
        await press("common.yes");
        await press("common.no");
        expect(await refused).toBe(false);
        expect(showModal).toHaveBeenCalledTimes(2);
        const closed = confirmPermanentStrict();
        showModal.mock.lastCall![0].onDismiss!();
        expect(await closed).toBe(false);
    });
});
