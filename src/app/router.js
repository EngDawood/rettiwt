// Shows the page named by the URL's hash: #/<view>/<id>?<query>
import { $, msg } from "./dom.js";

let views = {}, loggedIn = false, flash, rendering = 0;

/** View functions by name; each returns the elements of its page. */
export const defineViews = (byName) => { views = byName; };
export const setLoggedIn = (value) => { loggedIn = value; };

/** Message to show once the next page is there. */
export const flashNext = (text, ok) => { flash = [text, ok]; };

export const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

export async function render() {
  if (!loggedIn) return;
  const turn = ++rendering;
  const [path, search] = (location.hash.slice(2) || "accounts").split("?");
  const [name, id] = path.split("/");
  const view = Object.hasOwn(views, name) ? name : "accounts";
  for (const b of $("nav").querySelectorAll("[data-view]")) b.classList.toggle("active", b.dataset.view === view);
  try {
    const content = await views[view](id, Object.fromEntries(new URLSearchParams(search)));
    if (turn !== rendering || !loggedIn) return; // a newer page took over
    $("view").replaceChildren(...content.filter(Boolean));
    msg(...(flash || []));
    flash = undefined;
  } catch (e) {
    if (turn === rendering && loggedIn) { $("view").replaceChildren(); msg(e.message); }
  }
}
