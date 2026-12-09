/**
 * Smoke test of the built bundle: runs dist/bundle.js in a minimal fake Bondage Club page and
 * checks it registers with the mod SDK without throwing. Catches bundling problems (module
 * interop, top-level errors) that unit tests on the sources cannot see.
 */
import fs from "node:fs";
import vm from "node:vm";
import chalk from "chalk";

const code = fs.readFileSync("dist/bundle.js", "utf8");
const errors = [];
const noop = () => undefined;

const sandbox = {
    console: { log: noop, info: noop, debug: noop, warn: noop, error: (...args) => errors.push(args.map(String).join(" ")) },
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    TextEncoder, TextDecoder, URL, URLSearchParams, crypto, atob, btoa, structuredClone,
    alert: (message) => errors.push(`alert: ${message}`),
    performance: { now: () => 0 },
    // Bondage Club globals the bundle touches while loading.
    ImportBondageCollege: noop,
    GameVersion: "R134",
    GameKeyDown: noop,
    ChatRoomRegisterMessageHandler: noop,
    ServerAccountBeep: noop,
    CommonGetFontName: () => "Arial",
    ServerIsLoggedInAsync: () => new Promise(noop),
    ServerSend: noop,
    document: { head: { appendChild: noop }, createElement: () => ({ style: {}, setAttribute: noop, append: noop }) }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

try {
    vm.runInNewContext(code, sandbox, { filename: "bundle.js" });
    await new Promise((resolve) => setTimeout(resolve, 100));
} catch (error) {
    errors.push(`uncaught ${error?.name ?? "error"}: ${String(error?.message ?? error).slice(0, 300)}`);
}

const mods = sandbox.bcModSdk?.getModsInfo?.() ?? [];
if (!mods.some((mod) => mod.name === "Divine Lockpadlock")) errors.push(`mod not registered (registered: ${JSON.stringify(mods)})`);

if (errors.length > 0) {
    console.error(chalk.red("Bundle smoke test failed:"));
    for (const error of errors) console.error(chalk.red(`  - ${error}`));
    process.exit(1);
}
console.log(chalk.green("Bundle smoke test passed: the mod registers with the mod SDK."));
