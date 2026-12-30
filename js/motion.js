// Movement for the page. app.js loads this file only when the device allows motion, and the page is
// complete without it. Nothing is hidden before it moves, so a failure here never hides content.
import { Flip, Lenis, ScrollTrigger, SplitText, gsap } from "../vendor/ui/motion-libraries.js";

const still = matchMedia("(prefers-reduced-motion: reduce)");
const $ = (id) => document.getElementById(id);

export class Motion {
  constructor() {
    this.lenis = new Lenis({ autoRaf: false, anchors: true, allowNestedScroll: true });
    this.lenis.on("scroll", ScrollTrigger.update);
    this.tick = (time) => this.lenis.raf(time * 1000);
    gsap.ticker.add(this.tick);
    gsap.ticker.lagSmoothing(0);
    this.headings();
    this.dividers();
    this.stack();
    still.addEventListener("change", () => { if (still.matches) this.end(); }, { once: true });
  }

  /** Lines slide up out of a mask. The heading keeps its words for screen readers, then goes back to plain text. */
  rise(node, vars = {}) {
    const split = SplitText.create(node, { type: "lines", mask: "lines", linesClass: "line" });
    return gsap.from(split.lines, { yPercent: 125, duration: 0.5, stagger: 0.07, ease: "power3.out", onComplete: () => split.revert(), ...vars });
  }

  headings() {
    this.waiting = [...document.querySelectorAll("main h2:not(dialog h2)")].map((node) => ScrollTrigger.create({ trigger: node, start: "top 92%", once: true, onEnter: () => this.rise(node) }));
  }

  /** Section rules draw themselves from left to right. */
  dividers() {
    for (const section of document.querySelectorAll(".card, .band, .assistant")) {
      if (section.getBoundingClientRect().bottom < innerHeight) continue;
      ScrollTrigger.create({ trigger: section, start: "bottom 96%", once: true, onEnter: () => {
        const width = section.clientWidth;
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "drawn-rule"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("viewBox", `0 0 ${width} 2`);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
        line.setAttribute("d", `M0 1H${width}`);
        svg.append(line); section.append(svg); section.classList.add("drawing");
        gsap.from(line, { drawSVG: 0, duration: 0.6, ease: "power2.inOut", onComplete: () => { svg.remove(); section.classList.remove("drawing"); } });
      } });
    }
  }

  /** The first screen, set under the opening and played as it leaves. Nothing that can be clicked moves. */
  first() {
    const line = gsap.timeline({ paused: true });
    line.add(this.rise($("title"), { stagger: 0.09 }), 0).from(".pitch > p:first-of-type, #label", { y: -26, duration: 0.35, stagger: 0.06, ease: "power3.out", clearProps: "transform" }, 0.1);
    this.opening = line;
  }

  /** A new label wipes in. */
  wipe(node) {
    gsap.fromTo(node, { clipPath: "inset(-10px 100% -10px -10px)" }, { clipPath: "inset(-10px -10px -10px -10px)", duration: 0.18, ease: "power1.inOut", clearProps: "clipPath", overwrite: true });
  }

  /** The short fingerprint settles letter by letter. It is decoration: the label holds the same text. */
  print(node, text) { gsap.to(node, { duration: 0.7, overwrite: true, scrambleText: { text, chars: "0123456789abcdef", speed: 0.6 } }); }

  /** Rows of the saved list move to their new places. */
  move(change) {
    const state = Flip.getState("#mine-list li");
    change();
    ScrollTrigger.refresh();
    Flip.from(state, { targets: "#mine-list li", duration: 0.35, ease: "power2.inOut", absolute: false });
  }

  /** The 3D stack: only on wide screens with enough power, and only when it is nearly in view. */
  stack() {
    const box = $("stack");
    const strong = innerWidth > 900 && !navigator.connection?.saveData && (navigator.deviceMemory ?? 8) >= 4 && (navigator.hardwareConcurrency ?? 8) >= 4;
    if (!strong || !document.createElement("canvas").getContext("webgl2")) return;
    ScrollTrigger.create({ trigger: box, start: "top 140%", once: true, onEnter: async () => {
      try {
        const { start } = await import("../vendor/ui/scene.js");
        if (this.over) return;
        const host = document.createElement("div");
        host.className = "stack-3d";
        box.append(host);
        const colours = () => ({ ink: getComputedStyle(box).color, panel: getComputedStyle(box).backgroundColor });
        this.scene = start(host, colours(), () => box.classList.add("live"));
        host.addEventListener("webglcontextlost", () => this.flat(), true);
        this.repaint = () => this.scene?.paint(colours());
        new MutationObserver(this.repaint).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
        matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.repaint());
        ScrollTrigger.create({ trigger: box, start: "top 85%", end: "bottom 35%", onUpdate: ({ progress }) => this.scene?.set({ spread: progress }) });
        box.addEventListener("pointermove", (event) => {
          const r = box.getBoundingClientRect();
          this.scene?.set({ x: (event.clientX - r.left) / r.width * 2 - 1, y: (event.clientY - r.top) / r.height * 2 - 1 });
        });
      } catch { this.flat(); }
    } });
  }

  /** Back to the drawing that is in the page. */
  flat() {
    $("stack").classList.remove("live");
    try { this.scene?.end(); } catch { /* already gone */ }
    this.scene = null;
    $("stack").querySelector(".stack-3d")?.remove();
  }

  /** The person turned motion off while the page was open. */
  end() {
    this.over = true;
    this.opening?.progress(1);
    gsap.globalTimeline.getChildren(true, true, false).forEach((tween) => tween.progress(1));
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    gsap.ticker.remove(this.tick);
    this.lenis.destroy();
    this.flat();
  }
}
