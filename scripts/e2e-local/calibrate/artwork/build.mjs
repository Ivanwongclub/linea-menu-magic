// From the repo root: node scripts/e2e-local/calibrate/artwork/build.mjs MO05.obj output.html
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const read = path => readFileSync(path, "utf8");
const [pull, output] = process.argv.slice(2);
const sources = ["public/models/button-4hole.obj", "public/models/metal-badge.obj", pull].map(read);
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("demo.ts", import.meta.url))],
  bundle: true, minify: true, write: false,
  define: { ARTWORK: JSON.stringify(sources) },
});
writeFileSync(output, read(new URL("demo.html", import.meta.url)).replace("<!-- app -->",
  () => "<script type=\"text/plain\" id=\"font-license\">" + read("public/fonts/poppins-semibold.LICENSE.txt") + "</script><script>" + outputFiles[0].text.replace(/<\/script/gi, "<\\/script") + "</script>"));
