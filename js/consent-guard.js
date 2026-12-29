// Puts a PeerLabel inside the consent card of the reference runtime, and says when a
// partner is no longer the version the visitor allowed before.
//
//   import { guardConsent } from "https://YOUR-HOST/js/consent-guard.js";
//   const { engine } = await boot("#agent-app", options);
//   guardConsent(engine);
//
// It only adds information. The runtime's own card still asks, and the visitor decides.
import { Approvals, checkNetwork } from "./label.js";

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

function hostOf(value) {
  try { return new URL(value).host; } catch { return String(value || ""); }
}

const engineName = (ref) => new URL(ref).pathname.slice(1).replace(/[^A-Za-z0-9_]/g, "_").slice(0, 60);

/**
 * Find the partner's network URL. The runtime's card names only the host and a label, so
 * look the host up in the networks this page has loaded. With two networks on one host,
 * the label decides, and without a match there is no label rather than a wrong one.
 */
export function partnerUrl(info, engine) {
  if (info?.kind !== "network") return null;
  const configs = [engine?.top?.network?.config];
  for (const session of engine?.registry?.cache?.values?.() || []) configs.push(session?.network?.config);
  const found = new Map();
  for (const config of configs) {
    for (const tool of config?.tools || []) {
      for (const ref of tool?.tools || []) {
        if (typeof ref === "string" && /^https?:/i.test(ref) && hostOf(ref) === hostOf(info.peerOrigin)) {
          found.set(ref, config.link_labels?.[ref]);
        }
      }
    }
  }
  if (found.size === 1) return [...found.keys()][0];
  // Without a label of its own, the engine shows the network's name with plain letters.
  const named = [...found].filter(([ref, label]) => (label || engineName(ref)) === info.peerLabel);
  return named.length === 1 ? named[0][0] : null;
}

/**
 * Wrap engine.onConsent. options.show(checked, status, info) can replace the drawing.
 * Returns a function that takes the guard off again.
 */
export function guardConsent(engine, options = {}) {
  const ask = engine.onConsent;
  if (typeof ask !== "function") throw new Error("Call guardConsent after boot(), when the runtime has its consent card.");
  const approvals = new Approvals(options.storage === undefined ? browserStorage() : options.storage);
  const show = options.show || showInCard;
  engine.onConsent = async (info) => {
    const url = partnerUrl(info, engine);
    // Ask at once: a slow or broken partner must never hold up the visitor's own choice.
    const answer = ask(info);
    const card = typeof document === "undefined" ? null : waitingCard();
    if (!url) return answer;
    let checked = null;
    const reading = checkNetwork(url, options).then(async (result) => {
      checked = result;
      await show(result, approvals.status(result), info, card);
    }).catch((error) => (options.failed || showFailure)(error, info, card));
    const decision = await answer;
    if ((decision === "allow" || decision === "always") && checked) approvals.approve(checked);
    void reading;
    return decision;
  };
  return () => { engine.onConsent = ask; };
}

/** The newest card that still waits for an answer. A sample or an answered card has no buttons. */
function waitingCard() {
  const cards = [...document.querySelectorAll(".ns-consent")].filter((card) => card.querySelector(".ns-consent-actions button"));
  return cards[cards.length - 1] || null;
}

/** The card, if the visitor has not answered it in the meantime. */
const open = (card) => (card?.isConnected && card.querySelector(".ns-consent-actions") ? card : null);

async function showInCard(checked, status, info, given) {
  const { AgentLabel } = await import("./agent-label.js");
  const card = open(given);
  if (!card) return;
  const box = document.createElement("div");
  box.className = "peerlabel-in-card";
  if (status.state === "changed") {
    const warning = document.createElement("p");
    warning.textContent = `Changed since you last allowed it: ${status.changes.length} differences. First: ${status.changes[0]?.text || "a setting"}`;
    box.append(warning);
  }
  const label = new AgentLabel();
  label.setAttribute("compact", "");
  label.show(checked);
  box.append(label);
  card.insertBefore(box, card.querySelector(".ns-consent-actions"));
}

function showFailure(error, info, given) {
  const card = open(given);
  if (!card) return;
  const note = document.createElement("p");
  note.textContent = "PeerLabel could not read this partner's network, so there is no label.";
  card.insertBefore(note, card.querySelector(".ns-consent-actions"));
}
