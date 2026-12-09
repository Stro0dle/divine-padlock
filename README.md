# Divine Padlock

A [Bondage Club](https://www.bondage-europe.com/) mod that adds the **Divine Padlock**: a lock only its keyholders can open, and that puts itself back if removed without a key.

## Installation

**Tampermonkey (recommended, auto-updates):** install [Tampermonkey](https://www.tampermonkey.net/), open [divine-padlock.user.js](https://github.com/Stro0dle/divine-padlock/raw/main/divine-padlock.user.js) and click **Install**.

**Bookmark:** create a bookmark with this URL and click it each time Bondage Club is open:

```
javascript:(()=>{const s=document.createElement('script');s.crossOrigin='anonymous';s.src='https://stro0dle.github.io/divine-padlock/bundle.js?'+Date.now();document.head.appendChild(s);})();
```

Use only one of the two.

## Features

- **Divine Padlock**: pick it in an item's lock list. Only keyholders can open it, and it comes back if removed without a key. Each padlock has:
  - a combination (long password or 6-digit PIN),
  - a timer that opens it at a set date, which keyholders can extend, shorten or hide from the wearer,
  - keyholders by role (friend, whitelist, family, lover, owner) or by member number,
  - a penalty that adds time for each cheat attempt, failed escape or wrong combination,
  - a note anyone inspecting it can read,
  - blocking of other mods' cheat buttons and commands.
- **Single key**: only whoever placed the padlock can open it, plus the wearer's owner as a safety. Whitelist and closer turn it on directly; anyone else needs the wearer to accept.
- **Self-bondage**: on a padlock you put on yourself, you have 5 minutes to set it up. After that, you can't open it yourself.
- **Strict mode**: cheat protections always on, long passwords only, and the safeword frees nothing. It lasts at least 7 days and while padlocked. The wearer can make it permanent; their owner can turn it on, off or lock it.
- **Hidden settings**: keyholders can hide the settings from the wearer, who still sees who placed the padlock.
- **Profiles and sync**: save a setup and apply it to several padlocks at once.
- **Log**: each padlock records who locked, changed or opened it, and every blocked cheat attempt.
- **Keyholder alerts**: whoever placed a padlock is warned if it disappears without a recorded unlock, with a button to lock it again.
- **Remote wardrobe**: `/rdress <member number>` lets allowed players change your outfit from another room.
- **Languages**: English, French, German, Spanish, Portuguese, Italian, Polish, Russian, Ukrainian, Chinese (Simplified and Traditional), Japanese, Korean and Vietnamese. Translations were made with AI, as I don't speak most of these languages: corrections are welcome.

Settings: **Preferences → Extensions → Divine Padlock**. Nobody can lock you until you allow it there.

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

## License

GPL-3.0-or-later. See `LICENSE` and `NOTICE`.

Icons: [Font Awesome Free](https://fontawesome.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
