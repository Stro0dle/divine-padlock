/**
 * Padlock combinations (PIN codes / passwords).
 *
 * Security model: the salted hash of a combination only lives in the wearer's own storage.
 * It is never broadcast (see `buildPublicSnapshot`); other players verify a combination by
 * asking the wearer, who rate-limits wrong attempts with an {@link AttemptLimiter}.
 *
 * The wearer still holds the hash, so a determined wearer can try combinations offline from
 * the browser console. PBKDF2 makes each guess slow: a long password is out of reach, a
 * 6-digit PIN only takes longer (hours instead of a second).
 */
import { LIMITS } from "../config";

export type CombinationType = "pin" | "password";
export const COMBINATION_TYPES: readonly CombinationType[] = ["pin", "password"];

/** Combination as stored by the wearer. */
export interface StoredCombination {
    type: CombinationType
    hash: string
    salt: string
    /** PBKDF2 iterations; absent on legacy single-round SHA-256 hashes. */
    iterations?: number
}

/** Combination as other players see it: only whether one exists and its type. */
export interface PublicCombination {
    type: CombinationType
}

const PIN_PATTERN = new RegExp(`^\\d{${LIMITS.pinLength}}$`);
const PASSWORD_PATTERN = /^[a-zA-Z0-9!@#$%^&*]+$/;

export function isCombinationType(value: unknown): value is CombinationType {
    return value === "pin" || value === "password";
}

/** An empty (or blank) combination means "remove the combination". */
export function isCombinationReset(value: string): boolean {
    return value.trim() === "";
}

/** Whether `value` is a valid, non-empty combination of the given type. */
export function isValidCombination(type: CombinationType, value: string): boolean {
    if (type === "pin") return PIN_PATTERN.test(value);
    return value.length <= LIMITS.passwordMaxLength && PASSWORD_PATTERN.test(value);
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let hex = "";
    for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
    return hex;
}

export function generateSalt(): string {
    return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * Hashes a combination with PBKDF2-SHA-256. The iteration count makes every guess slow, so
 * trying all combinations offline (from the browser console) takes a long time.
 * `iterations = 0` is the legacy single SHA-256 round, kept only to read older padlocks.
 */
export async function hashCombination(value: string, salt: string, iterations: number = LIMITS.combinationHashIterations): Promise<string> {
    const encoder = new TextEncoder();
    if (iterations <= 0) {
        return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(`${salt}:${value}`)));
    }
    const key = await crypto.subtle.importKey("raw", encoder.encode(value), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations },
        key,
        256
    );
    return toHex(bits);
}

export async function createStoredCombination(
    type: CombinationType,
    value: string,
    iterations: number = LIMITS.combinationHashIterations
): Promise<StoredCombination> {
    const salt = generateSalt();
    return { type, salt, iterations, hash: await hashCombination(value, salt, iterations) };
}

/** Constant-time-ish comparison; avoids leaking how many leading characters matched. */
function safeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

export async function verifyCombination(stored: Partial<StoredCombination> | undefined, value: string): Promise<boolean> {
    if (!stored || typeof stored.hash !== "string" || typeof stored.salt !== "string") return false;
    if (typeof value !== "string" || value === "") return false;
    const iterations = Number.isSafeInteger(stored.iterations) && stored.iterations! > 0 ? stored.iterations! : 0;
    return safeEqual(await hashCombination(value, stored.salt, iterations), stored.hash);
}

/* ------------------------------ attempt limiter ------------------------------ */

/** Wrong attempts of one sender, persisted so reloading the page does not reset them. */
export interface AttemptRecord {
    /** Times of the recent wrong attempts (inside the window). */
    failures: number[]
    /** Number of lockouts in a row; each one doubles the next lockout. */
    strikes: number
    /** No attempt is accepted before this time. */
    blockedUntil: number
    lastFailure: number
}

export type AttemptState = Record<string, AttemptRecord>;

export interface AttemptLimiterOptions {
    maxFailures: number
    windowMs: number
    /** First lockout; doubles with every strike up to `maxLockoutMs`. */
    lockoutMs: number
    maxLockoutMs: number
    /** Strikes are forgotten after this long without a wrong attempt. */
    strikeResetMs: number
    /** Max senders remembered (anyone in the room can create one). */
    maxKeys: number
    /** Trusted time; `null` (unknown) blocks every attempt. */
    now: () => number | null
}

