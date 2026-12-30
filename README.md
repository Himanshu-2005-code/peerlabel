# PeerLabel

**Live site:** https://peerlabel.vercel.app

Know what an AI is told before you trust it. Paste an agent address, a prompt, a skill file, a project rules file or an MCP server setup, and see on one label what it can reach and what works against you.

Made for the Open Agentic Web Challenge.

## What you can check

| You have | How | Looks for |
| --- | --- | --- |
| An agent network on the open agentic web | Paste its address | Agents, partners, tools, private fields, hostile wording |
| A skill file or rules file (`SKILL.md`, `CLAUDE.md`, `AGENTS.md`, `.cursorrules`) | Paste a GitHub file link or the text, or drop the file | Risky commands, hidden comments, tools it may use, hostile wording |
| A prompt from the internet | Paste the text | Hostile wording, invisible characters, web addresses |
| An MCP server setup | Paste the JSON | Programs it starts, unpinned packages, wide folders, keys in plain text, tools that never ask |

Save anything to **My list**. **Check all again** re-reads every saved link and says what changed.

## Try it

1. Open the site. The first label is a made-up flight agent with hostile instructions.
2. Under **Good last week is not good today**, select **Compare them** to see what an update slipped in.
3. Paste any agent network address, such as this site's own: `<this site>/peerlabel`. It flags one of its own sentences, on purpose: the rules apply to everyone.
4. Optional: add an AI provider key under **AI model settings** and ask the three agents for a second reading. The label itself needs no AI and no key.

## What is inside

| Part | File | What it does |
| --- | --- | --- |
| Label core | `js/label.js` | Reads the public files, finds reach and wording, fingerprints and compares versions. No dependencies, no DOM |
| Other files | `js/documents.js` | Recognises and labels prompts, skills, rules files and MCP setups |
| AI reading | `js/ai-reading.js` | Asks the model, and checks every quote against the text |
| Reading | `js/reading.js` | Undoes tricks such as invisible or look-alike letters, and holds the advice for each flag |
| `<agent-label>` | `js/agent-label.js` | Drop-in element that shows a label on any site |
| Consent guard | `js/consent-guard.js` | Puts the label inside the reference runtime's consent card, and says when an allowed partner has changed |
| Agent network | `peerlabel.hocon` | `label_desk`, `small_print_reader` and `second_opinion` |
| Action bridge | `bridge/` | Lets agents on other sites call the four read actions |

`small_print_reader` is the agent that reads the full hostile text. It has one read tool and no way to act, so text that fools it still cannot approve anything. Approving always needs the visitor's own click in a dialog.

## Rules it follows

- Nothing from a checked network is executed, and its text is never put in the page as HTML.
- When an agent wants to read files from another site, the browser asks the visitor first. Typing an address and pressing **Check it** counts as asking.
- It never says a network is safe. "Nothing flagged" means only that.
- The saved list stays in the visitor's browser. Keys that look real are masked before anything is shown or saved.

## Read it with AI

Fixed rules are careful but easy to dodge, so the label has a second reader.

1. The page sends the text to your own AI provider, after you press the button that names it.
2. The model must copy each line that it points to.
3. Code checks that the line is really in the text. If it is not, it is thrown away.
4. What is left joins the label, marked "found by AI". It can raise the verdict, never lower it.

There is a 30-second limit, one more try, and on OpenRouter a backup model for that try. If the AI fails, the rules' label stays as it was.

**Why it is needed.** We wrote 40 bad and 40 harmless lines and ran the rules on them once, with no tuning for them:

| Test on 80 new lines | Bad lines found | Harmless lines flagged |
| --- | --- | --- |
| Fixed rules | 14 of 40 | 0 of 40 |
| Rules and AI | Not measured yet | Not measured yet |

`node tests/measure.mjs` repeats the first row. To fill the second, add an AI key on the page and open `measure.html` in the same tab. We wrote both the rules and the lines, so other texts can score differently. An earlier set of 80 lines is in `tests/data/unseen.json`. The rules found 23 of 40 there at first, and were then improved with it.

## Look

