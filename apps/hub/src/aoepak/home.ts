// aoepak.com front page: how many Pakistani players are in a game right now, in the nav ("Players · 3 live")
// and the hero chip. The list itself is on /players (players.ts).

import { loadPeople, watchLive } from "./data";

async function start() {
  const els = document.querySelectorAll<HTMLElement>("[data-live-count]");
  if (!els.length) return;
  // the spinner next to "Meet the players" goes once the first check is back (or the list can't load)
  const done = () => document.querySelectorAll<HTMLElement>("[data-live-loading]").forEach((el) => (el.hidden = true));
  let people;
  try { people = await loadPeople(); } catch { done(); return; }
  if (!people.length) { done(); return; }
  watchLive(people, ({ playing }) => {
    done();
    els.forEach((el) => (el.textContent = String(playing)));
    document.querySelectorAll<HTMLElement>("[data-live-wrap]").forEach((el) => el.toggleAttribute("hidden", playing === 0));
  }, 120_000, done);
}
start();
