# Divine Padlock

A [Bondage Club](https://www.bondage-europe.com/) mod that adds the **Divine Padlock**: a lock only its keyholders can open, and that puts itself back if removed without a key.

## Installation

**Tampermonkey (recommended, auto-updates):** install [Tampermonkey](https://www.tampermonkey.net/), open [ultimate-padlock.user.js](https://github.com/Stro0dle/ultimate-padlock/raw/main/ultimate-padlock.user.js) and click **Install**.

**Bookmark:** create a bookmark with this URL and click it each time Bondage Club is open:

```
javascript:(()=>{const s=document.createElement('script');s.crossOrigin='anonymous';s.src='https://stro0dle.github.io/ultimate-padlock/bundle.js?'+Date.now();document.head.appendChild(s);})();
```

Use only one of the two.

## Features

- **Padlock**: combination, timer, keyholders, note, penalty time for cheating, failed escapes and wrong combinations.
- **Single key**: only whoever placed it (and the wearer's owner) can open it.
- **Strict mode**: no cheats, no safeword escape, at least 7 days; can be made permanent.
- **Profiles and sync**: apply the same settings to several padlocks.
- **Log and alerts**: see who locked, changed or opened a padlock; keyholders are warned if it vanishes.
- **Remote wardrobe**: `/connect <member number>`.

Settings: **Preferences → Extensions → Divine Padlock**. Nobody can lock you until you allow it there.

## Development

```
pnpm install
pnpm dev      # local server
pnpm check    # typecheck, tests, build
```

Every push to `main` publishes the bundle to GitHub Pages.

## Credits

Special thanks to [leakf](https://www.deviantart.com/leakf) for the huge help and support throughout the making of this mod.

## License

GPL-3.0-or-later. See `LICENSE` and `NOTICE`.

Icons: [Font Awesome Free](https://fontawesome.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