const DEFAULT_LIMITER: AttemptLimiterOptions = {
    maxFailures: LIMITS.combinationAttempts,
    windowMs: LIMITS.combinationAttemptWindow,
    lockoutMs: LIMITS.combinationLockout,
    maxLockoutMs: LIMITS.combinationMaxLockout,
    strikeResetMs: LIMITS.combinationStrikeReset,
    maxKeys: LIMITS.attemptRecordsMax,
    now: () => Date.now()
};

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Validates attempt records read from storage (drops anything malformed). */
export function sanitizeAttemptState(raw: unknown, maxKeys: number = LIMITS.attemptRecordsMax): AttemptState {
    const state: AttemptState = {};
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return state;
    for (const [key, value] of Object.entries(raw).slice(0, maxKeys)) {
        if (!/^\d{1,12}$/.test(key) || typeof value !== "object" || value === null) continue;
        const record = value as Record<string, unknown>;
        state[key] = {
            failures: Array.isArray(record.failures) ? record.failures.filter(isFiniteNumber).slice(-50) : [],
            strikes: isFiniteNumber(record.strikes) ? Math.max(0, Math.min(30, Math.floor(record.strikes))) : 0,
            blockedUntil: isFiniteNumber(record.blockedUntil) ? record.blockedUntil : 0,
            lastFailure: isFiniteNumber(record.lastFailure) ? record.lastFailure : 0
        };
    }
    return state;
}

/**
 * Limits wrong combinations per sender: after `maxFailures` inside `windowMs` the sender is
 * locked out, for twice as long at every new lockout. The state object is plain data meant to
 * be persisted; `onChange` is called whenever it changes.
 */
export class AttemptLimiter {
    private readonly options: AttemptLimiterOptions;

    constructor(
        private readonly state: AttemptState = {},
        options: Partial<AttemptLimiterOptions> = {},
        private readonly onChange: () => void = () => undefined
    ) {
        this.options = { ...DEFAULT_LIMITER, ...options };
    }

    /** Remaining lockout of `key` in ms (0 when not blocked, `Infinity` when time is unknown). */
    blockedFor(key: string | number): number {
        const now = this.options.now();
        if (now === null) return Number.POSITIVE_INFINITY;
        const record = this.state[String(key)];
        return record ? Math.max(0, record.blockedUntil - now) : 0;
    }

    isBlocked(key: string | number): boolean {
        return this.blockedFor(key) > 0;
    }

    recordFailure(key: string | number): void {
        const now = this.options.now();
        if (now === null) return;
        const id = String(key);
        const record = this.state[id] ?? { failures: [], strikes: 0, blockedUntil: 0, lastFailure: 0 };
        if (record.strikes > 0 && now - record.lastFailure > this.options.strikeResetMs) record.strikes = 0;
        record.failures = record.failures.filter((t) => t > now - this.options.windowMs && t <= now);
        record.failures.push(now);
        record.lastFailure = now;
        if (record.failures.length >= this.options.maxFailures) {
            record.strikes++;
            const lockout = this.options.lockoutMs * 2 ** Math.min(record.strikes - 1, 30);
            record.blockedUntil = now + Math.min(lockout, this.options.maxLockoutMs);
            record.failures = [];
        }
        this.state[id] = record;
        this.prune();
        this.onChange();
    }

    recordSuccess(key: string | number): void {
        const id = String(key);
        if (!(id in this.state)) return;
        delete this.state[id];
        this.onChange();
    }

    /** Forgets expired records and keeps at most `maxKeys` (the most recent). */
    prune(): void {
        const now = this.options.now();
        if (now === null) return;
        for (const [key, record] of Object.entries(this.state)) {
            const expired = record.blockedUntil <= now &&
                record.failures.every((t) => t <= now - this.options.windowMs) &&
                now - record.lastFailure > this.options.strikeResetMs;
            if (expired) delete this.state[key];
        }
        const keys = Object.keys(this.state);
        if (keys.length > this.options.maxKeys) {
            keys.sort((a, b) => this.state[a].lastFailure - this.state[b].lastFailure)
                .slice(0, keys.length - this.options.maxKeys)
                .forEach((key) => delete this.state[key]);
        }
    }

    /**
     * Runs `check` unless the key is blocked, and records the outcome.
     * Returns `false` without calling `check` when blocked.
     */
    async attempt(key: string | number, check: () => Promise<boolean>): Promise<boolean> {
        if (this.isBlocked(key)) return false;
        const ok = await check();
        if (ok) this.recordSuccess(key);
        else this.recordFailure(key);
        return ok;
    }
}
