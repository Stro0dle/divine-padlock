import { describe, expect, it } from "vitest";
import { AttemptLimiter, createStoredCombination, generateSalt, hashCombination, isCombinationReset, isValidCombination, sanitizeAttemptState, verifyCombination } from "@/core/combination";

describe("isValidCombination", () => {
    it("accepts 8 to 16 digits for a new PIN", () => {
        expect(isValidCombination("pin", "12345678")).toBe(true);
        expect(isValidCombination("pin", "1".repeat(16))).toBe(true);
        expect(isValidCombination("pin", "1234567")).toBe(false);
        expect(isValidCombination("pin", "1".repeat(17))).toBe(false);
        expect(isValidCombination("pin", "1234a678")).toBe(false);
    });

    it("accepts passwords of allowed characters and spaces up to 64 chars", () => {
        expect(isValidCombination("password", "Secret!@#")).toBe(true);
        expect(isValidCombination("password", "correct horse battery staple")).toBe(true);
        expect(isValidCombination("password", "a".repeat(64))).toBe(true);
        expect(isValidCombination("password", "a".repeat(65))).toBe(false);
        expect(isValidCombination("password", "tab\there")).toBe(false);
        expect(isValidCombination("password", "")).toBe(false);
    });

    it("treats blank values as a reset", () => {
        expect(isCombinationReset("   ")).toBe(true);
        expect(isCombinationReset("x")).toBe(false);
    });
});

const FAST = 1_000;

describe("hashing", () => {
    it("is salted: same value, different salt, different hash", async () => {
        const a = await hashCombination("123456", "salt-a", FAST);
        const b = await hashCombination("123456", "salt-b", FAST);
        expect(a).not.toBe(b);
        expect(a).toMatch(/^[0-9a-f]{64}$/);
    });

    it("depends on the iteration count (PBKDF2)", async () => {
        expect(await hashCombination("123456", "s", FAST)).not.toBe(await hashCombination("123456", "s", FAST + 1));
    });

    it("generates distinct random salts", () => {
        expect(generateSalt()).not.toBe(generateSalt());
        expect(generateSalt()).toMatch(/^[0-9a-f]{32}$/);
    });

    it("verifies a stored combination and records its iterations", async () => {
        const stored = await createStoredCombination("pin", "654321", FAST);
        expect(stored.type).toBe("pin");
        expect(stored.iterations).toBe(FAST);
        expect(await verifyCombination(stored, "654321")).toBe(true);
        expect(await verifyCombination(stored, "123456")).toBe(false);
        expect(await verifyCombination(stored, "")).toBe(false);
    });

    it("uses a slow hash by default", async () => {
        const stored = await createStoredCombination("password", "LongSecret1");
        expect(stored.iterations).toBeGreaterThanOrEqual(100_000);
        expect(await verifyCombination(stored, "LongSecret1")).toBe(true);
    });

    it("still reads legacy single-round SHA-256 hashes", async () => {
        const legacy = { type: "pin" as const, salt: "s", hash: await hashCombination("111111", "s", 0) };
        expect(await verifyCombination(legacy, "111111")).toBe(true);
        expect(await verifyCombination(legacy, "222222")).toBe(false);
    });

    it("rejects public combinations without hash", async () => {
        expect(await verifyCombination({ type: "pin" }, "123456")).toBe(false);
        expect(await verifyCombination(undefined, "123456")).toBe(false);
    });
});

