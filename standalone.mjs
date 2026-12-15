import fs from "node:fs";
import { execFileSync } from "node:child_process";
// ponytail: only the platform binary is vendored here (no esbuild JS package / .bin link)
const bin =
  process.env.ESBUILD ||
  ["node_modules/.bin/esbuild", `node_modules/@esbuild/${process.platform}-${process.arch}/bin/esbuild`].find(fs.existsSync);
fs.mkdirSync("dist", { recursive: true });
execFileSync(bin, [
  "src/main.ts",
  "--bundle",
  "--minify",
  "--loader:.css=text",
  "--define:import.meta.env.PROD=false",
  "--outfile=dist/game.js",
]);
const html = fs
  .readFileSync("index.html", "utf8")
  .replace(
    /<script>[\s\S]*?<\/script>\s*<script type="module".*?<\/script>/,
    () =>
      "<script>" +
      fs
        .readFileSync("dist/game.js", "utf8")
        .replaceAll("</script", "<\\/script") +
      "</script>",
  );
if (html.includes("location.replace") || html.includes("src/main.ts"))
  throw Error("Template mismatch");
for (let path of ["dist/index.html", "San GP.html"])
  fs.writeFileSync(path, html);
