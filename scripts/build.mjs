import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const isDev = args.includes("--dev");
const channel = args.find((arg) => arg.startsWith("--channel="))?.slice("--channel=".length);
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const name = pkg.name;
const version = channel ? `${pkg.version}-${channel}` : pkg.version;

fs.rmSync("dist", { recursive: true, force: true });
fs.mkdirSync("dist");

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

try {
    await build({
        entryPoints: ["./src/index.ts"],
        bundle: true,
        sourcemap: true,
        minify: !isDev,
        keepNames: true,
        outfile: "./dist/main.js",
        loader: {
            ".ts": "ts",
            ".css": "text",
            ".png": "dataurl",
            ".svg": "dataurl",
            ".ttf": "dataurl"
        },
        platform: "browser",
        format: "iife",
        target: "es2022",
        tsconfig: "./tsconfig.json",
        legalComments: "none",
        define: {
            IS_DEV: JSON.stringify(isDev),
            __MOD_VERSION__: JSON.stringify(version)
        },
        banner: {
            js: `// ${name} v${version} — GPL-3.0-or-later
if (typeof window.ImportBondageCollege !== "function") {
  alert("Bondage Club not detected! Please only load this while Bondage Club is open.");
  throw "Dependency not met";
}`
        }
    });
} catch {
    process.exit(1);
}

const hash = crypto.createHash("sha1").update(fs.readFileSync("dist/main.js")).digest("hex").slice(0, 10);
const fallbackBase = `https://stro0dle.github.io/divine-padlock/${channel === "dev" ? "dev/" : ""}`;
fs.writeFileSync("dist/bundle.js", `// ${name} v${version} loader
(() => {
  "use strict";
  if (window.DivinePadlockLoader) return;
  window.DivinePadlockLoader = true;
  const base = document.currentScript?.src || ${JSON.stringify(fallbackBase)};
  const isLoaded = () => !!window.bcModSdk?.getModsInfo?.().some((mod) => mod.name === "Divine Padlock");
  const load = (attempt) => {
    if (isLoaded() || attempt > 20) return;
    const script = document.createElement("script");
    script.crossOrigin = "anonymous";
    script.src = new URL(\`main.js?h=${hash}\${attempt > 1 ? \`&r=\${Date.now()}\` : ""}\`, base).href;
    let settled = false;
    const retry = (reason, delay) => {
      if (settled || isLoaded()) return;
      settled = true;
      clearTimeout(stuck);
      console.warn(\`[Divine Padlock] load attempt \${attempt} \${reason}, retrying\`);
      setTimeout(() => load(attempt + 1), delay);
    };
    const stuck = setTimeout(() => retry("timed out", 0), 20000);
    script.onload = () => retry("ran without registering", 1000);
    script.onerror = () => {
      script.remove();
      retry("failed to download", Math.min(attempt * 3000, 15000));
    };
    document.head.appendChild(script);
  };
  load(1);
})();
`);

fs.writeFileSync("dist/version.json", JSON.stringify({ version }));

console.log(chalk.green("Build completed:\n"));
for (const file of fs.readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const { size } = fs.statSync(path.join(file.parentPath, file.name));
    console.log(`${chalk.magenta("+")} ${chalk.yellow(file.parentPath)}/${chalk.cyan(file.name)} ${chalk.grey(formatSize(size))}`);
}
console.log(chalk.grey(isDev ? "\nDevelopment build" : "\nProduction build (add --dev for a development build)"));
