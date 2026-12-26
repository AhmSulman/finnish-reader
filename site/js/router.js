// Shows the tab named in the address, e.g. #dictionary/kauppa.
(() => {
  "use strict";
  const L = globalThis.Lukija, names = ["path", "reader", "vocabulary", "dictionary", "grammar", "writing", "speaking", "guide"];
  const node = (n) => document.getElementById(n === "reader" ? "reader" : "view-" + n);
  let current = "reader";
  function decode(s) { try { return decodeURIComponent(s); } catch { return s; } }
  function route() {
    const [name, ...args] = location.hash.slice(1).split("/").map(decode);
    const tab = names.includes(name) ? name : "reader";
    L.stopAll(); L.hideWord(); L.views[current]?.hide?.();
    current = tab;
    for (const n of names) node(n).hidden = n !== tab;
    document.getElementById("reader-nav").hidden = tab !== "reader";
    document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    // Keep the open tab in sight when the menu is wider than the screen.
    const menu = document.querySelector(".tabs"), open = menu.querySelector("[aria-current]");
    menu.scrollLeft = open.offsetLeft - menu.offsetLeft - (menu.clientWidth - open.offsetWidth) / 2;
    document.title = tab === "reader" ? "Lukija: a Finnish reader" : `${tab[0].toUpperCase()}${tab.slice(1)} · Lukija`;
    L.views[tab]?.show(args.filter(Boolean));
    scrollTo(0, 0);
  }
  addEventListener("hashchange", route);
  route();
})();
