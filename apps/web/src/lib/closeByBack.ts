import { back, navigate, PARAMS_EVENT } from "../router.ts";

// history.back() lands later than a navigation made right after it. WebKit then
// pops the new entry and the screen the person chose is undone (#667). We catch
// the late landing and push the screen they chose again.
interface Pending {
  target: string;
  moved: string | null;
}

let pending: Pending | null = null;
let listening = false;

const onChange = (event: Event) => {
  if (!pending) return;
  const here = window.location.hash;
  const traversal = event.type === "popstate" && window.history.state !== null;
  if (here !== pending.target || !traversal) {
    if (here !== pending.target) pending.moved = here;
    return;
  }
  const moved = pending.moved;
  pending = null;
  if (moved) navigate(moved);
};

const listen = () => {
  if (listening) return;
  listening = true;
  for (const name of ["popstate", "hashchange", PARAMS_EVENT])
    window.addEventListener(name, onChange);
};

/** Go back one entry, to the entry whose hash is `target`. */
export const closeByBack = (target: string): void => {
  listen();
  pending = { target, moved: null };
  back();
};
