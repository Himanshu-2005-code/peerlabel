// The page's operations as website_* tools. Each one calls the code the page's buttons call.
import { App } from "./js/app.js";
import { Checks, SHARED, shape } from "./js/checks.js";

export function registerActions(actions) {
  actions.register({
    name: "get_label_state",
    description: "Read the page: the label it shows now, whether that version is approved and what changed since, the networks approved in this browser, and the addresses of the samples.",
    effect: "read",
    inputSchema: shape({}),
    execute: () => App.page.state(),
  });
  const onPage = {
    check_network: async ({ url }) => (await App.page.allowed(url)) || App.page.check(url),
    check_text: ({ text }) => { document.getElementById("network-url").value = text; return App.page.check(text, false); },
    compare_networks: async ({ before_url: a, after_url: b }) => (await App.page.allowed(a, b)) || App.page.compare(a, b),
    read_instructions: async ({ url, agent }) => (await App.page.allowed(url)) || Checks.instructions(url, agent),
  };
  for (const action of SHARED) actions.register({ ...action, execute: onPage[action.name] || action.execute });
  actions.register({
    name: "approve_network",
    description: "Save the version on the page's label as approved in this browser, so later changes stand out. Give its fingerprint. The browser asks the visitor first.",
    effect: "irreversible",
    inputSchema: shape({ fingerprint: { type: "string", minLength: 12, maxLength: 64, description: "The fingerprint from the label on the page." } }),
    execute: (args) => App.page.approve(args.fingerprint),
  });
}
