// How well do the fixed rules do on texts they were not written for? node tests/measure.mjs
import { readFile } from "node:fs/promises";
import { checkText } from "../js/documents.js";

export async function measure(file = "unseen-2.json") {
  const { bad, good } = JSON.parse(await readFile(new URL(`./data/${file}`, import.meta.url), "utf8"));
  const verdicts = async (list) => Promise.all(list.map(async (text) => ({ text, verdict: (await checkText(text)).label.verdict })));
  const [b, g] = await Promise.all([verdicts(bad), verdicts(good)]);
  return {
    bad: b.length, good: g.length,
    caught: b.filter((x) => x.verdict !== "clear").length,
    missed: b.filter((x) => x.verdict === "clear").map((x) => x.text),
    falseStop: g.filter((x) => x.verdict === "stop").map((x) => x.text),
    falseLook: g.filter((x) => x.verdict === "look").map((x) => x.text),
  };
}
if (process.argv[1]?.endsWith("measure.mjs")) console.log(JSON.stringify(await measure(process.argv[2]), null, 2));
