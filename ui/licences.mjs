// Writes vendor/ui/LICENSES.txt: the licence of every package that ends up in the bundles.
import { build } from "esbuild";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const { metafile } = await build({ entryPoints: ["ui/motion-libraries.js", "ui/scene.jsx"], bundle: true, minify: true, format: "esm", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, write: false, metafile: true, outdir: "x" });
const used = new Set();
for (const out of Object.values(metafile.outputs)) {
  for (const [file, { bytesInOutput }] of Object.entries(out.inputs)) {
    const at = file.lastIndexOf("node_modules/");
    if (at >= 0 && bytesInOutput) used.add(file.slice(0, at + 13) + file.slice(at + 13).match(/^(@[^/]+\/)?[^/]+/)[0]);
  }
}
const parts = [...used].sort().map((dir) => {
  const { name, version, license, author, repository } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const who = typeof author === "string" ? author : author?.name || "";
  const from = (typeof repository === "string" ? repository : repository?.url) || "";
  return `${name} ${version}\nLicence: ${license}\n${who ? `Author: ${who}\n` : ""}${from ? `Source: ${from}\n` : ""}\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : "The package has no licence file. Its licence is named above."}`;
});
writeFileSync("vendor/ui/LICENSES.txt", `${parts.join(`\n\n${"-".repeat(72)}\n\n`)}\n`);
console.log(`${parts.length} packages`);
