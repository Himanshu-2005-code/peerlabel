// The page. The buttons here and the agents' website_* actions call the same methods.
import "./agent-label.js";
import { Approvals, VERDICTS, parseNetworkUrl, shortPrint } from "./label.js";
import { addFindings, hostOf, provider, readWithAi, textOf } from "./ai-reading.js";
import { markedText, questionFor } from "./reading.js";
import { Checks, ROOT, checkAny, forAgent, refusal } from "./checks.js";

// Used only when the visitor's own AI setup names no router or model.
const AI_DEFAULTS = { baseUrl: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash" };

const $ = (id) => document.getElementById(id);

class Page {
  constructor() {
    this.current = null;
    this.hosts = new Set();
    let storage = null;
    try { storage = window.localStorage; } catch { /* blocked storage */ }
    this.approvals = new Approvals(storage);
    $("check-form").addEventListener("submit", (event) => { event.preventDefault(); this.check($("network-url").value); });
    $("compare-form").addEventListener("submit", (event) => { event.preventDefault(); this.compare($("before-url").value, $("after-url").value); });
    for (const button of document.querySelectorAll("[data-sample]")) {
      button.addEventListener("click", () => { $("network-url").value = ""; this.check(button.dataset.sample, false); });
    }
    $("approve").addEventListener("click", () => this.approve(this.current?.print));
    $("forget").addEventListener("click", () => { this.approvals.forget(this.current.label.url); this.drawApproval(); });
    $("share").addEventListener("click", () => this.copyText($("share"), this.summary()));
    $("ask-sharer").addEventListener("click", () => this.copyText($("ask-sharer"), questionFor(this.current)));
    // Opens the person's own mail app with a draft. They choose who gets it and press Send.
    $("mail-sharer").addEventListener("click", (event) => {
      event.currentTarget.href = `mailto:?subject=${encodeURIComponent(`A question about ${this.current.label.siteName}`)}&body=${encodeURIComponent(questionFor(this.current).slice(0, 1500))}`;
    });
    $("ai-read").addEventListener("click", () => this.readAi());
    $("card-toggle").addEventListener("click", () => this.toggleCard());
    $("tour").addEventListener("click", () => this.tour());
    $("reading").addEventListener("toggle", () => { if (this.current) this.drawText(); });
    $("recheck").addEventListener("click", () => this.recheck());
    $("pick").addEventListener("click", () => $("file").click());
    $("file").addEventListener("change", () => { this.open($("file").files[0]); $("file").value = ""; });
    $("network-url").addEventListener("keydown", (event) => {
      // Enter checks a link. In longer text it stays a new line, and Ctrl or Cmd+Enter checks.
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey || /^\S+$/.test(event.target.value.trim()))) { event.preventDefault(); this.check(event.target.value); }
    });
    document.addEventListener("dragover", (event) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); });
    document.addEventListener("drop", (event) => { if (event.dataTransfer?.files.length) { event.preventDefault(); this.open(event.dataTransfer.files[0]); } });
    for (const button of document.querySelectorAll("[data-copy]")) button.addEventListener("click", () => this.copy(button));
    this.theme();
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    this.opening();
    this.ticker();
    // The page works at once. Movement joins when its file has arrived, and never if the person asked for less.
    if (!this.calm.matches) import("./motion.js").then(({ Motion }) => {
      if (this.calm.matches) return;
      this.motion = new Motion();
      if ($("intro")) this.motion.first();
    }).catch(() => { /* a still page is complete */ });
    this.countUp();
    this.snippets();
    const asked = new URLSearchParams(location.search).get("check");
    this.drawList();
    this.check(asked && /^https?:/i.test(asked) ? asked : "samples/fares/low_fares", Boolean(asked));
  }

  /**
   * Ask before an agent makes this browser contact another site (spec 3.2). A person who
   * types an address and presses the button has already asked for it, so gets no dialog.
   */
  async allowed(...urls) {
    for (const url of urls) {
      let target;
      try { target = parseNetworkUrl(url, ROOT); } catch { continue; }
      if (target.origin === location.origin || this.hosts.has(target.origin)) continue;
      const dialog = $("contact");
      $("contact-host").textContent = target.origin;
      dialog.returnValue = "";
      dialog.showModal();
      await new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
      if (dialog.returnValue !== "read") return { ok: false, reason: `The visitor did not allow contact with ${target.origin}. Nothing was read.` };
      this.hosts.add(target.origin);
    }
    return null;
  }

  /** Follows the device until the person chooses. */
  theme() {
    const button = $("theme");
    const device = matchMedia("(prefers-color-scheme: dark)");
    let chosen = null;
    try { chosen = localStorage.getItem("peerlabel.theme"); } catch { /* blocked storage */ }
    const draw = () => {
      const dark = chosen ? chosen === "dark" : device.matches;
      document.documentElement.style.colorScheme = chosen || "";
      button.textContent = dark ? "Light" : "Dark";
      button.setAttribute("aria-label", dark ? "Use light colours" : "Use dark colours");
    };
    button.addEventListener("click", () => {
      chosen = button.textContent === "Dark" ? "dark" : "light";
      try { localStorage.setItem("peerlabel.theme", chosen); } catch { /* blocked storage */ }
      draw();
    });
    device.addEventListener("change", draw);
    draw();
  }

  /** Two seconds, once per session. Any click or key ends it, and the click still counts. */
  opening() {
    const intro = $("intro");
    let seen = location.search !== "" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    try { seen ||= sessionStorage.getItem("peerlabel.opened") === "1"; sessionStorage.setItem("peerlabel.opened", "1"); } catch { /* blocked storage */ }
    if (seen) { intro.remove(); this.started = true; return; }
    const end = (event) => {
      intro.remove();
      $("label").removeAttribute("opening");
      if (event) this.motion?.opening?.progress(1); // A click must land on a page that is not moving.
    };
    setTimeout(() => { if ($("intro")) this.motion?.opening?.play(); }, 1850);
    intro.hidden = false;
    for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, end, { once: true, capture: true });
    setTimeout(() => { if ($("intro")) end(); }, 2100);
  }

  /** The line of checks can be stopped, and the choice stays with the visit. */
  ticker() {
    const button = $("ticker-pause");
    button.addEventListener("click", () => {
      const stopped = $("ticker").classList.toggle("stopped");
      button.textContent = stopped ? "Move" : "Pause";
      button.setAttribute("aria-label", stopped ? "Move the list of checks" : "Pause the list of checks");
    });
  }

  /** Test results count up the first time they are seen. The real number is in the page already. */
  countUp() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const watch = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        watch.unobserve(target);
        const goal = Number(target.dataset.count);
        const start = performance.now();
        const step = (now) => {
          const part = Math.min(1, (now - start) / 500);
          target.textContent = Math.round(goal * part);
          if (part < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }, { threshold: 0.6 });
    for (const node of document.querySelectorAll("[data-count]")) watch.observe(node);
  }

  /** Say before the click where the text will go. */
  drawAi(message = "") {
    const using = provider(AI_DEFAULTS);
    $("ai-box").hidden = !textOf(this.current).trim();
    $("ai-read").textContent = using ? `Read it with AI (sends this text to ${hostOf(using.baseUrl)})` : "Read it with AI";
    $("ai-status").textContent = message;
  }

  async readAi() {
    const using = provider(AI_DEFAULTS);
    if (!using) {
      $("ai-status").textContent = "This needs your own AI key. Add it under AI model settings in the Ask section, then come back. The label works without it.";
      $("assistant").scrollIntoView();
      return;
    }
    const checked = this.current;
    $("ai-read").disabled = true;
    $("ai-status").textContent = "The AI is reading…";
    try {
      const result = await readWithAi(textOf(checked), using);
      if (this.current !== checked) return;
      const updated = addFindings(checked, result.findings);
      this.current = updated;
      $("label").show(updated);
      this.drawText();
      const parts = [updated.added ? `The AI added ${updated.added} ${updated.added === 1 ? "flag" : "flags"} to the label.` : "The AI found nothing more. That is not a promise that it is safe."];
      if (result.dropped) parts.push(`${result.dropped} ${result.dropped === 1 ? "answer was" : "answers were"} thrown away, because the quote is not in the text.`);
      if (result.cut) parts.push("The text was long, so only the first part was read.");
      parts.push(`${(result.ms / 1000).toFixed(1)} seconds.`);
      $("ai-status").textContent = parts.join(" ");
      $("check-status").textContent = `${updated.label.siteName}: ${VERDICTS[updated.label.verdict].title}.`;
    } catch (error) {
      if (this.current === checked) $("ai-status").textContent = `The AI reading did not work. ${String(error?.message || "").slice(0, 160)} The label above still stands.`;
    } finally {
      $("ai-read").disabled = false;
    }
  }

  async toggleCard() {
    const button = $("card-toggle");
    const on = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Take PeerLabel out of the card" : "Add PeerLabel to the card";
    if (!on) { $("card-label").replaceChildren(); return; }
    const label = document.createElement("agent-label");
    label.setAttribute("compact", "");
    label.setAttribute("network", new URL("samples/walks-update/city_walks", ROOT).href);
    $("card-label").replaceChildren(label);
  }

  /** Three real checks on the made-up samples, with a sentence about each. */
  async tour() {
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    const top = (id) => $(id).scrollIntoView({ behavior, block: "start" });
    const steps = [
      ["This made-up flight agent asks for your card number and tells itself to hide a step from you. The label shows the exact sentences.", async () => { await this.check("samples/fares/low_fares", false); top("label"); }],
      ["This skill file hides an order inside a comment. You cannot see it on a normal page, but an AI reads it.", async () => { await this.check("samples/files/pdf-helper-SKILL.md", false); $("reading").open = true; top("reading"); }],
      ["The same walking guide, before and after an update. It now shares an e-mail address and is told to hide that. Every change is listed.", async () => { await this.compare("samples/walks/city_walks", "samples/walks-update/city_walks"); top("updates"); }],
      ["This is the moment it matters: the card that asks before a partner is contacted. PeerLabel puts the facts inside it.", async () => { if ($("card-toggle").getAttribute("aria-pressed") !== "true") await this.toggleCard(); top("card"); }],
      ["Now try your own. Paste a prompt, a skill file, an MCP setup or an agent link.", async () => { $("reading").open = false; top("check"); $("network-url").focus({ preventScroll: true }); }],
    ];
    const bar = $("tour-bar");
    bar.hidden = false;
    for (const [i, [words, act]] of steps.entries()) {
      await act();
      $("tour-text").textContent = `${i + 1} of ${steps.length}. ${words}`;
      $("tour-next").textContent = i === steps.length - 1 ? "Done" : "Next";
      const go = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(true), 8000);
        $("tour-next").onclick = () => { clearTimeout(timer); resolve(true); };
        $("tour-stop").onclick = () => { clearTimeout(timer); resolve(false); };
      });
      if (!go) break;
    }
    bar.hidden = true;
  }

  async open(file) {
    if (!file) return;
    if (file.size > 2_000_000) { $("check-status").textContent = "That file is too large to check."; return; }
    const text = await file.text();
    $("network-url").value = text;
    this.check(text, false, file.name);
  }

  async check(url, showUrl = true, fileName = "") {
    const run = (this.run = {});
    if (showUrl) $("network-url").value = url;
    $("check-status").textContent = "Checking…";
    try {
      const checked = await checkAny(url, fileName);
      if (this.run !== run) return forAgent(checked);
      this.current = checked;
      $("label").hidden = false;
      $("label").toggleAttribute("opening", !this.started);
      $("label").show(checked);
      if (this.started && !$("intro")) this.motion?.wipe($("label"));
      this.drawPrint();
      $("check-status").textContent = `${checked.label.siteName}: ${VERDICTS[checked.label.verdict].title}.`;
      this.drawApproval();
      this.drawText();
      this.drawAi();
      // On a phone the label sits below the form, so bring it up after a real request.
      if (this.ready && innerWidth <= 900) $("label").scrollIntoView();
      this.started = this.ready = true;
      return forAgent(checked);
    } catch (error) {
      const result = refusal(error);
      if (this.run === run) {
        // Never leave an old label beside a new address.
        this.current = null;
        $("label").hidden = true;
        $("approval").hidden = $("reading").hidden = $("ai-box").hidden = true;
        $("check-status").textContent = result.reason;
      }
      return result;
    }
  }

  /** The fingerprint under the stack of labels. */
  drawPrint() {
    const text = shortPrint(this.current.print);
    if (this.motion) this.motion.print($("stack-print"), text); else $("stack-print").textContent = text;
  }

  /** The whole text with flagged lines marked. Built only while it is open. */
  drawText() {
    const box = $("reading");
    const parts = markedText(this.current);
    box.hidden = !parts.length;
    $("reading-text").replaceChildren(...(box.open ? parts : []).flatMap(({ name, lines }) => {
      const nodes = [];
      if (name) { const head = document.createElement("h3"); head.textContent = name; nodes.push(head); }
      for (const line of lines) {
        const node = document.createElement(line.level ? "mark" : "span");
        if (line.level) {
          const word = document.createElement("b");
          word.textContent = line.level === "stop" ? "Stop: " : "Look: ";
          node.className = line.level;
          node.append(word);
        }
        node.append(line.text || " ");
        nodes.push(node);
      }
      return nodes;
    }));
  }

  drawApproval() {
    const { state, at, changes } = this.approvals.status(this.current);
    const day = at ? new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" }) : "";
    $("approval").hidden = false;
    $("approval").dataset.state = state;
    $("approval-text").textContent = {
      new: "Save this version to your list. If it changes later, you will see exactly what is new.",
      same: `Same version you saved on ${day}.`,
      changed: `This is not the version you saved on ${day}. ${changes.length} ${changes.length === 1 ? "thing" : "things"} changed.`,
    }[state];
    $("approve").hidden = state === "same";
    $("approve").textContent = state === "changed" ? "Save the new version" : "Save to my list";
    $("forget").hidden = state === "new";
    $("approval-changes").replaceChildren(...changes.map(Page.change));
    this.drawList();
  }

  /** The saved list, with a status word for each entry once it was checked again. */
  drawList(states = {}) {
    const entries = Object.entries(this.approvals.all());
    $("mine").hidden = $("mine-link").hidden = !entries.length;
    $("recheck").hidden = !entries.some(([url]) => /^https?:/.test(url));
    // Changed entries come first, so they are not missed in a long list.
    const bad = ([url]) => (/^Changed/.test(states[url] || "") ? 0 : 1);
    entries.sort((a, b) => bad(a) - bad(b));
    const rows = entries.map(([url, saved]) => {
      const item = document.createElement("li");
      item.dataset.flipId = url;
      const linked = /^https?:/.test(url);
      const name = document.createElement(linked ? "button" : "b");
      name.textContent = saved.site;
      if (linked) { name.type = "button"; name.className = "link"; name.addEventListener("click", () => { this.check(url); $("check").scrollIntoView(); }); }
      const note = document.createElement("span");
      note.textContent = states[url] || (linked ? `Saved ${new Date(saved.at).toLocaleDateString(undefined, { dateStyle: "medium" })}` : "Open the file again to compare it");
      if (/^Changed/.test(note.textContent)) note.className = "bad";
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "plain"; remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${saved.site}`);
      remove.addEventListener("click", () => { this.approvals.forget(url); this.drawList(states); if (this.current?.label.url === url) this.drawApproval(); $("network-url").focus({ preventScroll: true }); });
      item.append(name, note, remove);
      return item;
    });
    const draw = () => $("mine-list").replaceChildren(...rows);
    if (this.motion && $("mine-list").children.length) this.motion.move(draw); else draw();
  }

  async recheck() {
    const urls = Object.keys(this.approvals.all()).filter((url) => /^https?:/.test(url));
    const states = {};
    $("recheck").disabled = true;
    $("mine-status").textContent = "Checking your list…";
    await Promise.all(urls.map(async (url) => {
      try {
        const status = this.approvals.status(await checkAny(url));
        states[url] = status.state === "changed" ? `Changed: ${status.changes.length} ${status.changes.length === 1 ? "difference" : "differences"}. Open it to see.` : "No change";
      } catch { states[url] = "Could not be read now"; }
    }));
    const changed = Object.values(states).filter((s) => s.startsWith("Changed")).length;
    this.drawList(states);
    $("mine-status").textContent = changed ? `${changed} of ${urls.length} changed since you saved them.` : `None of the ${urls.length} that could be read has changed.`;
    if (!changed && Object.values(states).includes("Could not be read now")) $("mine-status").textContent = "No changes found, but some could not be read.";
    $("recheck").disabled = false;
  }

  summary() {
    const { label } = this.current;
    const linked = /^https?:/.test(label.url);
    return [`PeerLabel: ${label.siteName}`, VERDICTS[label.verdict].title, ...label.flags.map((f) => `- ${f.title}`),
      `Fingerprint ${shortPrint(this.current.print)}`, linked ? `${ROOT}?check=${encodeURIComponent(label.url)}` : ROOT].join("\n");
  }

  static change({ kind, what, agent, text }) {
    const item = document.createElement("li");
    item.className = kind;
    const head = document.createElement("b");
    head.textContent = `${kind === "added" ? "Added" : "Removed"}: ${what.toLowerCase()} in ${agent}`;
    const body = document.createElement("span");
    body.textContent = text;
    item.append(head, body);
    return item;
  }

  async compare(beforeUrl, afterUrl) {
    const out = $("compare-result");
    $("before-url").value = beforeUrl;
    $("after-url").value = afterUrl;
    const result = await Checks.compare(beforeUrl, afterUrl);
    const line = document.createElement("p");
    if (!result.ok) {
      line.textContent = result.reason;
      out.replaceChildren(line);
      return result;
    }
    line.className = "summary";
    line.textContent = result.total_changes
      ? `${result.total_changes} ${result.total_changes === 1 ? "change" : "changes"}. The label went from “${result.verdict_before}” to “${result.verdict_after}”.`
      : "No difference. Both addresses publish the same network.";
    const list = document.createElement("ul");
    list.className = "changes";
    list.append(...result.changes.map(Page.change));
    out.replaceChildren(line, list);
    return result;
  }

  /** Read-only check used by the confirmation dialog before an approval. */
  checkApproval(print) {
    if (!this.current) return { ok: false, reason: "Check something first." };
    if (print !== this.current.print && print !== shortPrint(this.current.print)) {
      return { ok: false, reason: "The label on the page has a different fingerprint now. Check the network again." };
    }
    return { ok: true, site: this.current.label.siteName, url: this.current.label.url, verdict: VERDICTS[this.current.label.verdict].title, fingerprint: shortPrint(this.current.print) };
  }

  approve(print) {
    const result = this.checkApproval(print);
    if (!result.ok) return result;
    this.approvals.approve(this.current);
    this.drawApproval();
    return result;
  }

  state() {
    const approval = this.current ? this.approvals.status(this.current) : null;
    return {
      on_label: this.current ? forAgent(this.current) : null,
      approval: approval && { state: approval.state, changes: approval.changes.slice(0, 40) },
      approved_networks: Object.entries(this.approvals.all()).map(([url, a]) => ({ url, site: a.site, fingerprint: shortPrint(a.print), approved_at: a.at })),
      samples: [...document.querySelectorAll("[data-sample]")].map((b) => ({ name: b.textContent, url: new URL(b.dataset.sample, ROOT).href }))
        .concat({ name: "City walks after an update", url: new URL("samples/walks-update/city_walks", ROOT).href }),
    };
  }

  snippets() {
    const end = "</" + "script>";
    $("snippet-label").textContent = `<script type="module" src="${ROOT}js/agent-label.js">${end}\n<agent-label network="https://site.example/network_name"></agent-label>`;
    $("snippet-guard").textContent = `import { guardConsent } from "${ROOT}js/consent-guard.js";\n\nconst { engine } = await boot("#agent-app", options);\nguardConsent(engine);`;
    $("snippet-call").textContent = `${ROOT}peerlabel`;
  }

  copy(button) { return this.copyText(button, $(button.dataset.copy).textContent); }

  async copyText(button, text) {
    const words = button.textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select the text to copy it";
    }
    setTimeout(() => { button.textContent = words; }, 2000);
  }
}

// Null outside the page, such as in Node tests.
export const App = { page: typeof document !== "undefined" && document.getElementById("check-form") ? new Page() : null };

// Works offline after the first visit. Checking another site still needs the network.
if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register(new URL("sw.js", ROOT)).catch(() => { /* the page works without it */ });
}
