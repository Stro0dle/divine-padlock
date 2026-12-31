import { describe, expect, it } from "vitest";
import { BaseLock, canPutPadlock, canRemoteConnect, canSetKeyHolderRole, canUseBaseLock, hasKeyByRole, isBaseLock, isBaseLockApplicable, isRoleCompatibleWithBaseLock, KeyHolderRole, meetsRole, minimumRoleForBaseLock, NO_RELATIONSHIP, PutRole, Relationship, RemoteRole, resolveSafeBaseLock, soleKeyPermission, type BaseLockChangeContext, wornLock } from "@/core/roles";

const rel = (overrides: Partial<Relationship> = {}): Relationship => ({ ...NO_RELATIONSHIP, ...overrides });
const stranger = rel();
const self = rel({ isSelf: true });
const friend = rel({ isFriend: true });
const whitelisted = rel({ isWhitelisted: true });
const family = rel({ isFamily: true });
const lover = rel({ isLover: true });
const owner = rel({ isOwner: true });

describe("meetsRole", () => {
    it("ranks relationships: owner > lover > family > whitelist > friend > stranger", () => {
        expect(meetsRole("friend", whitelisted)).toBe(true);
        expect(meetsRole("whitelist", family)).toBe(true);
        expect(meetsRole("family", lover)).toBe(true);
        expect(meetsRole("lover", owner)).toBe(true);
        expect(meetsRole("lover", family)).toBe(false);
        expect(meetsRole("friend", stranger)).toBe(false);
        expect(meetsRole("public", stranger)).toBe(true);
    });

    it("fails closed on unknown roles", () => {
        expect(meetsRole("admin", owner)).toBe(false);
        expect(meetsRole("", owner)).toBe(false);
    });
});

describe("canPutPadlock", () => {
    it("always lets the wearer lock themselves", () => {
        expect(canPutPadlock(PutRole.OWNER, self)).toBe(true);
    });

    it("defaults to public", () => {
        expect(canPutPadlock(undefined, stranger)).toBe(true);
    });

    it.each([
        [PutRole.FRIEND, friend, true],
        [PutRole.FRIEND, stranger, false],
        [PutRole.WHITELIST, friend, false],
        [PutRole.WHITELIST, family, true],
        [PutRole.LOVER, family, false],
        [PutRole.LOVER, lover, true],
        [PutRole.OWNER, lover, false],
        [PutRole.OWNER, owner, true]
    ])("role %s with %o -> %s", (role, relationship, expected) => {
        expect(canPutPadlock(role, relationship)).toBe(expected);
    });
});

describe("hasKeyByRole", () => {
    it("never gives the wearer a key through a role", () => {
        for (const role of Object.values(KeyHolderRole)) {
            expect(hasKeyByRole(role, rel({ isSelf: true, isOwner: true }))).toBe(false);
        }
    });

    it("public means everyone except the wearer", () => {
        expect(hasKeyByRole(KeyHolderRole.PUBLIC, stranger)).toBe(true);
        expect(hasKeyByRole(undefined, stranger)).toBe(true);
    });

    it("family role is satisfied by family, lovers and owners only", () => {
        expect(hasKeyByRole(KeyHolderRole.FAMILY, whitelisted)).toBe(false);
        expect(hasKeyByRole(KeyHolderRole.FAMILY, family)).toBe(true);
        expect(hasKeyByRole(KeyHolderRole.FAMILY, owner)).toBe(true);
    });

    it("fails closed on corrupted roles", () => {
        expect(hasKeyByRole("bogus" as KeyHolderRole, owner)).toBe(false);
    });
});

describe("canSetKeyHolderRole", () => {
    it("lets the wearer pick any role and anyone pick public", () => {
        expect(canSetKeyHolderRole(KeyHolderRole.OWNER, self)).toBe(true);
        expect(canSetKeyHolderRole(KeyHolderRole.PUBLIC, stranger)).toBe(true);
    });

    it("requires the actor to satisfy the role they set", () => {
        expect(canSetKeyHolderRole(KeyHolderRole.LOVER, friend)).toBe(false);
        expect(canSetKeyHolderRole(KeyHolderRole.LOVER, lover)).toBe(true);
    });
});

describe("canRemoteConnect", () => {
    it("defaults to friends and includes stronger relationships", () => {
        expect(canRemoteConnect(undefined, friend)).toBe(true);
        expect(canRemoteConnect(undefined, owner)).toBe(true);
        expect(canRemoteConnect(undefined, stranger)).toBe(false);
    });

    it("respects stricter roles", () => {
        expect(canRemoteConnect(RemoteRole.LOVER, whitelisted)).toBe(false);
        expect(canRemoteConnect(RemoteRole.OWNER, owner)).toBe(true);
    });

    it("never connects to yourself", () => {
        expect(canRemoteConnect(RemoteRole.FRIEND, rel({ isSelf: true, isFriend: true }))).toBe(false);
    });
});

