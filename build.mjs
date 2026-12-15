// Builds dist/index.html, one file that opens straight from disk.
//
//   node build.mjs              check the rules with Accord, regenerate round.ts, bundle
//   node build.mjs --bundle-only  bundle the round.ts already generated
//
// Accord must be on PATH (or set ACCORD) with ACCORD_Z3 and ACCORD_CVC5 set.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const at = (...parts) => join(root, ...parts);

if (!process.argv.includes("--bundle-only")) {
  const accord = process.env.ACCORD ?? "accord";
  // Writes nothing unless every obligation is proved and every example passes.
  execFileSync(accord, ["build", at("rules"), "--out", at("web", "generated")], { stdio: "inherit" });
}

const rules = stripTypeScriptTypes(readFileSync(at("web", "generated", "round.ts"), "utf8"))
  .replace(/^export /gm, "");
const game = readFileSync(at("web", "game.js"), "utf8").replace(/^import .*;\n/m, "");

let html = readFileSync(at("web", "index.html"), "utf8");
html = html.replace(/url\("\.\.\/assets\/fonts\/([\w-]+\.woff2)"\)/g, (_, file) => {
  const data = readFileSync(at("assets", "fonts", file)).toString("base64");
  return `url("data:font/woff2;base64,${data}")`;
});
const script = `<script type="module">\n// Generated from rules/round.accord by accord build.\n${rules}\n${game}</script>`;
html = html.replace('<script type="module" src="game.js"></script>', () => script);

mkdirSync(at("dist"), { recursive: true });
writeFileSync(at("dist", "index.html"), html);
console.log(at("dist", "index.html"));
