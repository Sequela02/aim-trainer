// Builds dist/index.html, one file that opens straight from disk.
//
//   node build.mjs              check the rules with Accord, regenerate web/generated, bundle
//   node build.mjs --bundle-only  bundle the web/generated already there
//
// Accord must be on PATH (or set ACCORD) with ACCORD_Z3 and ACCORD_CVC5 set; env.sh does that.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
const at = (...parts) => join(root, ...parts);

if (!process.argv.includes("--bundle-only")) {
  const accord = process.env.ACCORD ?? "accord";
  // Writes nothing unless every obligation is proved and every example passes.
  execFileSync(accord, ["build", at("rules"), "--out", at("web", "generated")], { stdio: "inherit" });
}

const bundle = await build({
  entryPoints: [at("web", "game.js")],
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  write: false,
});
const script = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

let html = readFileSync(at("web", "index.html"), "utf8");
html = html.replace(/url\("\.\.\/assets\/fonts\/([\w-]+\.woff2)"\)/g, (_, file) => {
  const data = readFileSync(at("assets", "fonts", file)).toString("base64");
  return `url("data:font/woff2;base64,${data}")`;
});
html = html.replace(
  '<script type="module" src="game.js"></script>',
  () => `<script>\n// Rules generated from rules/*.accord by accord build; Three.js is MIT-licensed.\n${script}</script>`,
);

mkdirSync(at("dist"), { recursive: true });
writeFileSync(at("dist", "index.html"), html);
console.log(at("dist", "index.html"));
