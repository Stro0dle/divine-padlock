# Divine Padlock

A [Bondage Club](https://www.bondage-europe.com/) mod that adds the **Divine Padlock**: a lock only its keyholders can open, and that puts itself back if removed without a key.

## Installation

**Tampermonkey (recommended, auto-updates):** install [Tampermonkey](https://www.tampermonkey.net/), open [divine-padlock.user.js](https://github.com/Stro0dle/divine-padlock/raw/main/divine-padlock.user.js) and click **Install**.

**FUSAM** (very easy to install, can be enabled for all accounts or only some)

**Bookmark:** create a bookmark with this URL and click it each time Bondage Club is open:

```
javascript:(()=>{const s=document.createElement('script');s.crossOrigin='anonymous';s.src='https://stro0dle.github.io/divine-padlock/bundle.js?'+Date.now();document.head.appendChild(s);})();
```

Use only one of the three.

## Getting started

1. Open **Preferences → Extensions → Divine Padlock** and choose who can lock you. Nobody can until you allow it there.
2. On an item, open the lock list and pick **Divine Padlock**.
3. Click the padlock and **Inspect the lock** to set it up: combination, timer, keyholders, note, protections.

A badge above a player's name shows they use Divine Padlock, with its version on hover.

## The padlock

Each padlock has its own settings:

- **Combination**: a password up to 64 characters (spaces allowed) or a PIN of 8 to 16 digits. Too many wrong tries lock it for a while.
- **Timer**: opens the padlock at a set date. Keyholders can extend it, shorten it, or hide the end date from the wearer. Options: count only while the wearer is online, remove the item when it ends.
- **Keyholders**: by role (friend, whitelist, family, lover, owner) or by member number.
- **Base lock**: Exclusive, Lovers, Owner or Mistress Padlock. Losing a lover or owner turns Lovers/Owner padlocks into Exclusive ones instead of removing them.
- **Penalty**: adds time for each cheat attempt, failed escape or wrong combination.
- **Note**: anyone inspecting the padlock can read it, the wearer too.
- **Hide the settings**: the wearer only sees which padlock it is and who placed it.
- **Block changing clothes** (general setting): while a Divine Padlock is worn, the wearer can't change their clothes, and a menu sets who else can. Clothes BC drops at login are put back.
- **Locked slots** (general setting): while a Divine Padlock is worn, what is in the chosen slots can't be taken off or swapped, even items that can't take a padlock. Their owner and whoever set the slots can still change them; a menu opens it to more people by status, and a list by member number.
- **Allowed interactions** (general setting): the game's own level, which can be locked. The owner sets it directly, others only if the wearer accepts and never to a level that would shut themselves out.
- **Protection**: block other mods' cheat buttons and commands (UBC, BCC, WCE, LCE, console...).
- **Log**: who locked or opened it, strict mode changes, and every blocked cheat attempt.
- **Profiles and sync**: save a setup as a profile and apply it to several padlocks at once.

## Keys

- **Single key**: only whoever placed the padlock can open it, plus the wearer's owner as a safety. Whitelist and closer turn it on directly; anyone else needs the wearer to accept.
- **Self-bondage**: on a padlock you put on yourself, you have 5 minutes to change or remove it. After that, you can't open it yourself.
- **Keyholders keep their padlocks**: if a padlock comes off without a recorded unlock, or the wearer's addon stops answering, it goes back on by itself.
- **Upgrade**: keyholders can turn the Owner, Lovers and Mistress Padlocks they placed into Divine Padlocks, with the same keyholders.

## Strict mode

- Cheat protections always on, passwords of 8 characters or more, and the safeword frees nothing: strict mode puts everything back right after it.
- It lasts at least 7 days, and as long as a Divine Padlock is worn.
- Only the wearer can make it permanent, after four confirmations, and gives up erasing their data. Their owner can turn strict mode on, off or lock it, and with a full collar lift the permanent mode if the wearer agrees.
- Keyholders can ask to turn it on or lock it; the wearer accepts each time.
- **Owner can't be changed**: full collar only, both must agree to turn it on and off.
- **Owner absence**: if the owner isn't seen for 30 days, "Owner can't be changed" and a strict mode set by the owner lift until they come back. A permanent strict mode never lifts this way.
- The owner can change the wearer's padlock settings from the profile page and lock them.

## Erase my data

Erasing also opens the Divine Padlocks you wear. Without one, or on Regular difficulty or lower, it is immediate. With one, it takes 3 days on Hardcore and 7 days on Extreme or in strict mode. Your owner and those who locked you are told, nobody can refuse, and only you can cancel. Once the wait is over, you have 48 hours to confirm. Settings, padlocks and log are all deleted, nothing is kept. In permanent strict mode, it is not possible.

## Remote wardrobe

`/rdress <member number>` lets allowed players change your outfit or restraints from another room. They can put a Divine Padlock on, inspect it, and undo their changes. The owner can turn it on and lock it.

## Commands

| Command | What it does |
|---|---|
| `/help dlock` | Lists every Divine Padlock command |
| `/dlock <member number or name>` | A Divine Padlock on every free lockable item |
| `/strict <member number> on \| off \| lock \| unlock \| unpermanent` | Change someone's strict mode |
| `/rdress <member number>` | Remote wardrobe |

## Languages

English, French, German, Spanish, Portuguese, Italian, Polish, Russian, Ukrainian, Chinese (Simplified and Traditional), Japanese, Korean and Vietnamese. Translations were made with AI, as I don't speak most of these languages: corrections are welcome.

## Limits

Everything runs in the wearer's browser, so nothing is fully cheat-proof: the aim is to make cheating hard and visible. Bondage Club's safeword itself is never modified: strict mode only puts everything back right after it.

## Development

```
pnpm install
pnpm dev      # local server
pnpm check    # typecheck, tests, build
```

Every push to `main` publishes the bundle to GitHub Pages.

Test builds go on the `dev` branch, published under `/dev`. Load them with the [dev userscript](https://github.com/Stro0dle/divine-padlock/raw/dev/divine-padlock-dev.user.js), with the normal one disabled.

## Credits

Special thanks to [leakf](https://www.deviantart.com/leakf) for the huge help and support throughout the making of this mod.

[DOGS](https://github.com/FurryZoi/Devious-Obligate-Great-Stuff) by FurryZoi was a big source of inspiration for this mod, and Divine Padlock first started from its code. I have since rewritten it entirely from scratch.

## License

GPL-3.0-or-later. See `LICENSE`.

Icons: [Font Awesome Free](https://fontawesome.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
