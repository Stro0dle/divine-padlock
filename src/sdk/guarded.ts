import type { AnyFunction, PatchHook } from "bondage-club-mod-sdk";
import { logger } from "./log";

const reported = new Set<string>();

function report(name: string, error: unknown): void {
    const key = `${name}: ${error}`;
    if (reported.has(key)) return;
    reported.add(key);
    logger.error(`Error in the ${name} hook, the game goes on without it:`, error);
}

// Our errors stay out of the game. Errors from the game or from other mods pass through unchanged.
export function guarded<F extends AnyFunction>(name: string, callback: PatchHook<F>): PatchHook<F> {
    return (args, next) => {
        let passed: { value: ReturnType<F> } | null = null;
        let foreign: { error: unknown } | null = null;
        const track: typeof next = (nextArgs) => {
            try {
                passed = { value: next(nextArgs) };
                return passed.value;
            } catch (error) {
                foreign = { error };
                throw error;
            }
        };
        const recover = (error: unknown): ReturnType<F> => {
            if (foreign && foreign.error === error) throw error;
            report(name, error);
            return passed ? passed.value : next(args);
        };
        try {
            const result = callback(args, track);
            return (result as unknown) instanceof Promise ? result.catch(recover) : result;
        } catch (error) {
            return recover(error);
        }
    };
}