describe("AttemptLimiter", () => {
    const options = (clock: { now: number | null }) => ({
        maxFailures: 3,
        windowMs: 1000,
        lockoutMs: 10_000,
        maxLockoutMs: 30_000,
        strikeResetMs: 100_000,
        maxKeys: 3,
        now: () => clock.now
    });

    it("locks a sender out after too many failures inside the window", () => {
        const clock = { now: 0 as number | null };
        const limiter = new AttemptLimiter({}, options(clock));
        limiter.recordFailure(42);
        limiter.recordFailure(42);
        expect(limiter.isBlocked(42)).toBe(false);
        limiter.recordFailure(42);
        expect(limiter.isBlocked(42)).toBe(true);
        expect(limiter.isBlocked(7)).toBe(false);
        clock.now = 9_999;
        expect(limiter.isBlocked(42)).toBe(true);
        clock.now = 10_000;
        expect(limiter.isBlocked(42)).toBe(false);
    });

    it("does not count failures spread beyond the window", () => {
        const clock = { now: 0 as number | null };
        const limiter = new AttemptLimiter({}, options(clock));
        for (let i = 0; i < 5; i++) {
            limiter.recordFailure(1);
            clock.now! += 600;
        }
        expect(limiter.isBlocked(1)).toBe(false);
    });

    it("doubles the lockout at each new lockout, up to the maximum", () => {
        const clock = { now: 0 as number | null };
        const limiter = new AttemptLimiter({}, options(clock));
        const lockOut = () => {
            for (let i = 0; i < 3; i++) limiter.recordFailure(1);
            const duration = limiter.blockedFor(1);
            clock.now! += duration;
            return duration;
        };
        expect([lockOut(), lockOut(), lockOut()]).toEqual([10_000, 20_000, 30_000]);
    });

    it("forgets strikes after a long quiet period", () => {
        const clock = { now: 0 as number | null };
        const limiter = new AttemptLimiter({}, options(clock));
        for (let i = 0; i < 3; i++) limiter.recordFailure(1);
        clock.now = 200_000;
        for (let i = 0; i < 3; i++) limiter.recordFailure(1);
        expect(limiter.blockedFor(1)).toBe(10_000);
    });

    it("persists in the given state object and survives a new instance (page reload)", () => {
        const clock = { now: 0 as number | null };
        const state = {};
        let changes = 0;
        const first = new AttemptLimiter(state, options(clock), () => changes++);
        for (let i = 0; i < 3; i++) first.recordFailure(5);
        expect(changes).toBe(3);
        const second = new AttemptLimiter(JSON.parse(JSON.stringify(state)), options(clock));
        expect(second.isBlocked(5)).toBe(true);
    });

    it("blocks everything while the trusted time is unknown", () => {
        const limiter = new AttemptLimiter({}, options({ now: null }));
        expect(limiter.isBlocked(1)).toBe(true);
    });

    it("clears history on success", () => {
        const limiter = new AttemptLimiter({}, options({ now: 0 }));
        limiter.recordFailure(1);
        limiter.recordFailure(1);
        limiter.recordSuccess(1);
        limiter.recordFailure(1);
        expect(limiter.isBlocked(1)).toBe(false);
    });

    it("keeps at most maxKeys senders", () => {
        const clock = { now: 0 as number | null };
        const state = {};
        const limiter = new AttemptLimiter(state, options(clock));
        for (let key = 1; key <= 5; key++) {
            clock.now = key;
            limiter.recordFailure(key);
        }
        expect(Object.keys(state).sort()).toEqual(["3", "4", "5"]);
    });

    it("does not run the check while blocked", async () => {
        const limiter = new AttemptLimiter({}, { ...options({ now: 0 }), maxFailures: 1 });
        expect(await limiter.attempt(1, async () => false)).toBe(false);
        let called = false;
        expect(await limiter.attempt(1, async () => { called = true; return true; })).toBe(false);
        expect(called).toBe(false);
    });
});

describe("sanitizeAttemptState", () => {
    it("drops malformed records and bad keys", () => {
        const state = sanitizeAttemptState({
            "12": { failures: [1, "x", 2], strikes: 2, blockedUntil: 50, lastFailure: 2 },
            "abc": { failures: [] },
            "13": "nope"
        });
        expect(state).toEqual({ "12": { failures: [1, 2], strikes: 2, blockedUntil: 50, lastFailure: 2 } });
        expect(sanitizeAttemptState(null)).toEqual({});
    });
});
