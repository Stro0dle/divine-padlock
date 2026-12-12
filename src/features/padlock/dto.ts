import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, registerDecorator, ValidateNested, type ValidationOptions } from "class-validator";
import { Type } from "class-transformer";
import { LIMITS } from "@/config";
import { isPenaltyMinutes } from "@/core/timerRules";
import { COMBINATION_TYPES, type CombinationType } from "@/core/combination";
import { BASE_LOCKS, KEY_HOLDER_ROLES, type BaseLock, type KeyHolderRole } from "@/core/roles";
import { isValidUnlockTime, type PadlockUpdate } from "@/core/updates";

/** Property-level custom validator receiving the whole object. */
function ValidateWith<T extends object>(check: (object: T) => boolean, options?: ValidationOptions) {
    return (object: T, propertyName: string) => {
        registerDecorator({
            name: "validateWith",
            target: object.constructor,
            propertyName,
            options,
            validator: {
                validate: (_value: unknown, args) => check(args!.object as T),
                defaultMessage: () => `${propertyName} is invalid`
            }
        });
    };
}

export function isItemGroupName(name: unknown): name is AssetGroupItemName {
    if (typeof name !== "string") return false;
    const group = AssetGroupGet("Female3DCG", name as AssetGroupName);
    return !!group && group.IsItem();
}

class CombinationDto {
    @IsIn([...COMBINATION_TYPES])
    type!: CombinationType;

    /** Empty string resets the combination. */
    @IsString()
    @MaxLength(LIMITS.passwordMaxLength)
    @Matches(/^[a-zA-Z0-9!@#$%^&*]*$/)
    value!: string;
}

export class PadlockUpdateDto implements PadlockUpdate {
    @IsOptional()
    @IsIn([...BASE_LOCKS])
    baseLock?: BaseLock;

    @IsOptional()
    @IsIn([...KEY_HOLDER_ROLES])
    minimumRole?: KeyHolderRole;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(LIMITS.memberNumbersMax)
    @IsInt({ each: true })
    memberNumbers?: number[];

    @IsOptional()
    @IsString()
    @MaxLength(LIMITS.noteMaxLength)
    note?: string;

    @IsOptional()
    @IsBoolean()
    preventCheatCommands?: boolean;

    @IsOptional()
    @IsBoolean()
    preventCheatButtons?: boolean;

    @IsOptional()
    @IsBoolean()
    opaque?: boolean;

    @IsOptional()
    @IsBoolean()
    soleKey?: boolean;

    @IsOptional()
    @IsBoolean()
    hideTimer?: boolean;

    @IsOptional()
    @IsBoolean()
    lockOutfit?: boolean;

    @IsOptional()
    @IsBoolean()
    onlineTimer?: boolean;

    @IsOptional()
    @IsBoolean()
    removeOnTimer?: boolean;

    @IsOptional()
    @ValidateWith((dto: PadlockUpdateDto) => isPenaltyMinutes(dto.penaltyMinutes))
    penaltyMinutes?: number;

    @IsOptional()
    @ValidateWith((dto: PadlockUpdateDto) => isValidUnlockTime(dto.unlockTime))
    unlockTime?: string;

    @IsOptional()
    @Type(() => CombinationDto)
    @ValidateNested()
    combinationToLock?: CombinationDto;

    @IsOptional()
    @IsString()
    @MaxLength(LIMITS.passwordMaxLength)
    combinationToUnlock?: string;
}

abstract class TargetedMessage {
    @IsInt()
    targetMemberNumber!: number;
}

export class PutPadlockMessage extends TargetedMessage {
    @ValidateWith((dto: PutPadlockMessage) => isItemGroupName(dto.groupName))
    groupName!: AssetGroupItemName;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(LIMITS.groupNamesMax)
    @ValidateWith((dto: PutPadlockMessage) => dto.groupNames === undefined || (Array.isArray(dto.groupNames) && dto.groupNames.every(isItemGroupName)))
    groupNames?: AssetGroupItemName[];
}

export class UpdatePadlockMessage extends TargetedMessage {
    @ValidateWith((dto: UpdatePadlockMessage) => isItemGroupName(dto.groupName))
    groupName!: AssetGroupItemName;

    @Type(() => PadlockUpdateDto)
    @ValidateNested()
    config!: PadlockUpdateDto;
}

export class SyncPadlocksMessage extends TargetedMessage {
    @IsArray()
    @ArrayMaxSize(LIMITS.groupNamesMax)
    @ValidateWith((dto: SyncPadlocksMessage) => Array.isArray(dto.groupNames) && dto.groupNames.every(isItemGroupName))
    groupNames!: AssetGroupItemName[];

    @Type(() => PadlockUpdateDto)
    @ValidateNested()
    settings!: PadlockUpdateDto;

    /** Padlock whose combination is reused when `settings` sets none. */
    @IsOptional()
    @ValidateWith((dto: SyncPadlocksMessage) => isItemGroupName(dto.inheritCombinationFrom))
    inheritCombinationFrom?: AssetGroupItemName;
}

export class CombinationMessage extends TargetedMessage {
    @ValidateWith((dto: CombinationMessage) => isItemGroupName(dto.groupName))
    groupName!: AssetGroupItemName;

    @IsString()
    @MaxLength(LIMITS.passwordMaxLength)
    combination!: string;
}

/** Answered with a {@link CombinationResultMessage}. */
export class VerifyCombinationMessage extends CombinationMessage {
    @IsString()
    @MaxLength(40)
    nonce!: string;
}

export class SoleKeyAnswerMessage extends TargetedMessage {
    @IsIn(["pending", "accepted", "refused"])
    answer!: "pending" | "accepted" | "refused";
}

export class CombinationResultMessage {
    @IsString()
    @MaxLength(40)
    nonce!: string;

    @IsIn(["ok", "wrong", "blocked", "none"])
    result!: "ok" | "wrong" | "blocked" | "none";
}
