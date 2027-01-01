// The host screen: put this on the TV or share it on the video call.
import { questions } from "./questions.js";
import { servers, defaultTeams, topicFor, makeCode, serverFor } from "./config.js";
import { connect } from "./mqtt.js";
import * as game from "./game.js";
import { qr } from "./qr.js";
import { SHAPES, maker, show, points, ordinal } from "./ui.js";

const SAVE = "desi-game-night-host";
const SAVE_FOR = 6 * 60 * 60 * 1000;

export function mountHost({ window }) {
  const doc = window.document, root = doc.getElementById("app"), h = maker(doc);
  let g = null, code = "", link = null, online = false, problem = "", timer = 0, beat = 0, soon = 0;
  const setup = { names: [...defaultTeams], teams: 2, count: Math.min(12, questions.length), seconds: 20 };

  const save = () => {
    try { window.localStorage.setItem(SAVE, JSON.stringify({ code, g, when: Date.now() })); } catch { /* private mode */ }
  };
  const saved = () => {
    try {
      const s = JSON.parse(window.localStorage.getItem(SAVE));
      return s && s.g && serverFor(s.code) && Date.now() - s.when < SAVE_FOR ? s : null;
    } catch { return null; }
  };
  const tell = () => link?.publish(topicFor(code, "host"), game.view(g, questions, Date.now()));
  const changed = () => { clearTimeout(soon); soon = 0; save(); tell(); render(); };
  // With a full room, many people join or answer at once. Group those into one update.
  const changedSoon = () => { save(); render(); soon ||= setTimeout(() => { soon = 0; if (g) tell(); }, 250); };

  function listen(m) {
    const now = Date.now();
    const p = g.players[m.pid];
    if (m.type === "ping" && p) p.seen = now;
    else if (m.type === "join" && game.join(g, m, now)) changedSoon();
    else if (m.type === "answer" && game.answer(g, m, now)) { if (game.tick(g, now)) changed(); else changedSoon(); }
  }

  function openRoom(server) {
    link = connect({
      url: server.url, subscribe: topicFor(code, "players"), onMessage: listen,
      onStatus: (ok) => { online = ok; if (ok) tell(); render(); },
    });
    clearInterval(timer);
    clearInterval(beat);
    timer = setInterval(() => (game.tick(g, Date.now()) ? changed() : clock()), 200);
    beat = setInterval(tell, 2000);
  }

  // Tries each message service in turn until one answers.
  async function createRoom() {
    const names = setup.names.slice(0, setup.teams).map((n, i) => n.trim().slice(0, 20) || defaultTeams[i]);
    problem = "";
    show(doc, root, h("h1", null, "Opening a room…"), h("p", { class: "note", role: "status" }, "This can take up to 25 seconds."));
    for (const server of servers) {
      const ok = await new Promise((done) => {
        const test = connect({ url: server.url, subscribe: topicFor("test", "none"), onMessage() {}, onStatus: (up) => up && finish(true) });
        const wait = setTimeout(() => finish(false), 8000);
        function finish(result) { clearTimeout(wait); setTimeout(() => test.stop()); done(result); }
      });
      if (!ok) continue;
      code = makeCode(server.letter);
      g = game.newGame({ teams: names, count: setup.count, seconds: setup.seconds });
      save();
      openRoom(server);
      return render();
    }
    problem = "Could not reach any message service. Check the internet connection, or try another network: some work and school Wi-Fi blocks them.";
    render();
  }

  function closeRoom() {
    clearTimeout(soon);
    soon = 0;
    clearInterval(timer);
    clearInterval(beat);
    link?.stop();
    link = g = null;
    online = false;
    try { window.localStorage.removeItem(SAVE); } catch { /* private mode */ }
    render();
  }

  const joinUrl = () => new URL(`./?room=${code}`, window.location.href).href;
  const button = (id, label, onclick, extra) => h("button", { id, type: "button", onclick, ...extra }, label);
  const chooser = (id, label, options, value, set) => h("label", { for: id }, label,
    h("select", { id, onchange: (e) => { set(Number(e.target.value)); render(); } },
      options.map(([v, text]) => h("option", { value: v, selected: v === value }, text))));

  function setupScreen() {
    const old = saved();
    const counts = [4, 8, 12, 16, 20, 32].filter((n) => n < questions.length).concat(questions.length);
    return [
      h("h1", null, "Desi Game Night"),
      h("p", { class: "lead" }, "Everyone answers on their own phone. Each team scores the average of its players."),
      old && h("section", { class: "strip" }, h("p", null, `Room ${old.code} is still saved on this device.`),
        button("resume", "Resume that game", () => { code = old.code; g = old.g; openRoom(serverFor(code)); render(); })),
      problem && h("p", { class: "problem", role: "alert" }, problem),
      h("form", { class: "setup", onsubmit: (e) => { e.preventDefault(); createRoom(); } },
        h("div", { class: "row" },
          chooser("teams", "Teams", [2, 3, 4, 5, 6].map((n) => [n, n]), setup.teams, (n) => { setup.teams = n; }),
          chooser("count", "Questions", counts.map((n) => [n, n]), setup.count, (n) => { setup.count = n; }),
          chooser("seconds", "Time to answer", [10, 15, 20, 30, 45].map((n) => [n, `${n} seconds`]), setup.seconds, (n) => { setup.seconds = n; })),
        h("div", { class: "names" }, setup.names.slice(0, setup.teams).map((name, i) =>
          h("label", { for: `name${i}` }, `Team ${i + 1} name`,
            h("input", { id: `name${i}`, maxlength: 20, value: name, class: `edge t${i}`, oninput: (e) => { setup.names[i] = e.target.value; } })))),
        h("button", { id: "create", class: "main" }, "Open the room")),
    ];
  }

  function qrPicture() {
    const grid = qr(joinUrl());
    if (!grid) return null;
    const NS = "http://www.w3.org/2000/svg", size = grid.length + 8;
    const svg = doc.createElementNS(NS, "svg"), path = doc.createElementNS(NS, "path");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "QR code to join the game");
    svg.setAttribute("class", "qr");
    path.setAttribute("d", grid.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ""))).join(""));
    svg.append(path);
    return svg;
  }

  function lobby() {
    const all = Object.entries(g.players);
    return [
      h("div", { class: "lobby" },
        h("section", { class: "join" }, qrPicture(),
          h("div", null, h("p", null, "Scan the code, or open"), h("p", { class: "url" }, joinUrl().split("?")[0].replace(/^https?:\/\//, "")),
            h("p", null, "and enter room"), h("p", { class: "code" }, code))),
        h("section", null, h("h1", null, all.length ? `${all.length} ${all.length === 1 ? "player" : "players"} in` : "Waiting for players"),
          h("div", { class: "rosters" }, g.teams.map((t, i) => h("div", { class: `roster edge t${i}` }, h("h2", null, `${t.name} (${all.filter(([, p]) => p.team === i).length})`),
            h("ul", null, all.filter(([, p]) => p.team === i).map(([pid, p]) => h("li", null, p.name,
              button(`x${pid}`, "Remove", () => { game.remove(g, pid); changed(); }, { class: "quiet", "aria-label": `Remove ${p.name}` })))))))),
      ),
      h("div", { class: "bar" },
        button("start", "Start the game", () => { game.start(g, questions, Date.now()); changed(); }, { class: "main", disabled: !all.length }),
        button("cancel", "Close this room", closeRoom, { class: "quiet" })),
    ];
  }

  function scores() {
    const top = Math.max(1, ...g.teams.map((t) => t.score));
    return h("ol", { class: "scores" }, game.standings(g.teams.map((t, i) => ({ ...t, i }))).map((t) =>
      h("li", null, h("span", { class: "who" }, `${ordinal(t.place)}  ${t.name}`),
        h("span", { class: "track" }, h("span", { class: `fill t${t.i}`, style: `width:${(100 * t.score) / top}%` })),
        h("span", { class: "num" }, points(t.score), g.phase === "reveal" && h("small", null, ` +${points(t.gained)}`)))));
  }

  function question() {
    const v = game.view(g, questions, Date.now()), q = v.q, reveal = g.phase === "reveal";
    const people = Object.values(g.players);
    return [
      h("div", { class: "top" }, h("p", null, `${q.round}, question ${g.at + 1} of ${g.order.length}`),
        !reveal && h("p", { id: "clock", class: "clock" }), !reveal && h("p", null, `${people.filter((p) => p.answer).length} of ${people.length} answered`)),
      q.picture && h("p", { class: "picture" }, q.picture),
      h("h1", { class: "ask" }, q.question),
      g.phase === "ready" && h("p", { class: "lead" }, "Get ready…"),
      q.options && h("ul", { class: "answers" }, q.options.map((text, i) => h("li", { class: `answer a${i}${reveal ? (i === q.right ? " right" : " wrong") : ""}` },
        h("span", { "aria-hidden": "true" }, SHAPES[i]), h("span", { class: "text" }, text),
        reveal && h("span", { class: "count" }, `${i === q.right ? "✓ " : ""}${people.filter((p) => p.answer?.choice === i).length}`)))),
      reveal && h("p", { class: "story" }, q.story),
      reveal && scores(),
      h("div", { class: "bar" },
        g.phase === "question" && button("close", "Stop the clock", () => { game.close(g, Date.now()); changed(); }, { class: "quiet" }),
        reveal && button("next", g.at + 1 < g.order.length ? "Next question" : "Show the winner", () => { game.next(g, questions, Date.now()); changed(); }, { class: "main", "data-focus": true })),
    ];
  }

  function final() {
    const first = game.standings(g.teams).filter((t) => t.place === 1);
    const people = game.standings(Object.values(g.players)).filter((p) => p.place <= 3 && p.score > 0).slice(0, 5);
    return [
      h("h1", { class: "winner" }, first.length > 1 ? `It's a tie: ${first.map((t) => t.name).join(" and ")}` : `${first[0].name} wins!`),
      scores(),
      people.length > 0 && h("section", null, h("h2", null, "Top players"),
        h("ol", { class: "people" }, people.map((p) => h("li", null, `${ordinal(p.place)}  ${p.name}, ${g.teams[p.team].name}: ${points(p.score)}`)))),
      h("div", { class: "bar" }, button("again", "Play again with the same people", () => { game.again(g); changed(); }, { class: "main", "data-focus": true }),
        button("new", "Close this room", closeRoom, { class: "quiet" })),
    ];
  }

  function clock() {
    const el = doc.getElementById("clock");
    if (el && g) el.textContent = Math.max(0, Math.ceil(((g.phase === "ready" ? g.startsAt : g.endsAt) - Date.now()) / 1000));
  }

  function render() {
    const screen = !g ? setupScreen() : g.phase === "lobby" ? lobby() : g.phase === "final" ? final() : question();
    show(doc, root, g && !online && h("p", { class: "problem", role: "alert" }, "Connection lost. Reconnecting…"),
      g && g.phase !== "lobby" && h("p", { class: "corner" }, `Room ${code}`), screen);
    clock();
  }

  render();
  return { stop: () => { clearTimeout(soon); clearInterval(timer); clearInterval(beat); link?.stop(); } };
}
