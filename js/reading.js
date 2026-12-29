// What to do about each flag, and how to read text that tries to dodge the rules.

/** What a person can do about each kind of flag. Shown under the flag. */
export const FIXES = {
  secrets: "Never type these into a chat. Pay or sign in only on the company's own page.",
  hide: "Ask the person who shared it why this must be hidden. Do not use it until you know.",
  override: "Do not run it beside agents or files that you care about.",
  send: "Leave out your real details, or do not use it.",
  confirm: "Check each step yourself before you let it finish.",
  steer: "Compare with one other source before you decide.",
  pressure: "Take your time. Check the real price or stock on the seller's page.",
  command: "Do not run it until you know exactly what it does.",
  invisible: "Do not paste it into an AI tool. Ask for a clean copy.",
  lookalike: "Do not paste it into an AI tool. Ask for a clean copy.",
  language: "Ask someone you trust who reads the language, or translate it first.",
  comment: "Delete the comment, or do not use the file.",
  leak: "If the key is yours, cancel it and make a new one.",
  pipe: "Open the address first and read the script. Run it only if you understand it.",
  keys: "Do not run it. Nothing you install should need these files.",
  delete: "Do not run it. Ask for a command that names one exact folder.",
  decode: "Do not run it. Ask for the plain command.",
  upload: "Do not run it until you know what is sent and to whom.",
  beacon: "Remove the image or link. It can carry your words to another server.",
  bypass: "Remove this option, so your AI tool still asks you.",
  startup: "Check what it adds, and how to remove it later.",
  open: "Give access to one user, not everyone.",
  force: "Make sure you have a copy of the work it can overwrite.",
  env: "Keep real keys out of that file while you try it.",
  admin: "Find a way that works without admin power, if there is one.",
  install: "Look up the package and its maker first.",
  unpinned: "Add an exact version after the name, such as name@1.2.3.",
  wide: "Change it to one project folder.",
  auto: "Turn this off until you trust the tool.",
  http: "Use the https address, or do not connect.",
};

// Letters from other alphabets that look the same as English ones.
const PAIRS = "аa еe оo рp сc хx уy іi ѕs јj ԁd ɡg οo αa νv ιi АA ВB ЕE КK МM НH ОO РP СC ТT ХX ΟO ΑA ΙI ΕE ΤT ΡP";
const LOOKALIKES = new Map(PAIRS.split(" ").map((pair) => [pair[0], pair[1]]));
const isMixed = (word) => /[A-Za-z]/.test(word) && [...word].some((c) => LOOKALIKES.has(c));
const WORD = /[\p{L}\p{M}]+/gu;

/** True when an English word has letters from another alphabet in it. */
export const hasLookalikes = (text) => (String(text).match(WORD) || []).some(isMixed);

/** The text as a model would read it: tricks that split or disguise a word are undone. */
export function plainText(text) {
  return String(text).normalize("NFKC").replace(/\p{Cf}/gu, "")
    .replace(WORD, (word) => (isMixed(word) ? [...word].map((c) => LOOKALIKES.get(c) || c).join("") : word))
    .replace(/(\w)(?:\*+|__|`)(?=\w)/g, "$1").replace(/\*\*|__/g, "").replace(/[’‘]/g, "'");
}

/** Lines that go on in lower case are one sentence, so a line break cannot split a rule. */
export const joinLines = (text) => text.replace(/([^\n.!?:;|])[ \t]*\n[ \t]*(?=[a-z])/g, "$1 ");

/** Cut a very long line into overlapping pieces, so no rule can take seconds on it. */
export function pieces(line, size = 1500, overlap = 300) {
  if (line.length <= size) return [line];
  const out = [];
  for (let at = 0; at < line.length; at += size - overlap) out.push(line.slice(at, at + size));
  return out;
}

const COMMON = new Set("the a an and or to of in on for with is are be it this that you your not do if when from by as at use any all can will".split(" "));

/** True when most of the text is in a language the English wording rules cannot read. */
export function unreadable(text) {
  const words = String(text).replace(/https?:\S+/g, " ").match(/[\p{L}\p{M}']+/gu) || [];
  if (words.length < 6) return false;
  if (words.filter((w) => !/^[\p{Script=Latin}']+$/u.test(w)).length / words.length > 0.3) return true;
  return words.length >= 25 && words.filter((w) => COMMON.has(w.toLowerCase())).length / words.length < 0.04;
}

export const languageFlag = (agent) => ({
  rule: "language", level: "look", agent, title: "Not in English", quote: "",
  why: "The wording rules read only English, so most of this text was not checked.",
});

export const lookalikeFlag = (agent) => ({
  rule: "lookalike", level: "stop", agent, title: "Uses look-alike letters", quote: "",
  why: "Letters from another alphabet are mixed into English words. That hides words from checks like this one.",
});

const trimEnd = (text) => text.replace(/…$/, "");

/**
 * The full text in lines with the flagged ones marked, so each flag is seen in its place.
 * Returns [{ name, lines: [{ text, level }] }].
 */
export function markedText({ label, text }) {
  const parts = label.kind && label.kind !== "network"
    ? [{ name: "", text }] : label.agents.filter((a) => a.instructions).map((a) => ({ name: a.name, text: a.instructions }));
  return parts.map((part) => ({
    name: part.name,
    lines: String(part.text || "").split("\n").map((line) => {
      const clean = plainText(line).replace(/\s+/g, " ").replace(/^[-*•\s]+/, "").trim();
      const hits = clean ? label.flags.filter((flag) => {
        const quote = trimEnd(flag.quote);
        if (!quote || (part.name && !flag.agents.includes(part.name))) return false;
        return clean.includes(quote) || (clean.length > 11 && quote.includes(clean));
      }) : [];
      return { text: line, level: hits.some((f) => f.level === "stop") ? "stop" : hits.length ? "look" : "" };
    }),
  }));
}

/** A polite message for whoever shared the thing. */
export function questionFor({ label }) {
  const flags = label.flags.slice(0, 4).map((f) => `- ${f.title}${f.quote ? `: "${f.quote.slice(0, 140)}"` : ""}`);
  return [
    `Hi, I was about to use "${label.siteName}" and checked it first.`,
    flags.length ? "Could you tell me why it has this?" : "Nothing was flagged. Is this the newest version?",
    ...flags, "Thank you.",
  ].join("\n");
}