describe("base locks", () => {
    it("recognises base lock asset names", () => {
        expect(isBaseLock("OwnerPadlock")).toBe(true);
        expect(isBaseLock("MistressPadlock")).toBe(true);
        expect(isBaseLock("TimerPadlock")).toBe(false);
        expect(isBaseLock(undefined)).toBe(false);
    });

    it("enforces the minimum role of each base lock", () => {
        expect(minimumRoleForBaseLock(BaseLock.LOVERS)).toBe(KeyHolderRole.LOVER);
        expect(minimumRoleForBaseLock(BaseLock.LOVERS, KeyHolderRole.OWNER)).toBe(KeyHolderRole.OWNER);
        expect(minimumRoleForBaseLock(BaseLock.LOVERS, KeyHolderRole.FRIEND)).toBe(KeyHolderRole.LOVER);
        expect(minimumRoleForBaseLock(BaseLock.OWNER, KeyHolderRole.PUBLIC)).toBe(KeyHolderRole.OWNER);
        expect(minimumRoleForBaseLock(BaseLock.EXCLUSIVE)).toBe(KeyHolderRole.PUBLIC);
        expect(minimumRoleForBaseLock(BaseLock.EXCLUSIVE, KeyHolderRole.FAMILY)).toBe(KeyHolderRole.FAMILY);
    });

    it("reports role compatibility", () => {
        expect(isRoleCompatibleWithBaseLock(BaseLock.OWNER, KeyHolderRole.LOVER)).toBe(false);
        expect(isRoleCompatibleWithBaseLock(BaseLock.LOVERS, KeyHolderRole.OWNER)).toBe(true);
    });

    it("falls back to exclusive when the base lock cannot apply", () => {
        const single = { hasLovers: false, hasAfcLovers: false, isOwned: false };
        expect(isBaseLockApplicable(BaseLock.LOVERS, single)).toBe(false);
        expect(resolveSafeBaseLock(BaseLock.OWNER, single)).toBe(BaseLock.EXCLUSIVE);
        expect(resolveSafeBaseLock(BaseLock.OWNER, { ...single, isOwned: true })).toBe(BaseLock.OWNER);
        expect(resolveSafeBaseLock(undefined, single)).toBe(BaseLock.EXCLUSIVE);
    });

    it("keeps the lovers setting for AFC lovers, but wears an exclusive padlock BC accepts", () => {
        const afc = { hasLovers: false, hasAfcLovers: true, isOwned: false };
        expect(resolveSafeBaseLock(BaseLock.LOVERS, afc)).toBe(BaseLock.LOVERS);
        expect(wornLock(BaseLock.LOVERS, afc)).toBe(BaseLock.EXCLUSIVE);
        expect(wornLock(BaseLock.LOVERS, { ...afc, hasLovers: true })).toBe(BaseLock.EXCLUSIVE);
        expect(wornLock(BaseLock.LOVERS, { ...afc, hasLovers: true, hasAfcLovers: false })).toBe(BaseLock.LOVERS);
        expect(wornLock(BaseLock.OWNER, afc)).toBe(BaseLock.OWNER);
    });
});

describe("canUseBaseLock", () => {
    const ctx = (overrides: Partial<BaseLockChangeContext> = {}): BaseLockChangeContext => ({
        isSelf: false,
        actorIsPadlockOwner: true,
        actorOwnsWearer: false,
        isLoverPair: false,
        hasLovers: false,
        hasAfcLovers: false,
        isOwned: false,
        ...overrides
    });

    it("requires being the padlock owner or the wearer's owner", () => {
        expect(canUseBaseLock(BaseLock.EXCLUSIVE, ctx({ actorIsPadlockOwner: false }))).toBe(false);
        expect(canUseBaseLock(BaseLock.EXCLUSIVE, ctx({ actorIsPadlockOwner: false, actorOwnsWearer: true }))).toBe(true);
    });

    it("allows a lovers lock for lovers, the owner, or a wearer with lovers locking themselves", () => {
        expect(canUseBaseLock(BaseLock.LOVERS, ctx())).toBe(false);
        expect(canUseBaseLock(BaseLock.LOVERS, ctx({ isLoverPair: true }))).toBe(true);
        expect(canUseBaseLock(BaseLock.LOVERS, ctx({ isSelf: true, hasLovers: true }))).toBe(true);
    });

    it("allows an owner lock for the owner or an owned wearer locking themselves", () => {
        expect(canUseBaseLock(BaseLock.OWNER, ctx({ isLoverPair: true }))).toBe(false);
        expect(canUseBaseLock(BaseLock.OWNER, ctx({ isSelf: true, isOwned: true }))).toBe(true);
        expect(canUseBaseLock(BaseLock.OWNER, ctx({ actorOwnsWearer: true }))).toBe(true);
    });
});

describe("soleKeyPermission", () => {
    it("lets a whitelisted or closer applier turn it on directly", () => {
        for (const r of [whitelisted, family, lover, owner]) expect(soleKeyPermission(r, true)).toBe("allowed");
    });

    it("needs the wearer's consent for a public or friend applier", () => {
        expect(soleKeyPermission(stranger, true)).toBe("consent");
        expect(soleKeyPermission(friend, true)).toBe("consent");
    });

    it("is denied to the wearer and to anyone who did not apply the padlock", () => {
        expect(soleKeyPermission(self, true)).toBe("denied");
        expect(soleKeyPermission(owner, false)).toBe("denied");
        expect(soleKeyPermission(stranger, false)).toBe("denied");
    });
});
