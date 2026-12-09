import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";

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
        outfile: "./dist/bundle.js",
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

console.log(chalk.green("Build completed:\n"));
for (const file of fs.readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const { size } = fs.statSync(path.join(file.parentPath, file.name));
    console.log(`${chalk.magenta("+")} ${chalk.yellow(file.parentPath)}/${chalk.cyan(file.name)} ${chalk.grey(formatSize(size))}`);
}
console.log(chalk.grey(isDev ? "\nDevelopment build" : "\nProduction build (add --dev for a development build)"));
