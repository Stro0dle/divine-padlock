/**
 * Validation of untrusted payloads against decorated classes (class-validator).
 * Unknown properties are stripped; anything that is not a plain object is rejected.
 */
import "reflect-metadata";
import { plainToInstance, type ClassConstructor } from "class-transformer";
import { validate } from "class-validator";
import { logger } from "./log";

export type Schema<T extends object> = ClassConstructor<T>;

export async function validatePayload<T extends object>(schema: Schema<T>, data: unknown, label = schema.name): Promise<T | null> {
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        logger.debug(`Rejected ${label}: not an object`);
        return null;
    }
    try {
        const instance = plainToInstance(schema, data, { enableImplicitConversion: false });
        const errors = await validate(instance, { whitelist: true, forbidUnknownValues: true });
        if (errors.length > 0) {
            logger.debug(`Rejected ${label}:`, errors.map((error) => error.toString(false, false, undefined, true)).join("; "));
            return null;
        }
        return instance;
    } catch (error) {
        logger.debug(`Rejected ${label}:`, error);
        return null;
    }
}
