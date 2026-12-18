import { describe, expect, it } from "vitest";
import { absenceElapsed, absenceEndsAt, markSeen, mergeOwnerAbsence, sanitizeOwnerAbsence, type OwnerAbsenceState } from "@/core/ownerAbsence";
import { recoverSave } from "@/core/saveBackup";

const DAY = 24 * 60 * 60 * 1000;
const START = 1_700_000_000_000;

describe("owner absence", () => {
    it("never counts as absent without a seen time or server time", () => {
        expect(absenceElapsed({}, START)).toBe(false);
        expect(absenceElapsed({ ownerSeenAt: START }, null)).toBe(false);
    });

    it("lifts after 30 days", () => {
        expect(absenceEndsAt({ ownerSeenAt: START })).toBe(START + 30 * DAY);
        expect(absenceElapsed({ ownerSeenAt: START }, START + 30 * DAY - 1)).toBe(false);
        expect(absenceElapsed({ ownerSeenAt: START }, START + 30 * DAY)).toBe(true);
    });

    it("starts counting at the first load, and restarts for a new owner", () => {
        const state: OwnerAbsenceState = {};
        expect(markSeen(state, 7, START, false)).toBe(true);
        expect(state).toEqual({ ownerSeenAt: START, ownerSeenBy: 7 });
        expect(markSeen(state, 7, START + 10 * DAY, false)).toBe(false);
        expect(markSeen(state, 8, START + 10 * DAY, false)).toBe(true);
        expect(state).toEqual({ ownerSeenAt: START + 10 * DAY, ownerSeenBy: 8 });
    });

    it("keeps counting without an owner", () => {
        const state: OwnerAbsenceState = { ownerSeenAt: START, ownerSeenBy: 7 };
        expect(markSeen(state, undefined, START + DAY, false)).toBe(false);
        expect(state.ownerSeenAt).toBe(START);
    });

    it("refreshes at most once an hour when the owner is seen", () => {
        const state: OwnerAbsenceState = { ownerSeenAt: START, ownerSeenBy: 7 };
        expect(markSeen(state, 7, START + 60_000, true)).toBe(false);
        expect(markSeen(state, 7, START + 60 * 60_000, true)).toBe(true);
        expect(state.ownerSeenAt).toBe(START + 60 * 60_000);
    });

    it("pulls a seen time from the future back to now", () => {
        const state: OwnerAbsenceState = { ownerSeenAt: START + 100 * DAY, ownerSeenBy: 7 };
        expect(markSeen(state, 7, START, false)).toBe(true);
        expect(state.ownerSeenAt).toBe(START);
    });

    it("drops invalid values", () => {
        expect(sanitizeOwnerAbsence({ ownerSeenAt: -1, ownerSeenBy: "x" })).toEqual({});
        expect(sanitizeOwnerAbsence({ ownerSeenAt: START, ownerSeenBy: 7 })).toEqual({ ownerSeenAt: START, ownerSeenBy: 7 });
    });

    it("merges copies toward the latest sighting", () => {
        const target: Record<string, unknown> = { ownerSeenAt: START, ownerSeenBy: 7 };
        mergeOwnerAbsence(target, { ownerSeenAt: START + DAY, ownerSeenBy: 7 });
        expect(target).toEqual({ ownerSeenAt: START + DAY, ownerSeenBy: 7 });
        mergeOwnerAbsence(target, { ownerSeenAt: START - DAY });
        expect(target.ownerSeenAt).toBe(START + DAY);
    });

    it("undoes a save edited to fake an old sighting", () => {
        const saved = { padlock: { collarLockedTo: 7, ownerSeenAt: START - 90 * DAY, ownerSeenBy: 7 } };
        const backup = { collarLockedTo: 7, ownerSeenAt: START, ownerSeenBy: 7 };
        const { storage, edited } = recoverSave(saved, true, [backup]);
        expect(edited).toBe(true);
        expect((storage!.padlock as Record<string, unknown>).ownerSeenAt).toBe(START);
    });
});
