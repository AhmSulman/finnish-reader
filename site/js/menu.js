// Moving through the menu: arrows, mouse wheel, dragging, and swiping between tabs.
(() => {
  "use strict";
  const menu = document.querySelector(".tabs"), left = document.getElementById("menu-left"), right = document.getElementById("menu-right");
  const room = () => menu.scrollWidth - menu.clientWidth;
  function update() {
    // The arrows take space themselves, so leave them out when deciding if the menu fits.
    left.hidden = right.hidden = room() - (left.hidden ? 0 : left.offsetWidth + right.offsetWidth) <= 2;
    left.disabled = menu.scrollLeft <= 1;
    right.disabled = menu.scrollLeft >= room() - 1;
  }
  const slide = (way) => menu.scrollBy({ left: way * menu.clientWidth * 0.7, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  left.onclick = () => slide(-1);
  right.onclick = () => slide(1);
  menu.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(menu);
  addEventListener("resize", update);
  update();

  menu.addEventListener("wheel", (e) => {
    if (room() <= 1 || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    menu.scrollLeft += e.deltaMode ? e.deltaY * 30 : e.deltaY;
  }, { passive: false });

  // Drag with the mouse. Fingers already scroll it.
  let from = null, dragged = false;
  menu.addEventListener("dragstart", (e) => e.preventDefault());
  menu.addEventListener("pointerdown", (e) => { dragged = false; if (e.pointerType === "mouse" && e.button === 0) from = { x: e.clientX, at: menu.scrollLeft }; });
  addEventListener("pointermove", (e) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) > 6) dragged = true;
    if (dragged) menu.scrollLeft = from.at - (e.clientX - from.x);
  });
  addEventListener("pointerup", () => { from = null; });
  menu.addEventListener("click", (e) => { if (dragged) { e.preventDefault(); dragged = false; } }, true);

  // Swipe the page to change tab. Skips the screen edges (the phone's own Back gesture),
  // anything that scrolls or takes text, and a recording in progress.
  let touch = null;
  addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    touch = e.touches.length === 1 && e.target.closest?.("main") && !e.target.closest(".scroll, input, textarea, select")
      && t.clientX > 28 && t.clientX < innerWidth - 28 && !document.querySelector(".record.on") ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!touch) return;
    const t = e.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y, quick = Date.now() - touch.at < 700;
    touch = null;
    if (!quick || Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy) || String(getSelection())) return;
    const tabs = [...menu.querySelectorAll("a")], next = tabs[tabs.findIndex((a) => a.hasAttribute("aria-current")) + (dx < 0 ? 1 : -1)];
    if (next) location.hash = next.getAttribute("href");
  }, { passive: true });
  addEventListener("touchcancel", () => { touch = null; });
})();
