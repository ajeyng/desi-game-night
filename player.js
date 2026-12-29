// The phone screen: every player opens this.
import { topicFor, cleanCode, serverFor } from "./config.js";
import { connect } from "./mqtt.js";
import { SHAPES, maker, show, points, ordinal } from "./ui.js";
import { standings } from "./game.js";

const SAVE = "desi-game-night-player";

export function mountPlayer({ window }) {
  const doc = window.document, root = doc.getElementById("app"), h = maker(doc);
  let me = {};
  try { me = JSON.parse(window.localStorage.getItem(SAVE)) || {}; } catch { /* first visit */ }
  if (!/^p[0-9a-f]{12}$/.test(me.pid)) {
    me = { pid: "p" + [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("") };
  }
  const save = () => { try { window.localStorage.setItem(SAVE, JSON.stringify(me)); } catch { /* private mode */ } };

  const asked = cleanCode(new URL(window.location.href).searchParams.get("room"));
  let code = asked || me.room || "", team = me.room === code ? me.team ?? null : null;
  let link = null, v = null, heard = 0, since = 0, deadline = 0, pick = null, problem = "", choosing = false, moving = false, drawn = "";

  const say = (m) => link?.publish(topicFor(code, "players"), { ...m, pid: me.pid });
  const mine = () => v?.players[me.pid];
  const askToJoin = () => say({ type: "join", name: me.name, team });
  const sendPick = () => say({ type: "answer", round: pick.round, at: pick.at, choice: pick.choice });
  const waiting = () => pick && v?.phase === "question" && pick.round === v.round && pick.at === v.at && !mine()?.answered;

  function leave(why = "") {
    link?.stop();
    link = v = pick = team = null;
    choosing = moving = false;
    problem = why;
    me.room = me.team = undefined;
    save();
    render();
  }

  function enter() {
    const server = serverFor(code);
    if (code.length !== 6 || !server) { problem = "That room code does not look right. Check the host screen."; return render(); }
    problem = "";
    since = Date.now();
    me.room = code;
    me.team = team;
    save();
    moving = false;
    link?.stop();
    link = connect({ url: server.url, subscribe: topicFor(code, "host"), onMessage: update, onStatus: (ok) => { if (ok && mine()) say({ type: "ping" }); } });
    render();
  }

  function update(m) {
    if (!m.players || !Array.isArray(m.teams) || !Array.isArray(m.removed)) return;
    v = m;
    heard = Date.now();
    if (m.removed.includes(me.pid)) return leave("The host removed you from this room.");
    if (m.left != null) deadline = heard + m.left;
    if (mine() && (mine().team === team || m.phase !== "lobby")) moving = false;
    if (mine() && !moving) team = me.team = mine().team;
    else if (team !== null) askToJoin();
    render();
  }

  // Messages can get lost, so anything the host has not confirmed is sent again.
  const loop = setInterval(() => {
    if (!link) return;
    if (waiting()) sendPick();
    if (v && Date.now() - heard > 7000 && Date.now() - link.lastHeard() > 7000 && Date.now() - since > 7000) { since = Date.now(); link.reconnect(); }
    render();
  }, 1500);
  const ping = setInterval(() => mine() && say({ type: "ping" }), 8000);
  const clock = setInterval(() => {
    const el = doc.getElementById("clock");
    if (el) el.textContent = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  }, 200);
  doc.addEventListener("visibilitychange", () => {
    if (!doc.hidden && link && Date.now() - heard > 3000) { since = Date.now(); link.reconnect(); }
  });

  const button = (id, label, onclick, extra) => h("button", { id, type: "button", onclick, ...extra }, label);

  const joinForm = () => [
    h("h1", null, "Desi Game Night"),
    problem && h("p", { class: "problem", role: "alert" }, problem),
    h("form", { onsubmit: (e) => {
      e.preventDefault();
      const next = cleanCode(doc.getElementById("room").value);
      if (next !== code || next !== me.room) team = null;
      code = next;
      me.name = doc.getElementById("name").value.trim().slice(0, 16);
      if (!me.name) { problem = "Type your name first."; return render(); }
      enter();
    } },
      h("label", { for: "room" }, "Room code", h("input", { id: "room", class: "code", value: code, maxlength: 8, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", required: true })),
      h("label", { for: "name" }, "Your first name or nickname", h("input", { id: "name", value: me.name || "", maxlength: 16, autocomplete: "off", required: true })),
      h("button", { id: "go", class: "main" }, "Join")),
    h("p", { class: "note" }, "Running the game? ", h("a", { href: "host.html" }, "Open the host screen")),
  ];

  const teamPicker = () => [
    h("h1", null, `Hi ${me.name}, pick your team`),
    h("div", { class: "teams" }, v.teams.map((t, i) => button(`team${i}`,
      [h("strong", null, t.name), h("span", null, `${Object.values(v.players).filter((p) => p.team === i).length} in`)],
      () => { team = me.team = i; choosing = false; moving = true; save(); askToJoin(); render(); }, { class: `team t${i}` }))),
  ];

  const banner = () => h("p", { class: `banner t${mine().team}` }, h("strong", null, mine().name), h("span", null, v.teams[mine().team].name));

  function playing() {
    const q = v.q, p = mine();
    const chosen = pick && pick.round === v.round && pick.at === v.at ? pick.choice : null;
    const head = [banner(), h("div", { class: "top" }, h("p", null, `Question ${v.at + 1} of ${v.total}`), v.phase !== "reveal" && h("p", { id: "clock", class: "clock" }))];
    const ask = [q.picture && h("p", { class: "picture" }, q.picture), h("h1", { class: "ask" }, q.question)];
    if (v.phase === "ready") return [head, ask, h("p", { class: "lead" }, "Get ready…")];
    if (v.phase === "question") {
      const locked = p.answered || chosen !== null;
      return [head, ask,
        h("div", { class: "answers" }, q.options.map((text, i) => button(`answer${i}`, [h("span", { "aria-hidden": "true" }, SHAPES[i]), h("span", { class: "text" }, text)],
          () => { if (pick && pick.round === v.round && pick.at === v.at) return; pick = { round: v.round, at: v.at, choice: i }; sendPick(); render(); },
          { class: `answer a${i}${chosen === i ? " chosen" : ""}`, disabled: locked, "aria-pressed": String(chosen === i) }))),
        h("p", { class: "note", role: "status" }, p.answered ? "Answer locked in. Waiting for the others." : chosen !== null ? "Sending your answer…" : "Faster correct answers score more.")];
    }
    const right = p.choice === q.right, t = v.teams[p.team];
    return [head,
      h("div", { class: `result ${right ? "yes" : "no"}`, role: "status" }, h("h1", null, right ? `Correct! +${points(p.gained)}` : p.choice == null ? "No answer this time" : "Not this one"),
        h("p", null, `Answer: ${q.options[q.right]}`)),
      h("p", { class: "story" }, q.story),
      h("p", { class: "lead" }, `${t.name} earned ${points(t.gained)} and has ${points(t.score)}.`),
      h("p", { class: "note" }, `Your own score: ${points(p.score)}`)];
  }

  function finished() {
    const p = mine(), table = standings(v.teams.map((t, i) => ({ ...t, i }))), us = table.find((t) => t.i === p.team);
    const tied = table.filter((t) => t.place === us.place).length > 1;
    return [banner(), h("h1", { class: "winner" }, us.place === 1 ? (tied ? "You tied for first!" : "Your team won!") : `Your team came ${ordinal(us.place)}`),
      h("ol", { class: "people" }, table.map((t) => h("li", null, `${ordinal(t.place)}  ${t.name}: ${points(t.score)}`))),
      h("p", { class: "note" }, `Your own score: ${points(p.score)}`)];
  }

  function screen() {
    if (!link) return joinForm();
    if (!v) {
      const slow = Date.now() - since > 10000;
      return [h("h1", null, slow ? "Still looking for the room" : "Finding the room…"), h("p", { class: "lead" }, `Room ${code}`),
        slow && h("p", null, "Check the code on the host screen, and that the host screen is open. If both are right, switch this phone between Wi-Fi and mobile data."),
        button("back", "Change the code", () => leave(), { class: "quiet" })];
    }
    if (choosing || (!mine() && team === null)) return teamPicker();
    if (!mine()) return [h("h1", null, "Joining…"), h("p", { class: "note" }, Object.keys(v.players).length >= 100 ? "This room is full." : "Waiting for the host screen.")];
    if (v.phase === "lobby") return [banner(), h("h1", null, "You're in!"), h("p", { class: "lead" }, "Watch the host screen. The game starts soon."),
      button("change", "Change team", () => { choosing = true; render(); }, { class: "quiet" }), button("leave", "Leave", () => leave(), { class: "quiet" })];
    return v.phase === "final" ? finished() : playing();
  }

  // Only redraws when something visible changed, so taps and typing are never interrupted.
  function render() {
    if (v && v.phase !== "lobby") choosing = false;
    const quiet = v && Date.now() - heard > 7000;
    const key = JSON.stringify([!!link, v && { ...v, left: 0 }, team, pick, problem, choosing, quiet, !v && Date.now() - since > 10000]);
    if (key === drawn) return;
    drawn = key;
    show(doc, root, quiet && h("p", { class: "problem", role: "alert" }, "Lost touch with the host screen. Reconnecting…"), screen());
    const el = doc.getElementById("clock");
    if (el) el.textContent = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  }

  if (me.name && code && code === me.room) enter(); else render();
  return { stop: () => { [loop, ping, clock].forEach(clearInterval); link?.stop(); } };
}
