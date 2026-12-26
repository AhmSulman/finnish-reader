// A page scroll bar for phones and tablets, which only show theirs for a moment.
(() => {
  "use strict";
  const touch = matchMedia("(pointer: coarse)"), page = document.documentElement;
  const bar = globalThis.Lukija.el("div", { class: "page-scroll", "aria-hidden": "true", hidden: true });
  document.body.append(bar);
  function draw() {
    const view = innerHeight, all = page.scrollHeight;
    bar.hidden = !touch.matches || all <= view + 4;
    if (bar.hidden) return;
    const size = Math.max(36, (view * view) / all);
    bar.style.height = size + "px";
    bar.style.transform = `translateY(${Math.min(1, Math.max(0, scrollY / (all - view))) * (view - size)}px)`;
  }
  let queued = false;
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  touch.addEventListener("change", queue);
  new ResizeObserver(queue).observe(document.body);
  queue();
})();
