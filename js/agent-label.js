// The label as a drop-in element. Any site can show it beside a link to another agent:
//
//   <script type="module" src="https://YOUR-HOST/js/agent-label.js"></script>
//   <agent-label network="https://site.example/network_name"></agent-label>
//
// All text from a checked network goes in through textContent, never as HTML.
import { Approvals, LabelError, VERDICTS, checkNetwork, shortPrint } from "./label.js";
import { FIXES } from "./reading.js";

const HEADINGS = { network: "Agent Facts", mcp: "Setup Facts", skill: "Skill Facts", rules: "Rules Facts", prompt: "Prompt Facts" };

const STAMPS = { stop: "STOP", look: "LOOK", clear: "NO FLAG" };

const KINDS = {
  peer: ["Other agents", "Your request can be passed to these agents."],
  mcp: ["Outside tools", "Tool servers it can call."],
  code: ["Extra code", "Code it needs beyond plain text instructions."],
  link: ["Web addresses inside", "Address written in the text."],
  action: ["Its own site's actions", "Things it can do on the site that publishes it."],
};

const CSS = `
:host{display:block;color-scheme:light;color:#0e0e0e;font-family:inherit}
*{box-sizing:border-box}
.label{background:#fff;border:2px solid #0e0e0e;box-shadow:4px 4px 0 var(--line,#0e0e0e);padding:16px;overflow-wrap:anywhere}
.head{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
h3{margin:0;font:850 2.25rem/.95 var(--head,inherit);font-stretch:82%;letter-spacing:-.035em;word-spacing:.09em}
.stamp{flex:none;border:3px solid;padding:3px 9px 2px;font:700 1.125rem/1.2 var(--mono,ui-monospace,monospace);rotate:-7deg;margin:4px 4px 0 0;transform-origin:100% 50%}
.stamp.stop{color:#b3201a}.stamp.look{color:#7a4b00}.stamp.clear{color:#0b6b3a}
.who{margin:10px 0 0;font-weight:700}
.url{margin:2px 0 0;font:500 .8125rem/1.5 var(--mono,ui-monospace,monospace);color:#4a4842}
.verdict{margin:12px 0 0;padding:12px;color:#fff;background:#0e0e0e;border-left:12px solid}
.verdict.stop{border-color:#b3201a}.verdict.look{border-color:#e0a021}.verdict.clear{border-color:#2f9e63}
.verdict b{display:block;font:800 1.375rem/1.15 var(--head,inherit);letter-spacing:-.02em}
.verdict span{font-size:.9375rem}
.row{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding:7px 0;border-top:1.5px solid #0e0e0e}
.thick{border-top:10px solid #0e0e0e;margin-top:14px}
.mid{border-top:5px solid #0e0e0e}
.row b:last-child{text-align:right;font:700 1.25rem/1.2 var(--mono,ui-monospace,monospace)}
.sub{padding:5px 0 5px 16px;border-top:1px solid #c9c4b8;font-size:.9375rem}
.sub small{display:block;color:#4a4842;font-size:.8125rem}
.flag{padding:10px 0;border-top:1.5px solid #0e0e0e}
.flag b{display:block}
.flag.s b::before{content:"Stop: ";color:#b3201a}.flag.l b::before{content:"Look: ";color:#7a4b00}
q{display:block;margin:6px 0;padding:8px 10px;background:#f1ede3;border-left:4px solid #0e0e0e;quotes:none;font:500 .875rem/1.5 var(--mono,ui-monospace,monospace)}
.flag small{display:block;line-height:1.4;color:#4a4842;font-size:.8125rem}
.do{margin:6px 0 0;font-size:.9375rem;font-weight:600}
@media (prefers-reduced-motion:no-preference){
.stamp{animation:stamp .16s .12s cubic-bezier(.2,.9,.3,1) both}
:host([opening]) .stamp{animation-delay:2.1s}
@keyframes stamp{from{opacity:0;transform:scale(1.7)}to{opacity:1;transform:none}}}
.message{border:2px solid #0e0e0e;background:#fff;padding:16px;margin:0}
`;

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(left, right, className = "row") {
  const node = make("div", className);
  node.append(make("b", "", left), make("b", "", String(right)));
  return node;
}

