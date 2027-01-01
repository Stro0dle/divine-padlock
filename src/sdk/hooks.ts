import { everyHookWorks, hook, HookPriority } from "./mod";
import { logger } from "./log";

export { everyHookWorks, hook, HookPriority };

type LooseHook = (args: any[], next: (args: any[]) => any) => any;

function resolveGlobal(path: string): unknown {
    return path.split(".").reduce<unknown>((obj, key) => (obj as Record<string, unknown> | undefined)?.[key], globalThis);
}

export function hookLoose(functionName: string, priority: HookPriority, callback: LooseHook): void {
    hook(functionName as never, priority, callback as never);
}

export function hookOptional(functionName: string, priority: HookPriority, callback: LooseHook): boolean {
    if (typeof resolveGlobal(functionName) !== "function") {
        if (IS_DEV) logger.warn(`Optional hook skipped, ${functionName} does not exist`);
        return false;
    }
    try {
        hook(functionName as never, priority, callback as never);
        return true;
    } catch (error) {
        logger.warn(`Optional hook skipped for ${functionName}:`, error);
        return false;
    }
}

interface ScopeFlag {
    readonly active: boolean
    run<T>(fn: () => T): T
}

export function createScopeFlag(): ScopeFlag {
    let depth = 0;
    return {
        get active() {
            return depth > 0;
        },
        run<T>(fn: () => T): T {
            depth++;
            let result: T;
            try {
                result = fn();
            } catch (error) {
                depth--;
                throw error;
            }
            if (result instanceof Promise) {
                return result.finally(() => {
                    depth--;
                }) as T;
            }
            depth--;
            return result;
        }
    };
}

interface Debounced {
    schedule(delayMs?: number): void
    cancel(): void
    flush(): void
}

export function debounce(action: () => void, defaultDelayMs: number): Debounced {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };
    return {
        schedule(delayMs = defaultDelayMs) {
            cancel();
            timer = setTimeout(() => {
                timer = null;
                action();
            }, delayMs);
        },
        cancel,
        flush() {
            if (timer === null) return;
            cancel();
            action();
        }
    };
}
