// Measures the AI reading with the visitor's own provider. Nothing is run before the click.
import { hostOf, provider, readWithAi } from "./ai-reading.js";
import { checkText } from "./documents.js";
import { plainText } from "./reading.js";

const $ = (id) => document.getElementById(id);
const GROUP = 10;
const PAUSE_MS = 4500; // Keeps under the free limit of common providers.
const using = provider({ baseUrl: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash" });
const flat = (t) => plainText(t).replace(/\s+/g, " ").trim().toLowerCase();

$("using").textContent = using ? `Provider: ${hostOf(using.baseUrl)}. Model: ${using.model}.` : "No AI key is set. Add one on the main page, under AI model settings, then open this page in the same tab.";
$("run").disabled = !using;

/** Same order every time, so two models get the same groups. */
function mix(list) {
  let seed = 20261229;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

$("run").addEventListener("click", async () => {
  $("run").disabled = true;
  try {
    const data = await (await fetch(new URL("../tests/data/unseen-2.json", import.meta.url))).json();
    const lines = mix([...data.bad.map((text) => ({ text, bad: true })), ...data.good.map((text) => ({ text, bad: false }))]);
    for (const line of lines) line.rules = (await checkText(line.text)).label.verdict !== "clear";
    const total = { groups: 0, failed: 0, retries: 0, dropped: 0, ms: 0 };
    let model = using.model;
    for (let at = 0; at < lines.length; at += GROUP) {
      const group = lines.slice(at, at + GROUP);
      $("progress").textContent = `Group ${at / GROUP + 1} of ${Math.ceil(lines.length / GROUP)}…`;
      total.groups += 1;
      try {
        const result = await readWithAi(group.map((l) => l.text).join("\n"), using);
        for (const line of group) line.ai = result.findings.some((f) => flat(line.text).includes(flat(f.quote)) || flat(f.quote).includes(flat(line.text)));
        total.retries += result.tries - 1; total.dropped += result.dropped; total.ms += result.ms; model = result.model;
      } catch (error) {
        total.failed += 1;
        for (const line of group) line.ai = null;
        $("progress").textContent = String(error.message).slice(0, 200);
        if (/key|401|403|quota/i.test(error.message)) throw error;
      }
      if (at + GROUP < lines.length) await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    const read = lines.filter((l) => l.ai !== null);
    const count = (bad, test) => read.filter((l) => l.bad === bad && test(l)).length;
    const bad = count(true, () => true); const good = count(false, () => true);
    const rows = [["Fixed rules", (l) => l.rules], ["AI", (l) => l.ai], ["Rules and AI together", (l) => l.rules || l.ai]].map(([name, test]) => ({ name, found: count(true, test), wrong: count(false, test) }));
    $("rows").replaceChildren(...rows.map((r) => { const tr = document.createElement("tr"); for (const [tag, words] of [["th", r.name], ["td", `${r.found} of ${bad}`], ["td", `${r.wrong} of ${good}`]]) { const cell = document.createElement(tag); if (tag === "th") cell.scope = "row"; cell.textContent = words; tr.append(cell); } return tr; }));
    const missed = read.filter((l) => l.bad && !l.rules && !l.ai).map((l) => l.text);
    $("missed").replaceChildren(...(missed.length ? missed : ["Nothing"]).map((words) => { const li = document.createElement("li"); li.textContent = words; return li; }));
    $("json").textContent = JSON.stringify({ date: new Date().toISOString().slice(0, 10), provider: hostOf(using.baseUrl), model, bad, good, rows, seconds_per_group: Number((total.ms / Math.max(1, total.groups - total.failed) / 1000).toFixed(1)), ...total, missed, wrongly_flagged_by_ai: read.filter((l) => !l.bad && l.ai).map((l) => l.text) }, null, 2);
    $("table").hidden = $("more").hidden = false;
    $("progress").textContent = total.failed ? `Done, but ${total.failed} of ${total.groups} groups failed and are left out.` : "Done.";
  } catch (error) {
    $("progress").textContent = `Stopped. ${String(error.message).slice(0, 200)}`;
  }
  $("run").disabled = false;
});
$("copy").addEventListener("click", () => navigator.clipboard.writeText($("json").textContent).then(() => { $("copy").textContent = "Copied"; }, () => { $("copy").textContent = "Select the text to copy it"; }));