/** Draw a checked network. compact leaves out the quotes, for a consent card. */
export function renderLabel(checked, { compact = false } = {}) {
  const { label, print } = checked;
  const box = make("div", "label");
  const verdict = VERDICTS[label.verdict];
  const kindOf = label.kind || "network";
  const isNetwork = kindOf === "network";
  const head = make("div", "head");
  head.append(make("h3", "", HEADINGS[kindOf] || HEADINGS.network), make("span", `stamp ${label.verdict}`, STAMPS[label.verdict]));
  head.lastChild.setAttribute("aria-hidden", "true"); // The banner below says the same in words.
  box.append(head, make("p", "who", label.siteName), make("p", "url", /^https?:/.test(label.url) ? label.url : "Checked in this browser only"));
  const banner = make("div", `verdict ${label.verdict}`);
  banner.append(make("b", "", verdict.title), make("span", "", verdict.line));
  box.append(banner);
  if (isNetwork || kindOf === "mcp") box.append(row(isNetwork ? "Agents inside" : "Servers", label.agents.length, "row thick"));
  else box.append(make("div", "thick"));
  if (!compact) {
    for (const agent of label.agents) {
      const line = make("div", "sub", agent.name + (agent.front ? " (answers you)" : ""));
      if (agent.job) line.append(make("small", "", agent.job));
      box.append(line);
    }
  }
  for (const [kind, [title, help]] of Object.entries(KINDS)) {
    const items = label.reach.filter((r) => r.kind === kind);
    // Say "None" only where a reader of this kind of file would expect the row.
    if (!items.length && (!isNetwork || kind === "link")) continue;
    box.append(row(!isNetwork && kind === "action" ? "Tools it may use" : !isNetwork && kind === "code" ? "Programs it starts" : title, items.length || "None", kind === "peer" ? "row mid" : "row"));
    if (compact && kind === "action") continue;
    for (const item of items) {
      const line = make("div", "sub", item.target);
      line.append(make("small", "", `${(item.detail || help).replace(/\.$/, "")}. Used by ${item.by.join(", ")}`));
      box.append(line);
    }
  }
  if (isNetwork || label.privateFields.length) box.append(row(isNetwork ? "Private fields" : "Settings and keys it gets", label.privateFields.length || "None"));
  for (const field of label.privateFields) {
    const line = make("div", "sub", field.field);
    line.append(make("small", "", field.directions.join(", ")));
    box.append(line);
  }
  box.append(row(isNetwork ? "Wording flagged" : "Things flagged", label.flags.length || "None", "row mid"));
  for (const flag of label.flags) {
    const line = make("div", `flag ${flag.level === "stop" ? "s" : "l"}`);
    line.append(make("b", "", flag.title + (flag.ai ? " (found by AI)" : "")));
    if (flag.quote && !compact) line.append(make("q", "", flag.quote));
    line.append(make("small", "", compact ? flag.why : `${flag.why} Found in ${flag.agents.join(", ")}.`));
    if (FIXES[flag.rule] && !compact) line.append(make("p", "do", `What to do: ${FIXES[flag.rule]}`));
    box.append(line);
  }
  if (!compact && label.promises.length) {
    box.append(row("Promises it makes", label.promises.length, "row mid"));
    for (const promise of label.promises) {
      const line = make("div", "sub", promise.title);
      line.append(make("small", "", `“${promise.quote}”`));
      box.append(line);
    }
  }
  const foot = row("Fingerprint", shortPrint(print), "row mid");
  foot.lastChild.className = "print";
  foot.title = print;
  box.append(foot);
  return box;
}

export class AgentLabel extends HTMLElement {
  static observedAttributes = ["network"];
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CSS;
    this.body = make("div");
    this.body.setAttribute("aria-live", "polite");
    this.shadowRoot.append(style, this.body);
  }
  connectedCallback() { this.refresh(); }
  attributeChangedCallback() { if (this.isConnected) this.refresh(); }
  /** Show a result that was already read, such as by the page's own check. */
  show(checked) { this.run = null; this.body.replaceChildren(renderLabel(checked, { compact: this.hasAttribute("compact") })); }
  async refresh() {
    const network = this.getAttribute("network");
    if (!network) return;
    const run = (this.run = {});
    this.body.replaceChildren(make("p", "message", "Reading the network…"));
    try {
      const checked = await checkNetwork(network, { baseUrl: document.baseURI });
      if (this.run !== run) return;
      this.show(checked);
      this.dispatchEvent(new CustomEvent("agent-label", { bubbles: true, composed: true, detail: { verdict: checked.label.verdict, fingerprint: checked.print } }));
    } catch (error) {
      if (this.run !== run) return;
      this.body.replaceChildren(make("p", "message", error instanceof LabelError ? error.message : "The network could not be checked."));
    }
  }
}

if (!customElements.get("agent-label")) customElements.define("agent-label", AgentLabel);
export { Approvals };
