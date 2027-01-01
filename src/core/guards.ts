import { LIMITS } from "@/config";

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const isMember = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export const isName = (value: unknown): value is string => typeof value === "string" && value.trim() !== "" && value.length <= 50;

export const isGroupName = (value: unknown): value is AssetGroupItemName => typeof value === "string" && /^Item\w{1,40}$/.test(value);

export const isMemberList = (value: unknown): value is number[] =>
    Array.isArray(value) && value.length <= LIMITS.memberNumbersMax && value.every(isMember);
