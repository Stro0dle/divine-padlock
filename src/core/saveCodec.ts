const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
const PREFIX = "~";
const SALT = 0x5f3c_a2d1;

function stream(seed: number): () => number {
    let state = (Math.imul(seed ^ SALT, 0x9e37_79b1) ^ 0x85eb_ca6b) >>> 0;
    return () => {
        state = (state + 0x6d2b_79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) % ALPHABET.length;
    };
}

function shift(text: string, seed: number, sign: 1 | -1): string | null {
    const next = stream(seed);
    let out = "";
    let previous = 0;
    for (const char of text) {
        const index = ALPHABET.indexOf(char);
        if (index === -1) return null;
        const offset = (next() + previous) % ALPHABET.length;
        const result = (index + sign * offset + ALPHABET.length) % ALPHABET.length;
        out += ALPHABET[result];
        previous = sign === 1 ? result : index;
    }
    return out;
}

export function hideSave(base64: string, seed: number): string {
    const hidden = shift(base64, seed, 1);
    return hidden === null ? base64 : PREFIX + hidden;
}

export function revealSave(raw: string, seed: number): string | null {
    if (!raw.startsWith(PREFIX)) return raw;
    return shift(raw.slice(PREFIX.length), seed, -1);
}
