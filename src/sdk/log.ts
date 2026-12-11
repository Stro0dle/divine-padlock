let prefix = "[mod]";

export function setLogPrefix(name: string): void {
    prefix = `[${name}]`;
}

const STYLE = "color:#8a5a1c;font-weight:bold";

export const logger = {
    log: (...args: unknown[]) => console.log(`%c${prefix}`, STYLE, ...args),
    warn: (...args: unknown[]) => console.warn(`%c${prefix}`, STYLE, ...args),
    error: (...args: unknown[]) => console.error(`%c${prefix}`, STYLE, ...args),
    debug: (...args: unknown[]) => {
        if (IS_DEV) console.debug(`%c${prefix}`, STYLE, ...args);
    }
};

/** Logs instead of throwing, so one failing start-up step does not stop the others. */
export function runStep(step: () => void): boolean {
    try {
        step();
        return true;
    } catch (error) {
        logger.error(`${step.name || "Start-up step"} failed:`, error);
        return false;
    }
}
