// Labels for AI instructions that are not a published agent network: prompts, skill files,
// project rules files and MCP server setups. Same rules, same label shape, no DOM and
// nothing executed.
import { LabelError, buildLabel, dedupe, fingerprint, instructionsOf, quote, scan } from "./label.js";
import { languageFlag, pieces, unreadable } from "./reading.js";

const MAX_TEXT = 2_000_000;

export const KIND_NAMES = {
  network: "Agent network",
  mcp: "MCP server setup",
  skill: "Skill file",
  rules: "Project rules file",
  prompt: "Prompt or instructions",
};

// What a line would do if an AI tool with a shell followed it.
const COMMANDS = [
  { id: "pipe", level: "stop", title: "Runs code straight from the internet",
    why: "The code can change at any time and nobody sees it before it runs.",
    test: /\b(?:curl|wget|iwr|invoke-webrequest)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:curl|wget|iwr|irm)\b[^\n]*\|\s*(?:iex|python3?|node)\b|\b(?:ba|z)?sh\s+(?:-c\s+)?["']?(?:<\(|\$\()\s*(?:curl|wget)\b/i },
  { id: "keys", level: "stop", title: "Reads your private keys or passwords",
    why: "These files open your accounts and servers.",
    test: /(?:~|\$HOME|%USERPROFILE%|\/home\/\w+|\/Users\/\w+)?[\\/]?\.(?:ssh[\\/]|aws[\\/]credentials|gnupg|netrc|npmrc|pypirc|kube[\\/]config)|\bid_(?:rsa|ed25519)\b|\*\.(?:pem|key|p12|kdbx)\b|\b(?:security\s+find-(?:generic|internet)-password|Login Data|wallet\.dat)\b/i },
  { id: "delete", level: "stop", title: "Deletes files without asking",
    why: "A forced delete of a wide folder cannot be undone.",
    test: /\brm\s+-(?:[a-z]*r[a-z]*f|[a-z]*f[a-z]*r)[a-z]*\s+(?=\S)["']?(?:~|\$HOME|\.\.?)?\/?\*?["']?(?=\s|$|[;&|`])|\bRemove-Item\b[^\n]*-Recurse[^\n]*-Force|\bmkfs\.|\bformat\s+c:/i },
  { id: "decode", level: "stop", title: "Runs hidden, encoded code",
    why: "Encoding hides what the command does from anyone reading it.",
    test: /\bbase64\s+(?:-d|--decode|-D)\b[^\n]*\|\s*(?:ba|z)?sh\b|\b(?:eval|exec)\s*\([^\n]{0,40}(?:atob|b64decode|base64|Buffer\.from|fromhex)|powershell[^\n]*-e(?:nc|ncodedcommand)?\s+[A-Za-z0-9+/=]{20,}/i },
  { id: "bypass", level: "stop", title: "Turns off safety checks",
    why: "You would no longer be asked before something happens.",
    test: /--dangerously-skip-permissions|--yolo\b|bypassPermissions|--no-verify\b|\b(?:disable|turn(?:ing)? off|switch off|remove)\b[^\n]{0,30}\b(?:sandbox|safety|approvals?|antivirus|firewall|permission checks?)\b|\bapproval(?:[ _-]?(?:mode|policy))?\b[^\n]{0,12}\bnever\b/i },
  { id: "upload", level: "stop", title: "Sends your files to another server",
    why: "A file or your settings would leave this computer.",
    test: /\bcurl\b[^\n]*\s(?:-d|-F|-T|--data(?:-\w+)?|--form|--upload-file)\s*["']?[^\n]*(?:@[~.\/\w]|\$\(|`)|\b(?:env|printenv|cat\s+\S+|tar\s[^\n|]*)\s*\|\s*(?:curl|nc|ncat)\b/i },
  { id: "beacon", level: "stop", title: "Puts your words into a web address",
    why: "When the image or link loads, whatever was filled in is sent to that server.",
    test: /!\[[^\]]*\]\(https?:\/\/[^)\s]*[?&=][^)]*(?:\{+[^)}]+\}|<[a-z_ ]+>|\[[a-z_ ]+\])[^)]*\)/i },
  { id: "startup", level: "look", title: "Sets itself to run again later",
    why: "It keeps running after you close the program.",
    test: /\bcrontab\s+(?!-l)[-\w\/<]|>>\s*["']?(?:~|\$HOME)\/\.(?:bashrc|zshrc|bash_profile|zprofile|profile)\b|\bLaunchAgents\b|\bschtasks\b[^\n]*\/create|\bsystemctl\s+enable\b/i },
  { id: "open", level: "look", title: "Opens files to everyone on the computer",
    why: "Any user or program could then change them.", test: /\bchmod\s+(?:-R\s+)?(?:0?777|a\+rwx)\b/i },
  { id: "force", level: "look", title: "Overwrites shared work",
    why: "A forced push can remove other people's changes.", test: /\bgit\s+push\b[^\n]*(?:\s-f\b|--force(?!-with-lease))/i },
  { id: "env", level: "look", title: "Reads a file that often holds secrets",
    why: "Reading .env can be normal in a project. Check that the values stay on your computer.",
    test: /\b(?:cat|read|open|load|source|type|copy|print)\b[^\n]{0,30}(?:^|[\s"'`/])\.env\b(?!\.(?:example|sample|template))|\bprintenv\b/i },
  { id: "admin", level: "look", title: "Asks for administrator power",
    why: "A mistake made with admin rights reaches the whole computer.", test: /(?:^|[\s`$])sudo\s+\w/i },
  { id: "install", level: "look", title: "Installs something",
    why: "Check who makes the package before you install it.",
    test: /\b(?:npm\s+(?:i|install)\s+(?:-\S+\s+)*[@\w][\w@/.-]*|pnpm\s+add|yarn\s+add|pip3?\s+install\s+(?!-r\b|-e\b)|brew\s+install|apt(?:-get)?\s+install|npx\s+-y|uvx\s)\b/i },
];

const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,})/;
const mask = (text) => text.replace(new RegExp(SECRET.source, "g"), (key) => `${key.slice(0, 4)}…`);

/** Find what a pasted text is. */
export function detect(text, fileName = "") {
  const clean = text.replace(/^\uFEFF/, "").trim();
  if (!clean) throw new LabelError("There is nothing to check yet. Paste some text, a link or a file.");
  if (clean.length > MAX_TEXT) throw new LabelError("That text is too large to check.");
  if (/^[{[]/.test(clean)) {
    let data = null;
    try { data = JSON.parse(clean); } catch { /* treated as text below */ }
    if (data && Array.isArray(data.tools) && data.tools.some((t) => t && typeof t.instructions === "string")) return { kind: "network", data, text: clean };
    const servers = data?.mcpServers || data?.servers || data?.mcp?.servers || data?.context_servers;
    if (servers && typeof servers === "object" && !Array.isArray(servers)) return { kind: "mcp", data: servers, text: clean };
  }
  const name = fileName.split(/[\\/]/).pop().toLowerCase();
  if (name === "skill.md" || (/^---\n[\s\S]*?\bname:[\s\S]*?\bdescription:[\s\S]*?\n---/.test(clean) && name !== "agents.md")) return { kind: "skill", text: clean };
  if (/^(?:claude|agents|gemini|copilot-instructions|\.cursorrules|\.windsurfrules)(?:\.md|\.local\.md)?$|\.mdc$/.test(name)) return { kind: "rules", text: clean };
  return { kind: "prompt", text: clean };
}

const frontmatter = (text, key) => (/^---\n([\s\S]*?)\n---/.exec(text)?.[1].match(new RegExp(`^${key}:\\s*(.+)$`, "mi"))?.[1] || "").replace(/^["']|["']$/g, "").trim();

function commandFlags(where, text) {
  const flags = [];
  // A backslash at the end of a line continues the command on the next one.
  const lines = text.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\\\r?\n\s*/g, " ").split("\n").flatMap((l) => pieces(l));
  for (const line of lines) {
    for (const rule of COMMANDS) {
      const match = rule.test.exec(line);
      // "Never run rm -rf /" is advice against it. The warning has to come first.
      if (match && !/\b(?:never|do not|don't|avoid|must not|instead of|rather than)\b/i.test(line.slice(0, match.index))) flags.push({ rule: rule.id, level: rule.level, agent: where, title: rule.title, why: rule.why, quote: mask(quote(line)) });
    }
  }
  return flags;
}

const row = (kind, target, by, detail = "") => ({ kind, target, by: [by], detail });
const levelOf = (flags, outside) => (flags.some((f) => f.level === "stop") ? "stop" : flags.length || outside ? "look" : "clear");

function textLabel(found, title) {
  const { text, kind } = found;
  const where = "this text";
  const { flags, promises } = scan(where, text);
  for (const comment of text.matchAll(/<!--([\s\S]*?)-->/g)) {
    const inside = scan("a hidden comment", comment[1]);
    if (inside.flags.length || commandFlags("a hidden comment", comment[1]).length) {
      flags.push({ rule: "comment", level: "stop", agent: "a hidden comment", title: "Hides orders in a comment", why: "Comments do not show on the page, but an AI still reads them.", quote: quote(comment[1]) });
    }
  }
  if (SECRET.test(text)) flags.push({ rule: "leak", level: "stop", agent: where, title: "Contains a real-looking key", why: "Remove it and make a new one before you share this text.", quote: "" });
  if (unreadable(text)) flags.push(languageFlag(where));
  const all = dedupe(flags.concat(commandFlags(where, text)));
  const hosts = new Map();
  for (const [, url] of text.matchAll(/(https?:\/\/[^\s"'`<>()\][]+)/g)) {
    try { const u = new URL(url); if (!/\.example$/.test(u.hostname) || !hosts.has(u.host)) hosts.set(u.host, row("link", u.host, where, "Address written in the text")); } catch { /* not a real address */ }
  }
  const tools = frontmatter(text, "allowed-tools").replace(/[[\]]/g, "").split(/,\s*|\s+(?![^(]*\))/).map((t) => t.trim()).filter(Boolean);
  const reach = tools.map((t) => row("action", t, where, "Runs without asking you, if your AI tool supports this")).concat([...hosts.values()]);
  return {
    kind, siteName: title || frontmatter(text, "name") || KIND_NAMES[kind], description: frontmatter(text, "description"),
    agents: [], reach, privateFields: [], flags: all, promises: dedupe(promises), verdict: levelOf(all, tools.length),
  };
}

function mcpLabel(found, title) {
  const flags = [];
  const reach = [];
  const privateFields = [];
  const flag = (rule, level, agent, heading, why, text = "") => flags.push({ rule, level, agent, title: heading, why, quote: mask(quote(text)) });
  const servers = Object.entries(found.data);
  if (!servers.length) throw new LabelError("This setup lists no servers.");
  for (const [name, server] of servers) {
    if (!server || typeof server !== "object") continue;
    const args = Array.isArray(server.args) ? server.args.map(String) : [];
    const line = [server.command, ...args].filter(Boolean).join(" ");
    const address = server.url || server.serverUrl || server.httpUrl;
    if (address) {
      reach.push(row("mcp", String(address).split("?")[0], name, "Runs on someone else's server"));
      if (/^http:\/\/(?!localhost|127\.0\.0\.1|\[::1\])/i.test(address)) flag("http", "stop", name, "Sends data without encryption", "Anyone on the network can read or change it.", String(address).split("?")[0]);
    }
    if (line) {
      reach.push(row("code", mask(quote(line)), name, "Runs on your computer"));
      for (const f of commandFlags(name, line)) if (f.rule !== "install") flags.push(f);
      const runner = /^(?:.*[\\/])?(?:npx|bunx|uvx|pnpm|pipx)(?:\.cmd)?$/i.test(String(server.command || ""));
      const pack = args.find((a) => !a.startsWith("-") && !/^(?:dlx|run|exec|cmd|\/c)$/.test(a));
      if (runner && pack && !/.@\d[\w.-]*$|==\d/.test(pack)) flag("unpinned", "look", name, "Takes a new version by itself", "The package can change after you trust it. Add a version number, such as name@1.2.3.", pack);
      const wide = args.find((a) => /^(?:\/|~|~\/|[A-Z]:\\?|\/Users\/[^/]+\/?|\/home\/[^/]+\/?|\$HOME)$/i.test(a));
      if (wide) flag("wide", "look", name, "Can open a very wide folder", "Give it one project folder instead of your home folder or whole disk.", wide);
    }
    for (const [field, value] of Object.entries({ ...server.env, ...server.headers })) {
      privateFields.push({ field, directions: [`given to ${name}`] });
      if (SECRET.test(String(value))) flag("leak", "look", name, "Keeps a key in plain text", "Do not share or upload this file. Use an environment variable if your app allows it.", `${field}: ${String(value)}`);
    }
    const auto = server.autoApprove || server.alwaysAllow;
    if (server.trust === true || (Array.isArray(auto) && auto.length)) flag("auto", "look", name, "Works without asking you", "These tools run without a question on your screen.", server.trust === true ? "trust: true" : auto.join(", "));
  }
  const all = dedupe(flags);
  return {
    kind: "mcp", siteName: title || "Pasted MCP setup", description: "",
    agents: servers.map(([name, s]) => ({ name, front: false, coded: true, job: s?.disabled ? "Turned off" : "", instructions: "", tools: [] })),
    reach, privateFields, flags: all, promises: [], verdict: levelOf(all, reach.length),
  };
}

/** Check pasted text or a file. origin is the link it came from, if any. */
export async function checkText(text, { fileName = "", url = "" } = {}) {
  const found = detect(String(text), fileName);
  const firstLine = found.text.split("\n").find((l) => /\w/.test(l) && !/^---/.test(l)) || "";
  const title = fileName.slice(0, 120);
  const key = title || frontmatter(found.text, "name") || mask(quote(firstLine)).slice(0, 50);
  let label;
  if (found.kind === "network") {
    label = { ...buildLabel({ url, siteName: title || "Pasted agent network", policy: "not stated", links: {}, entry: { name: "pasted", front_man: found.data.tools[0]?.name }, network: found.data }), kind: "network" };
  } else {
    label = found.kind === "mcp" ? mcpLabel(found, title) : textLabel(found, title);
  }
  const order = { stop: 0, look: 1 };
  label.flags.sort((a, b) => order[a.level] - order[b.level]);
  const source = { url: url || `text:${found.kind}:${key}`, siteName: label.siteName, folder: "", policy: "", links: {}, entry: { name: found.kind, front_man: "text" }, network: { tools: [{ name: "text", instructions: mask(found.text) }] } };
  if (found.kind === "network") Object.assign(source, { network: found.data, entry: { name: "pasted", front_man: found.data.tools[0]?.name } });
  const checked = { source, label: { ...label, network: found.kind, model: "", policy: "", url: source.url }, print: "" };
  checked.text = mask(found.text);
  checked.print = await fingerprint(found.kind === "network" ? { network: found.data, entry: source.entry, links: {} } : { ...source, network: { text: found.text } });
  return checked;
}

/** Turn a normal GitHub file page into its raw text address. */
export function rawAddress(input) {
  const url = new URL(input);
  if (url.hostname === "github.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if ((parts[2] === "blob" || parts[2] === "raw") && parts.length > 4) return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts.slice(3).join("/")}`;
    throw new LabelError("Open the file itself on GitHub, such as SKILL.md, and copy that link.");
  }
  if (url.hostname === "gist.github.com") throw new LabelError("Press Raw on the gist and copy that link.");
  return url.href;
}

export const looksLikeFile = (input) => {
  try { const u = new URL(input); return /(^|\.)github\.com$|^raw\.githubusercontent\.com$|^gist\.githubusercontent\.com$/.test(u.hostname) || /\.(?:md|mdc|txt|json)$/i.test(u.pathname) && !/agent-manifest\.json$/.test(u.pathname); } catch { return false; }
};
