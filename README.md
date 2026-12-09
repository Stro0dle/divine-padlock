# Divine Lockpadlock

A [Bondage Club](https://www.bondage-europe.com/) mod (R134) that adds the **Divine Lockpadlock**: a lock only its keyholders can open, which puts itself back when someone removes it without a key.

## Installation

### Tampermonkey (recommended, updates automatically)

1. Install the [Tampermonkey](https://www.tampermonkey.net/) extension for your browser.
2. Open **[ultimate-padlock.user.js](https://github.com/Stro0dle/ultimate-padlock/raw/main/ultimate-padlock.user.js)** and click **Install**.
3. Open or reload Bondage Club. A toast confirms that Divine Lockpadlock is loaded.

### Bookmark (no extension)

Create a bookmark with this as its URL, then click it once Bondage Club is open (every time you load the game):

```
javascript:(()=>{const s=document.createElement('script');s.crossOrigin='anonymous';s.src='https://stro0dle.github.io/ultimate-padlock/bundle.js?'+Date.now();document.head.appendChild(s);})();
```

Do not use both at the same time.

## Features

- **Divine Lockpadlock**: choose it in the lock list of an item. Only keyholders can open it. If it is removed without a key, it comes back on its own. Per padlock you can set:
  - a combination (long password recommended, or a 6-digit PIN),
  - a timer that opens it at a given date (keyholders can add or remove time in one click and hide the date from the wearer),
  - a penalty: each cheat attempt by the wearer, each escape attempt (struggling or lock picking without the key), and each wrong combination entered by anyone (the wearer included), adds time to the timer (presets or a custom duration up to 30 days),
  - keyholders (minimum role, member numbers), a note,
  - protection against cheat commands and cheat mod buttons,
  - the BC base lock it uses (Exclusive, Lovers, Owner).
- **Profiles and syncing**: save a configuration and apply it to several padlocks at once.
- **Log**: the padlock's "Log" tab shows who put it, changed it or opened it (and how), restores and blocked cheat attempts.
- **Keyholder alerts**: whoever put a padlock on is warned in their chat, with a "re-lock" button, when it vanishes without a recorded unlock (the wearer's mod tells them how it came off, even once their key is gone).
- **Padlocks put on yourself**: you have 5 minutes to set them up (timer, keyholders, combination...); after that you cannot open or change them yourself, not even with their combination. When the wearer's mod is missing, stops answering or is switched off, only the player who put the padlock on is warned.
- **Strict mode** (in the settings): cheat protections always on, cheat commands of other mods blocked (room-exit commands such as `/leave` only while you could not leave normally), passwords of 8+ characters only, the mod cannot be switched off, the safeword frees nothing (BC's safeword still runs, then everything worn is put back right away), the item permission cannot be made stricter, the owner and keyholders cannot be blacklisted or ghosted, and the wearer cannot change their own outfit while wearing a Divine Lockpadlock.
  - Once turned on, it stays on for at least 7 days and while a padlock is worn.
  - The wearer can make it **permanent** at any time, even tied up or padlocked (only turning strict mode off is restricted): nobody can turn it off any more, and the wearer can no longer break their ownership (the owner can still release them). The account is then marked, and whoever put a padlock on the wearer is warned when the wearer is in a room without the mod (a web page cannot stop its own loader from being removed, so install it with Tampermonkey).
  - The wearer's BC owner can turn it on and off at any time (unless permanent), and lock it so the wearer cannot turn it off, whatever the wearer chose: padlock Overview or Protection page, or `/strict <member number> on|off|lock|unlock`.
  - Optional (wearer's choice): keyholders can lock it; then only that keyholder or the owner can unlock it (`/strict <member number> lock|unlock`).
- **Single key**: only whoever placed the padlock can unlock it; roles, member numbers and the combination stop working. Friends and closer turn it on directly; anyone else needs the wearer to accept a popup.
- **Opaque padlocks**: a blind wearer never sees their padlock's settings, and keyholders can hide them from the wearer with an option.
- **Remote wardrobe**: `/connect <member number>` lets allowed players dress you from another room.

Settings: **Preferences → Extensions → Divine Lockpadlock**. By default nobody can put a padlock on you until you enable it there.

### Anti-cheat

Everything runs in the wearer's browser, so nothing is 100% cheat-proof: the aim is to make cheating hard and visible.

| Protection | Where |
|---|---|
| "Enabled" is frozen (and forced back on at load) while a padlock is worn | `ui/screens/MainScreen.ts`, `storage/index.ts` |
| Combinations hashed with PBKDF2-SHA-256 (600k iterations); long passwords recommended over PINs | `core/combination.ts` |
| Wrong attempts persisted per sender, lockout doubles each time (1 min → 24 h), one attempt per packet | `core/combination.ts`, `features/padlock/actions.ts` |
| Timers use the server time (`ServerInfo` + monotonic clock), never the PC clock; no server time = timers wait | `core/trustedClock.ts`, `features/padlock/clock.ts` |
| Event log, readable by keyholders in the padlock's "Log" tab | `core/eventLog.ts`, `features/padlock/eventLog.ts` |
| Keyholder ledger stored on the keyholder's side: alerts on unexplained removals, missing or silent mod, protection off; "re-lock" button | `core/ledger.ts`, `features/padlock/keyholders.ts` |
| Strict mode | `core/updates.ts`, `features/padlock/registry.ts` |

The official BC safeword is left untouched on purpose.

## Development

The bundle is built and published to GitHub Pages (`https://stro0dle.github.io/ultimate-padlock/bundle.js`) by `.github/workflows/pages.yml` on every push to `main`; the userscript only loads it.

### Commands

| Command | Purpose |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Local server on `http://localhost:8000` (`r` rebuild, `i` install the loader userscript) |
| `pnpm build` / `pnpm build:dev` | Build `dist/bundle.js` (minified / dev) |
| `pnpm typecheck` | TypeScript against the BC R134 stubs |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm check` | typecheck + tests + build |

### Architecture

```
src/
  config.ts            Mod identity (name, key, asset/screen names), timings, limits
  index.ts             Bootstrap (own SDK, see below) and feature loading
  sdk/                 Divine Lockpadlock SDK: the mod framework (see "SDK")
  core/                Pure logic, no BC globals -> unit tested in tests/core
    roles.ts           Permission rules (put / key holder / remote roles, base locks)
    combination.ts     PBKDF2 hashing, validation, persisted attempt limiter
    trustedClock.ts    Server-anchored clock (timers ignore the PC date)
    eventLog.ts        Padlock event log (append, validate, explain removals)
    ledger.ts          Keyholder ledger (which padlocks vanished)
    updates.ts         Validation of padlock configuration updates
    syncGroups.ts      Synced-configuration list operations
    snapshot.ts        Public (secret-free) storage snapshot + validation of received data
    items.ts           Item comparison (properties, craft, colours)
    cooldown.ts        Restore-loop safety cooldown
    translator.ts      Translation lookup
    types.ts           Storage schema
  storage/             Save/load (ExtensionSettings) and room sync of the storage
  features/
    padlock/           The Divine Lockpadlock
      asset.ts           Lock asset registration
      registry.ts        Padlock entries + key / permission checks
      relations.ts       BC characters -> core relationship model
      marker.ts          Item marker (Property.UltimatePadlock)
      lockItem.ts        Applying base locks, rebuilding items, appearance push
      enforcement.ts     Restore loop, unlock timers, tamper watchdog
      actions.ts         Updates, sync, combinations, unlocking
      network.ts / dto.ts  Packets and their validation schemas
      integration.ts     BC hooks (lock/unlock, menus, icons, bundles, room sync)
      antiCheat.ts       "Prevent cheat buttons/commands" hooks
      clock.ts           Trusted time from BC's ServerInfo
      eventLog.ts        Wearer's event log
      keyholders.ts      Ledger, alerts, pings, re-lock, log requests
      inspect.ts         Custom inspect screen
      roomBadge.ts       Badge drawn above Divine Lockpadlock users
    remoteControl/     /connect
  ui/                  Settings menu, screens (settings window, padlock editor), sync selection, components
  i18n/                Bundled translations (en, ru, cn: Simplified Chinese, also used for tw)
tests/                 Vitest
```

## SDK (`src/sdk/`)

The mod runs on its own small framework. Hooks are registered through the community
[`bondage-club-mod-sdk`](https://github.com/Jomshir98/bondage-club-mod-sdk) (MIT), the shared
registry every BC mod uses so hooks from different mods chain instead of clashing; everything
else is written here. `src/sdk/` never imports from the mod: name, key and version are passed to
`bootstrap()`.

| File | Role |
| --- | --- |
| `bootstrap.ts` | Registration, keyboard routing for SDK screens, `onReady` once logged in |
| `mod.ts` | `registerMod`, `hook`, `HookPriority`, `callOriginal` |
| `protocol.ts` | Wire format (pure, tested): hidden-message packets, beep envelopes, request correlation, per-sender queue |
| `messaging.ts` | `onPacket` / `sendPacket`, `request` / `onRequest` (room packets or secret beeps), `sendAction`, `sendLocal` |
| `validation.ts` | Validates payloads against class-validator DTOs (unknown fields stripped) |
| `characters.ts`, `async.ts`, `log.ts` | Nickname / character lookup / item names, `waitFor`, logger |
| `ui/screen.ts` | `Screen` base class: shell (header, side navigation, pages), widgets (switches, segmented choices, cards); every element and listener is released on unload |
| `ui/layout.ts` | Canvas (2000×1000) → page coordinates (pure, tested) |
| `ui/toasts.ts`, `ui/dialogs.ts`, `ui/modal.ts`, `ui/styles.ts` | Notifications, confirm / prompt, modal, Apple-style stylesheet (`--up-*` CSS variables) |
| `ui/icons.ts` | Font Awesome icon definitions rendered as inline SVG |

Messaging notes: incoming packets are taken by a BC "pre" chat handler (they never reach the
chat log), validated, then handled one at a time per sender (handlers may be async). A response
to a request is only accepted from the player it was sent to. `sendLocal` inserts strings as
text, never HTML.

### Renaming the mod

Every identifier (display name, storage/network key, asset name, screen name, dialog prefix)
comes from `src/config.ts`. Changing `MOD_KEY` or `PADLOCK_ASSET_NAME` makes the mod
incompatible with players using the previous values and orphans saved data.

### Adding a language

Add `src/i18n/locales/<code>.json` (same keys as `en.json`) and register it in
`src/i18n/index.ts`. Missing keys fall back to English; `tests/i18n.test.ts` checks that every
key used in the code exists.

## License

GPL-3.0-or-later. See `LICENSE` and `NOTICE`.

Icons: [Font Awesome Free](https://fontawesome.com) by Fonticons, Inc., licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