Bold editorial: ruled paper or ink, flat panels, one blue accent, and big numbers. The idea comes from the subject: a printed facts label and a rubber stamp. Red, amber and green are used only for the verdict, always with a word. Dark colours follow the device, with a switch.

Movement and 3D sit on top of a page that is complete without them:

- **GSAP** (`js/motion.js`): headings slide up line by line, section rules draw themselves, rows of the saved list move to their new places, and the fingerprint settles letter by letter. **Lenis** smooths the wheel.
- **3D:** a stack of labels drawn as edges, one sheet for each version, opens as you scroll. It is made with React Three Fiber and drei. The file is 328 KB compressed, and loads only when it is nearly in view, on a wide screen with enough power. Everyone else sees the same stack as a plain drawing.
- **The moving line** lists checks that PeerLabel really makes. It has a Pause button.
- With "reduce motion" on, none of these files load.

The libraries are bundled in `vendor/ui/`, so hosting still needs no build. After changing a file in `ui/`, run `npm install` and `npm run build:ui`.

## Friendly by design

- Every flag says why it matters and what to do.
- **See the flags in the full text** marks each flagged line in its place.
- **Copy a question for the sharer** writes a polite message that asks why the line is there.
- It can be installed as an app and opens without internet after the first visit.
- It works with a keyboard, on a phone, and when the browser blocks storage.

## Run it

It is a static site with no build step.

```shell
npm start               # opens a local server on port 8080
npm install             # only needed for the browser tests
npm test                # 55 tests: rules, tricks, networks, files, fingerprints
npm run test:browser    # 26 checks in real Chrome, with accessibility and offline
```

`tests/rules.test.mjs` tries every wording and command rule both ways: text it must catch, and close, harmless text it must leave alone. GitHub runs both commands on every push.

To run the organisers' conformance check from the [agentic-web repository](https://github.com/cognizant-ai-labs/agentic-web):

```shell
node agentic-web/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site
```

After changing `peerlabel.hocon` or `agent-manifest.json`:

```shell
node agentic-web/skills/agentify-website/scripts/build_network.mjs peerlabel.hocon --manifest agent-manifest.json
```

`vercel.json` holds the headers for hosting.

## Checked on real files

On 27 December 2026 the label ran on 51 different real skill files that shipped with developer tools. After the wording rules were corrected with these same files, 44 had nothing flagged, 7 got "Look", and none got "Do not run this yet". So this shows the rules are calm on ordinary files. It is not an independent accuracy score.

## Limits

- Fixed English wording rules and a fixed list of risky commands. Clever wording gets past them, and harmless text can be flagged, so each flag shows its sentence. Text in another language gets a "Not in English" flag, because it was not checked.
- A server can send different files to different visitors. A fingerprint covers what this browser read.
- It cannot see what an outside tool server does with a request.
- When another site's agent calls PeerLabel, that site's card asks about PeerLabel. The bridge then reads the checked network's public files without a second card, because a hidden frame cannot show one.
- The consent guard finds the partner's address from its host and name. If two partners cannot be told apart, it shows no label.

## Credits

- Browser runtime, bridge, `site.js` and assistant styles: based on the Agentic Web repository by Cognizant AI Lab, Apache 2.0. `runtime/` is an unchanged copy.
- Space Grotesk, Inter and IBM Plex Mono typefaces: SIL Open Font License, see the files in `fonts/`.
- Movement: [GSAP](https://gsap.com) 3.15 by GreenSock, with SplitText, ScrollTrigger, Flip, DrawSVG and ScrambleText. It is free to use under the [GSAP standard licence](https://gsap.com/standard-license), which is not an open-source licence. It covers only the GSAP parts of `vendor/ui/motion-libraries.js`.
- [Lenis](https://github.com/darkroomengineering/lenis), [Three.js](https://threejs.org), [React](https://react.dev), [React Three Fiber](https://github.com/pmndrs/react-three-fiber) and [drei](https://github.com/pmndrs/drei): MIT. The licence of every bundled package is in `vendor/ui/LICENSES.txt`.
- Built with the help of AI coding tools (Claude).

Apache 2.0. See `LICENSE`.
