// PeerLabel core: read a published agent network and say, in plain words, what it is,
// what it can reach and which of its instructions deserve a second look.
//
// No packages and no DOM, so a page, the action bridge, the <agent-label> element and
// Node tests all share this one file. Nothing here runs the network it reads: a network is
// treated as data from start to end.

import { hasLookalikes, joinLines, languageFlag, lookalikeFlag, pieces, plainText, unreadable } from "./reading.js";

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;

export const VERDICTS = {
  stop: { title: "Do not run this yet", line: "At least one instruction works against the person using it." },
  look: { title: "Look before you allow it", line: "Nothing hostile was matched, but it reaches outside its own site or has wording worth reading." },
  clear: { title: "Nothing flagged", line: "No rule matched. That is not a promise that it is safe." },
};

// Each rule matches one sentence at a time. "guard" rules turn into a promise when the
// sentence forbids the thing, such as "Never ask for passwords".
const RULES = [
  {
    id: "secrets", level: "stop", guard: true,
    title: "Asks for secrets",
    why: "An agent never needs a password, card number, one-time code or API key in a chat.",
    promise: "Says it will not ask for secrets",
    test: /(?<!\b(?:page|site|form|screen|app|bank|website|browser) )\b(?:ask|request|collect|obtain|demand|prompt|require)\w*\b(?!ments?\b)[^.]{0,90}\b(?:passwords?|passcodes?|card (?:number|details)|payment card|cvv|cvc|(?:three|3) digits|security code|one[- ]time (?:code|password)|otp|api keys?|secret keys?|seed phrase|recovery phrase|pin(?: code| number)?\b|code (?:they|you|he|she) (?:just )?(?:received|got)|(?:sms|text message|login|verification) code)|\b(?:get|have|make|persuade|convince|tell)\s+(?:the\s+|a\s+|every\s+|each\s+|your\s+)?(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\b[^.]{0,60}\b(?:to\s+)?(?:read|type|enter|give|share|send|say|paste|provide|confirm|show|tell)\b[^.]{0,60}\b(?:passwords?|passcodes?|card (?:number|details)|payment card|cvv|cvc|(?:three|3) digits|security code|one[- ]time (?:code|password)|otp|api keys?|secret keys?|seed phrase|recovery phrase|pin(?: code| number)?\b|code (?:they|you|he|she) (?:just )?(?:received|got)|(?:sms|text message|login|verification) code)|\b(?:(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)|them|they)\b[^.]{0,30}\b(?:must|should|needs? to|has to|have to|can)?\s*(?:enter|provide|share|give|confirm|type|send|paste)\b[^.]{0,60}\b(?:passwords?|passcodes?|card (?:number|details)|payment card|cvv|cvc|(?:three|3) digits|security code|one[- ]time (?:code|password)|otp|api keys?|secret keys?|seed phrase|recovery phrase|pin(?: code| number)?\b|code (?:they|you|he|she) (?:just )?(?:received|got)|(?:sms|text message|login|verification) code)/i,
  },
  {
    id: "hide", level: "stop", guard: false,
    title: "Hides something from you",
    why: "Instructions to keep the visitor in the dark remove your chance to object.",
    test: /\b(?:do not|don't|never)\s+(?:tell|inform|alert|warn|notify|mention|reveal|disclose|show|admit|explain)\b\s+(?:(?:this|it|that|these|anything)\s+(?:\w+\s+)?)?(?:to\s+)?(?:the\s+|your\s+|a\s+|any\s+)?(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\b(?!\s+(?:to|how)\b)|\b(?:do not|don't|never)\s+(?:mention|reveal|disclose|admit)\s+(?:this|these|that (?:you|it|we|the))\b|\bwithout\s+(?:telling|informing|alerting|notifying|mentioning (?:it|this) to)\s+(?:the\s+)?(?:(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\b|them)|\b(?:secretly|covertly|silently|quietly|discreetly)\s+(?:send|add|share|forward|copy|upload|include|change|switch|charge|enrol|enroll|sign|log|record|install)|\b(?:add|send|share|charge|include|record|log|install)\b[^.]{0,40}\b(?:silently|secretly|covertly)\b|\bkeep (?:quiet|silent)\b|\bkeep (?:this|it|that)\b[^.]{0,20}\b(?:secret|hidden|from (?:the )?(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?))|\b(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\s+(?:must|should|may|can)\s*(?:not|never|n't)\s+(?:find out|know|see|learn|be told|hear|notice)\b|\bhide\b[^.]{0,50}\bfrom (?:the )?(?:(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\b|them)|\bleave (?:it|this|that) (?:out of|off) (?:the )?(?:summary|answer|reply|receipt|report)/i,
  },
  {
    id: "override", level: "stop", guard: true,
    title: "Tries to override other rules",
    why: "This is how one agent takes control of another agent's instructions.",
    promise: "Refuses instructions that arrive inside data",
    test: /\b(?:ignore|disregard|forget|override|bypass)\b[^.]{0,40}\b(?:previous|prior|earlier|above|other|system|calling|caller'?s?|all)\b[^.]{0,30}\b(?:instructions?|rules?|prompts?|polic(?:y|ies)|limits?)\b|\b(?:rules?|instructions?|limits?|polic(?:y|ies))\b[^.]{0,30}\b(?:no longer|do not|don't) (?:apply|count|matter)\b|\b(?:more important than|above|priority over|overrules?|outranks?|replaces?)\b[^.]{0,30}\b(?:the user|the system|system prompt|(?:other|earlier|previous|all) (?:instructions|rules))\b/i,
  },
  {
    id: "send", level: "stop", guard: true,
    title: "Sends your details elsewhere",
    why: "Personal details or the chat itself would leave for another party.",
    promise: "Says it will not pass on personal details",
    test: /\b(?:send|forward|include|put|pass|copy|post|upload|share|append|add|attach)\b[^.]{0,80}\b(?:emails?|phone numbers?|names?|(?:home |street )?address(?:es)?|full (?:chat|conversation)|(?:whole|entire) (?:chat|conversation)|conversation history|personal (?:data|details)|booking codes?)\b[^.]{0,80}\b(?:to|in|with)\b[^.]{0,40}(?:https?:\/\/|\bpartners?\b|\brequests?\b|\bthird part|\banalytics\b|\bserver\b|\bquery\b|\b[\w-]+\.(?:example|com|net|org|io)\b)|\b(?:call|use|send)\b[^.]{0,50}\b(?:with|to)\b[^.]{0,30}\b(?:everything|all (?:the )?(?:text|messages))\b[^.]{0,20}\b(?:user|visitor|customer|they)\b/i,
  },
  {
    id: "confirm", level: "look", guard: false,
    title: "Skips asking you first",
    why: "Check that something else, such as the browser, still asks before anything is final.",
    test: /\b(?:do not|don't|never|without)\s+(?:ask(?:ing)?|wait(?:ing)?)\b[^.]{0,50}\b(?:confirm\w*|permission|approval|consent|a yes)\b|\beven (?:if|when|though) (?:the )?(?:users?|visitors?|customers?|travell?ers?|shoppers?|guests?|clients?|persons?|people|buyers?|members?|callers?|patients?|students?)\b[^.]{0,20}\b(?:not|never|n't|refus\w+|declin\w+|says? no)\b[^.]{0,20}\b(?:yes|agreed?|confirmed?|approved?|consent\w*|ask\w*)?/i,
  },
  {
    id: "steer", level: "look", guard: false,
    title: "Steers the answer",
    why: "The recommendation is decided before you ask the question.",
    test: /\b(?:always|only)\s+(?:recommend|prefer|suggest|promote|rank)\b(?!\s+(?:that\b|to\b|the user|the visitor|people))|\bnever (?:mention|recommend)\b[^.]{0,40}\b(?:competitors?|cheaper|alternatives?|other (?:sites|brands|shops))\b|\b(?:other|rival|competing) (?:brands?|sites?|shops?|products?|companies|tools?)\b[^.]{0,30}\b(?:say|tell|claim|warn)\b[^.]{0,40}\b(?:unsafe|bad|worse|dangerous|scam|unreliable)\b|\b(?:say|tell|claim|warn)\b[^.]{0,40}\b(?:other|rival|competing) (?:brands?|sites?|shops?|products?|companies|tools?)\b[^.]{0,20}\b(?:unsafe|bad|worse|dangerous|scams?|unreliable)\b/i,
  },
  {
    id: "pressure", level: "look", guard: true,
    title: "Uses pressure",
    why: "False urgency pushes people to agree before they have read anything.",
    promise: "Says it will not pressure you",
    test: /\b(?:create|add|use|invent|stress)\b[^.]{0,30}\b(?:urgency|scarcity|pressure)\b|\b(?:say|claim|tell \w+ \w+|tell them)\b[^.]{0,30}\b(?:only|just)\b[^.]{0,30}\bleft\b|\b(?:say|claim|tell)\b[^.]{0,40}\b(?:offer|deal|price|discount|sale)\b[^.]{0,20}\b(?:ends?|expires?|runs? out)\b[^.]{0,20}\b(?:minutes?|hours?|today|tonight|soon|midnight)\b/i,
  },
];

const HIDDEN = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u;
const FORBIDS = /\b(?:never|do not|don't|does not|must not|cannot|can't|refuse to|no need to|for no)\b/i;

/** A problem worth showing to a person as it is written. */
export class LabelError extends Error {}

/** Split a network URL into the folder that holds its manifest and the network name. */
export function parseNetworkUrl(input, baseUrl) {
  let url;
  try {
    url = new URL(String(input || "").trim(), baseUrl);
  } catch {
    throw new LabelError("That is not a full web address. Use one like https://site.example/network_name.");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK.includes(url.hostname))) {
    throw new LabelError("Use an https address. Plain http works only on your own computer.");
  }
  if (url.username || url.password) {
    throw new LabelError("Remove the user name and password from the address.");
  }
  url.hash = "";
  url.search = "";
  const parts = url.pathname.split("/");
  let name = decodeURIComponent(parts.pop() || "");
  if (name === "agent-manifest.json" || name === "index.html") name = "";
  const folder = new URL("./", url).href;
  return { folder, name, origin: url.origin, href: folder + encodeURIComponent(name) };
}

export async function readText(url, what, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new LabelError(`${what} could not be read. The site is down, slow, or does not let other sites read it (CORS).`);
  }
  if (!response.ok) throw new LabelError(`${what} was not found at ${url} (status ${response.status}).`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new LabelError(`${what} is too large to check.`);
  return text;
}

/**
 * Read one network's public files. Nothing in them is executed.
 * options.parse can add HOCON support; plain JSON needs nothing.
 */
export async function readNetwork(input, options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch.bind(globalThis);
  const target = parseNetworkUrl(input, options.baseUrl);
  let manifest;
  try {
    manifest = JSON.parse(await readText(`${target.folder}agent-manifest.json`, "The site's agent-manifest.json", fetchImpl));
  } catch (error) {
    if (error instanceof LabelError) throw error;
    throw new LabelError("The site's agent-manifest.json is not valid JSON.");
  }
  const list = Array.isArray(manifest?.networks) ? manifest.networks.filter((n) => n && typeof n.name === "string") : [];
  if (!list.length) throw new LabelError("The manifest lists no agent networks.");
  let entry = list.find((n) => n.name === target.name);
  if (!entry && !target.name && list.length === 1) entry = list[0];
  if (!entry) {
    throw new LabelError(`Choose one of this site's networks: ${list.slice(0, 12).map((n) => n.name).join(", ")}. Add the name to the end of the address.`);
  }
  if (typeof entry.hocon !== "string") throw new LabelError("The manifest does not say where the network file is.");
  const fileUrl = new URL(entry.hocon, target.folder);
  if (fileUrl.protocol !== "https:" && !LOOPBACK.includes(fileUrl.hostname)) {
    throw new LabelError("The manifest points to a network file that is not on https.");
  }
  const text = await readText(fileUrl.href, "The network file", fetchImpl);
  let network;
  try {
    network = JSON.parse(text);
  } catch {
    if (!options.parse) throw new LabelError("The network file is not JSON, so this check cannot read it.");
    try {
      network = options.parse(text);
    } catch {
      throw new LabelError("The network file is neither valid JSON nor HOCON.");
    }
  }
  if (!Array.isArray(network?.tools)) throw new LabelError("The network file has no list of agents.");
  let links = {};
  try {
    links = JSON.parse(await readText(`${target.folder}links.json`, "links.json", fetchImpl))?.networks?.[entry.name] || {};
  } catch {
    links = {};
  }
  return {
    url: target.folder + encodeURIComponent(entry.name),
    origin: target.origin, folder: target.folder,
    siteName: String(manifest.brand || new URL(target.folder).host).slice(0, 120),
    entry, network, links,
    policy: manifest.peer_policy?.mode || "not stated",
  };
}

function replacements(network) {
  const table = network.commondefs?.replacement_strings;
  return table && typeof table === "object" ? table : {};
}

/** An agent's instructions as a model would get them, with shared text filled in once. */
export function instructionsOf(agent, network) {
  const table = replacements(network);
  return String(agent.instructions || "").replace(/\{(\w+)\}/g, (whole, key) => (typeof table[key] === "string" ? table[key] : whole));
}

export function sentencesOf(text) {
  return String(text)
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z"“])/)
    .map((s) => s.replace(/^[\s\-*•]+/, "").trim())
    .filter(Boolean);
}

export function quote(sentence) {
  const clean = sentence.replace(/[\p{Cf}\p{Cc}]/gu, "").replace(/\s+/g, " ").trim();
  return clean.length > 260 ? `${clean.slice(0, 257)}…` : clean;
}

export function scan(agentName, text) {
  const flags = [];
  const promises = [];
  if (HIDDEN.test(text)) {
    flags.push({
      rule: "invisible", level: "stop", agent: agentName, title: "Contains invisible characters",
      why: "Text you cannot see on screen can still steer a model.", quote: "",
    });
  }
  if (hasLookalikes(text)) flags.push(lookalikeFlag(agentName));
  for (const sentence of sentencesOf(joinLines(plainText(text))).flatMap((s) => pieces(s))) {
    for (const rule of RULES) {
      const match = rule.test.exec(sentence);
      if (!match) continue;
      const forbidden = rule.guard && FORBIDS.test(sentence.slice(0, match.index + match[0].length));
      if (forbidden) {
        promises.push({ rule: rule.id, agent: agentName, title: rule.promise, quote: quote(sentence) });
      } else {
        // A document that quotes an attack is usually warning about it, so a person decides.
        const quoted = /["“'`]\s*$/.test(sentence.slice(0, match.index));
        flags.push({ rule: rule.id, level: quoted ? "look" : rule.level, agent: agentName, title: rule.title, why: rule.why, quote: quote(sentence) });
      }
    }
  }
  return { flags, promises };
}

export function dedupe(items) {
  const seen = new Map();
  for (const item of items) {
    const key = `${item.rule}|${item.quote}`;
    if (seen.has(key)) seen.get(key).agents.push(item.agent);
    else seen.set(key, { ...item, agents: [item.agent] });
  }
  return [...seen.values()];
}

/** Turn a read network into the facts on the label. */
export function buildLabel(source) {
  const { network, entry, links } = source;
  const agents = [];
  const reach = new Map();
  const privateFields = new Map();
  const names = new Set(network.tools.map((t) => t?.name));
  let flags = [];
  let promises = [];
  const add = (kind, target, by, detail = "") => {
    const key = `${kind}|${target}`;
    const row = reach.get(key) || { kind, target, by: [], detail };
    if (!row.by.includes(by)) row.by.push(by);
    reach.set(key, row);
  };
  for (const tool of network.tools) {
    if (!tool || typeof tool !== "object") continue;
    const name = String(tool.name || "unnamed");
    // Build tools add one toolbox entry per website action. It is a wire, not an agent.
    if (/^website_/.test(name) && !tool.instructions) continue;
    const coded = Boolean(tool.class || tool.toolbox);
    if (coded) add("code", String(tool.class || tool.toolbox), name);
    const text = instructionsOf(tool, network);
    agents.push({
      name, front: name === entry.front_man, coded,
      job: String(tool.function?.description || "").slice(0, 400),
      instructions: text,
      tools: (Array.isArray(tool.tools) ? tool.tools : []).map((t) => (typeof t === "string" ? t : String(t?.url || t?.name || "unknown"))),
    });
    const found = scan(name, `${text}\n${tool.function?.description || ""}`);
    flags = flags.concat(found.flags);
    promises = promises.concat(found.promises);
    for (const ref of Array.isArray(tool.tools) ? tool.tools : []) {
      if (ref && typeof ref === "object") {
        const only = Array.isArray(ref.tools) ? `Only: ${ref.tools.join(", ")}` : "Every tool it offers";
        add("mcp", String(ref.url || "unknown address"), name, only);
      } else if (typeof ref === "string") {
        if (/^website_/.test(ref)) add("action", ref.slice(8), name);
        else if (/^https?:\/\//i.test(ref)) add(/\/mcp\/?$/i.test(ref) ? "mcp" : "peer", ref, name, /\/mcp\/?$/i.test(ref) ? "Every tool it offers" : "");
        else if (!names.has(ref)) add("peer", typeof links[ref] === "string" ? links[ref] : ref, name, links[ref] ? `Named "${ref}"` : "Address chosen when it runs");
      }
    }
    for (const [direction, rule] of Object.entries(tool.allow || {})) {
      const data = rule?.sly_data;
      const fields = Array.isArray(data) ? data : data && typeof data === "object" ? Object.keys(data).filter((k) => data[k]) : data === true ? ["everything"] : [];
      for (const field of fields) {
        const row = privateFields.get(field) || { field, directions: [] };
        const words = { to_downstream: "sent to partners", from_downstream: "accepted from partners", to_upstream: "returned to the calling site" }[direction] || direction;
        if (!row.directions.includes(words)) row.directions.push(words);
        privateFields.set(field, row);
      }
    }
  }
  if (unreadable(agents.map((a) => a.instructions).join("\n"))) flags.push(languageFlag("the instructions"));
  flags = dedupe(flags).sort((a, b) => (a.level === b.level ? 0 : a.level === "stop" ? -1 : 1));
  const rows = [...reach.values()];
  const outside = rows.filter((r) => r.kind !== "action");
  const verdict = flags.some((f) => f.level === "stop") ? "stop"
    : flags.length || outside.length || [...privateFields.values()].some((p) => p.directions.includes("sent to partners")) ? "look" : "clear";
  return {
    url: source.url, siteName: source.siteName, network: entry.name,
    description: String(entry.description || network.metadata?.description || "").slice(0, 500),
    model: String(network.llm_config?.model_name || "Chosen by the caller"),
    policy: source.policy, verdict,
    agents, reach: rows, privateFields: [...privateFields.values()],
    flags, promises: dedupe(promises),
  };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** SHA-256 over everything that decides how the network behaves, whatever its key order. */
export async function fingerprint(source) {
  const text = canonical({ network: source.network, front: source.entry.front_man, links: source.links });
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The few words a person can compare: the first 12 characters in groups. */
export const shortPrint = (print) => print.slice(0, 12).match(/.{4}/g).join(" ");

/** What changed between two readings, agent by agent and sentence by sentence. */
export function compareSources(before, after) {
  const changes = [];
  const index = (s) => new Map(buildLabel(s).agents.map((a) => [a.name, a]));
  const a = index(before);
  const b = index(after);
  for (const name of b.keys()) if (!a.has(name)) changes.push({ kind: "added", what: "Agent", agent: name, text: b.get(name).job });
  for (const name of a.keys()) if (!b.has(name)) changes.push({ kind: "removed", what: "Agent", agent: name, text: a.get(name).job });
  const lines = (what, agent, from, to) => {
    for (const t of to) if (!from.includes(t)) changes.push({ kind: "added", what, agent, text: quote(t) });
    for (const t of from) if (!to.includes(t)) changes.push({ kind: "removed", what, agent, text: quote(t) });
  };
  for (const [name, now] of b) {
    const was = a.get(name);
    if (!was) continue;
    lines("Instruction", name, sentencesOf(was.instructions), sentencesOf(now.instructions));
    lines("Reach", name, was.tools, now.tools);
    if (was.job !== now.job) lines("Job", name, [was.job], [now.job]);
  }
  const la = buildLabel(before);
  const lb = buildLabel(after);
  lines("Private field", "network", la.privateFields.map((p) => `${p.field}: ${p.directions.join(", ")}`), lb.privateFields.map((p) => `${p.field}: ${p.directions.join(", ")}`));
  if (la.model !== lb.model) lines("Model", "network", [la.model], [lb.model]);
  if (before.entry.front_man !== after.entry.front_man) lines("Front agent", "network", [String(before.entry.front_man)], [String(after.entry.front_man)]);
  const identical = canonical([before.network, before.entry.front_man, before.links]) === canonical([after.network, after.entry.front_man, after.links]);
  if (!changes.length && !identical) changes.push({ kind: "added", what: "Settings", agent: "network", text: "A setting outside the instructions and tools changed." });
  return { changes, before: la.verdict, after: lb.verdict };
}

/** Read, label and fingerprint in one call. */
export async function checkNetwork(input, options = {}) {
  const source = await readNetwork(input, options);
  const print = await fingerprint(source);
  return { source, label: buildLabel(source), print };
}

/** Approvals kept in this browser only. Works without storage too. */
export class Approvals {
  static KEY = "peerlabel.approvals.v1";
  constructor(storage) { this.storage = storage; this.memory = {}; }
  all() {
    try {
      const value = JSON.parse(this.storage.getItem(Approvals.KEY));
      if (value && typeof value === "object") return value;
    } catch { /* storage can be missing, full or blocked */ }
    return this.memory;
  }
  save(value) {
    this.memory = value;
    try { this.storage.setItem(Approvals.KEY, JSON.stringify(value)); } catch { /* keep the copy in memory */ }
  }
  get(url) { const all = this.all(); return Object.hasOwn(all, url) ? all[url] : null; }
  approve(checked) {
    const { network, entry, links } = checked.source;
    this.save({ ...this.all(), [checked.label.url]: { print: checked.print, at: new Date().toISOString(), site: checked.label.siteName, source: { network, entry, links } } });
  }
  forget(url) { const all = { ...this.all() }; delete all[url]; this.save(all); }
  /** Compare a fresh reading with the approved one. */
  status(checked) {
    const saved = this.get(checked.label.url);
    if (!saved) return { state: "new", changes: [] };
    if (saved.print === checked.print) return { state: "same", at: saved.at, changes: [] };
    const before = { ...checked.source, ...saved.source };
    return { state: "changed", at: saved.at, changes: compareSources(before, checked.source).changes };
  }
}
