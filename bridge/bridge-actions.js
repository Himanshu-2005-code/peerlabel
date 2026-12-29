// The reads PeerLabel shares with every site that calls its network. They read only public
// files, which the calling page could fetch itself, so any origin may use them. Approvals
// stay on PeerLabel's own page and are not shared.
import { SHARED } from "../js/checks.js";

export function registerActions(actions) {
  for (const action of SHARED) actions.register({ ...action, availability: "bridge", callerOrigins: ["*"] });
}
