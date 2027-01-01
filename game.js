// The rules of the game. Runs only on the host screen. No page or network code here.
export const READY_MS = 10000;
const AWAY_MS = 30000;
const MAX_PLAYERS = 100;
const PID = /^p[0-9a-f]{12}$/;

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Takes turns between rounds, using questions nobody has seen yet first.
export function pickQuestions(all, count, used = []) {
  const seen = new Set(used);
  const byRound = {};
  for (const i of shuffle(all.map((_, i) => i))) (byRound[all[i].round] ??= []).push(i);
  const piles = Object.values(byRound);
  for (const p of piles) p.sort((a, b) => seen.has(a) - seen.has(b));
  const picked = [];
  while (picked.length < count && piles.some((p) => p.length)) {
    for (const p of piles) if (p.length && picked.length < count) picked.push(p.shift());
  }
  return picked;
}

export const newGame = ({ teams, count, seconds }) => ({
  phase: "lobby", round: 1, teams: teams.map((name) => ({ name, score: 0, gained: 0 })),
  count, seconds, players: {}, removed: [], used: [], order: [], at: -1, options: [], startsAt: 0, endsAt: 0,
});

export const isHere = (p, now) => now - p.seen < AWAY_MS;

export function join(g, m, now) {
  if (!PID.test(m.pid) || g.removed.includes(m.pid)) return false;
  const team = Number.isInteger(m.team) && g.teams[m.team] ? m.team : null;
  const old = g.players[m.pid];
  if (old) {
    old.seen = now;
    if (g.phase !== "lobby" || team === null || team === old.team) return false;
    old.team = team;
    return true;
  }
  if (team === null || Object.keys(g.players).length >= MAX_PLAYERS) return false;
  const base = String(m.name ?? "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 16) || "Guest";
  const taken = new Set(Object.values(g.players).map((p) => p.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  g.players[m.pid] = { name, team, score: 0, gained: 0, answer: null, seen: now };
  return true;
}

export function remove(g, pid) {
  delete g.players[pid];
  g.removed.push(pid);
}

export function start(g, all, now) {
  g.order = pickQuestions(all, g.count, g.used);
  g.used = [...new Set([...g.used, ...g.order])];
  if (g.used.length >= all.length) g.used = [...g.order];
  g.at = -1;
  next(g, all, now);
}

export function next(g, all, now) {
  if (g.at + 1 >= g.order.length) { g.phase = "final"; return; }
  g.at++;
  g.options = shuffle(all[g.order[g.at]].answers.map((_, i) => i));
  g.startsAt = now + READY_MS;
  g.endsAt = g.startsAt + g.seconds * 1000;
  g.phase = "ready";
  for (const p of Object.values(g.players)) { p.answer = null; p.gained = 0; }
  for (const t of g.teams) t.gained = 0;
}

export function answer(g, m, now) {
  const p = PID.test(m.pid) && g.players[m.pid];
  if (!p) return false;
  p.seen = now;
  if (g.phase !== "question" || m.round !== g.round || m.at !== g.at || p.answer || now > g.endsAt) return false;
  if (!Number.isInteger(m.choice) || m.choice < 0 || m.choice >= g.options.length) return false;
  p.answer = { choice: m.choice, ms: Math.max(0, now - g.startsAt) };
  return true;
}

// Moves time along. Returns true when the screen should change.
export function tick(g, now) {
  if (g.phase === "ready" && now >= g.startsAt) { g.phase = "question"; return true; }
  if (g.phase === "question") {
    const here = Object.values(g.players).filter((p) => p.answer || isHere(p, now));
    if (now >= g.endsAt || (here.length && here.every((p) => p.answer))) { close(g, now); return true; }
  }
  return false;
}

// A team earns the AVERAGE of its players' points, so big and small teams are even.
// Someone whose phone dropped off does not count against their team.
export function close(g, now) {
  if (g.phase !== "question") return;
  g.phase = "reveal";
  for (const p of Object.values(g.players)) {
    const right = p.answer && g.options[p.answer.choice] === 0;
    p.gained = right ? Math.round(1000 - 500 * Math.min(1, p.answer.ms / (g.seconds * 1000))) : 0;
    p.score += p.gained;
  }
  g.teams.forEach((t, i) => {
    const members = Object.values(g.players).filter((p) => p.team === i && (p.answer || isHere(p, now)));
    t.gained = members.length ? Math.round(members.reduce((s, p) => s + p.gained, 0) / members.length) : 0;
    t.score += t.gained;
  });
}

export function again(g) {
  g.phase = "lobby";
  g.round++;
  g.at = -1;
  for (const p of Object.values(g.players)) Object.assign(p, { score: 0, gained: 0, answer: null });
  for (const t of g.teams) Object.assign(t, { score: 0, gained: 0 });
}

// Equal scores share a place.
export const standings = (list) =>
  list.map((x) => ({ ...x, place: 1 + list.filter((y) => y.score > x.score).length })).sort((a, b) => a.place - b.place);

// What the phones are told. The right answer is left out until the reveal.
export function view(g, all, now) {
  const v = {
    phase: g.phase, round: g.round, at: g.at, total: g.order.length || g.count, removed: g.removed,
    teams: g.teams.map((t) => ({ name: t.name, score: t.score, gained: t.gained })), players: {},
  };
  const showing = ["ready", "question", "reveal"].includes(g.phase);
  if (showing) {
    const q = all[g.order[g.at]];
    v.q = { round: q.round, question: q.question, picture: q.picture };
    v.left = Math.max(0, (g.phase === "ready" ? g.startsAt : g.endsAt) - now);
    if (g.phase !== "ready") v.q.options = g.options.map((i) => q.answers[i]);
    if (g.phase === "reveal") { v.q.right = g.options.indexOf(0); v.q.story = q.story; }
  }
  for (const [pid, p] of Object.entries(g.players)) {
    v.players[pid] = { name: p.name, team: p.team, score: p.score, gained: p.gained, answered: !!p.answer };
    if (g.phase === "reveal" && p.answer) v.players[pid].choice = p.answer.choice;
  }
  return v;
}
