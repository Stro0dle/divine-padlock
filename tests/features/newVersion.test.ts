import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sendLocal: vi.fn(), fetch: vi.fn() }));
vi.mock("@/config", async (original) => ({ ...(await original<object>()), MOD_VERSION: "1.31.0" }));
vi.mock("@/i18n", () => ({ t: (key: string, values: { version: string }) => `${key} ${values.version}` }));
vi.mock("@/storage", () => ({ modStorage: {}, saveStorage: vi.fn(), saveWasUnreadable: () => false }));
vi.mock("@/ui/components/changelogWindow", () => ({ showChangelog: vi.fn() }));
vi.mock("@/sdk/messaging", () => ({ sendLocal: mocks.sendLocal }));

const HALF_HOUR = 30 * 60_000;
const publish = (body: unknown) => mocks.fetch.mockResolvedValue({ json: async () => body });
const wait = () => vi.advanceTimersByTimeAsync(HALF_HOUR + 2_000);
let availableVersion: () => string | null;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    mocks.sendLocal.mockClear();
    vi.stubGlobal("fetch", mocks.fetch);
    vi.stubGlobal("document", { getElementById: () => ({}), createElement: () => ({ style: {} }) });
    const notice = await import("@/updateNotice");
    availableVersion = notice.availableVersion;
    notice.watchForNewVersion();
});

afterEach(() => vi.useRealTimers());

describe("new version", () => {
    it("is announced once, then again only for a newer one", async () => {
        publish({ version: "1.32.0" });
        await wait();
        await wait();
        expect(mocks.sendLocal).toHaveBeenCalledOnce();
        expect(mocks.sendLocal.mock.calls[0][0].textContent).toBe("changelog.available 1.32.0");
        expect(availableVersion()).toBe("1.32.0");
        publish({ version: "1.32.1" });
        await wait();
        expect(mocks.sendLocal).toHaveBeenCalledTimes(2);
    });

    it("compares numbers, not text", async () => {
        publish({ version: "1.100.0" });
        await wait();
        expect(availableVersion()).toBe("1.100.0");
    });

    it.each([{ version: "1.31.0" }, { version: "1.30.9" }, { version: "0.99.0" }, { version: "<b>9.9.9" }, {}, null])("ignores %j", async (body) => {
        publish(body);
        await wait();
        expect(mocks.fetch).toHaveBeenCalled();
        expect(mocks.sendLocal).not.toHaveBeenCalled();
    });

    it("tries again after a network failure", async () => {
        mocks.fetch.mockRejectedValue(new Error("offline"));
        await wait();
        expect(availableVersion()).toBeNull();
        publish({ version: "1.32.0" });
        await wait();
        expect(availableVersion()).toBe("1.32.0");
    });
});
