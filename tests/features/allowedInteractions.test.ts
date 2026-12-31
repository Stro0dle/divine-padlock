import { beforeEach, describe, expect, it, vi } from "vitest";
import { setAllowedInteractions } from "@/features/allowedInteractions";

const queue = vi.fn();
const extreme = vi.fn();
const roomUpdate = vi.fn();
let difficulty = 0;
let inRoom = true;

beforeEach(() => {
    vi.clearAllMocks();
    difficulty = 0;
    inRoom = true;
    vi.stubGlobal("AllowedInteractions", { Everyone: 0, OwnerOnly: 5 });
    vi.stubGlobal("Difficulty", { EXTREME: 3 });
    vi.stubGlobal("Player", { AllowedInteractions: 2, PermissionItems: {}, GetDifficulty: () => difficulty });
    vi.stubGlobal("LoginExtremeItemSettings", extreme);
    vi.stubGlobal("ServerPackItemPermissions", () => ({ BlockItems: {} }));
    vi.stubGlobal("ServerAccountUpdate", { QueueData: queue });
    vi.stubGlobal("ServerPlayerIsInChatRoom", () => inRoom);
    vi.stubGlobal("ChatRoomCharacterUpdate", roomUpdate);
});

describe("setAllowedInteractions", () => {
    it("saves the level under both names, then shows it to the room", () => {
        setAllowedInteractions(5);
        expect(Player.AllowedInteractions).toBe(5);
        expect(queue).toHaveBeenCalledWith({ ItemPermission: 5, AllowedInteractions: 5, BlockItems: {} }, true);
        expect(queue.mock.invocationCallOrder[0]).toBeLessThan(roomUpdate.mock.invocationCallOrder[0]);
        expect(extreme).not.toHaveBeenCalled();
    });

    it("applies the Extreme difficulty item rules like the game", () => {
        difficulty = 3;
        setAllowedInteractions(0);
        expect(extreme).toHaveBeenCalledWith(true);
    });

    it("sends no room update outside a room", () => {
        inRoom = false;
        setAllowedInteractions(5);
        expect(roomUpdate).not.toHaveBeenCalled();
    });
});
