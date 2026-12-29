// A very small MQTT 3.1.1 client (QoS 0 over WebSocket) that reconnects by itself.
const enc = new TextEncoder();
const dec = new TextDecoder();

const str = (s) => {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};

function packet(type, body) {
  const head = [type];
  let n = body.length;
  do {
    const byte = n % 128;
    n = Math.floor(n / 128);
    head.push(n ? byte | 128 : byte);
  } while (n);
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}

export function connect({ url, subscribe, onMessage, onStatus = () => {} }) {
  let ws, buffer, ready = false, stopped = false, tries = 0, retry, opening, lastHeard = 0;

  const send = (bytes) => { if (ws && ws.readyState === 1) ws.send(bytes); };

  function drop() {
    clearTimeout(opening);
    const old = ws;
    ws = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch { /* already closed */ }
    }
    if (ready) { ready = false; onStatus(false); }
  }

  function again() {
    drop();
    clearTimeout(retry);
    if (!stopped) retry = setTimeout(open, Math.min(8000, 500 * 2 ** tries++));
  }

  function open() {
    clearTimeout(retry);
    drop();
    buffer = new Uint8Array(0);
    try { ws = new WebSocket(url, "mqtt"); } catch { return again(); }
    ws.binaryType = "arraybuffer";
    opening = setTimeout(again, 8000);
    ws.onerror = ws.onclose = again;
    ws.onopen = () => {
      const id = "dgn" + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
      send(packet(0x10, [...str("MQTT"), 4, 2, 0, 60, ...str(id)]));
    };
    ws.onmessage = (e) => {
      lastHeard = Date.now();
      const chunk = new Uint8Array(e.data);
      const joined = new Uint8Array(buffer.length + chunk.length);
      joined.set(buffer);
      joined.set(chunk, buffer.length);
      buffer = joined;
      read();
    };
  }

  function read() {
    for (;;) {
      let size = 0, shift = 0, at = 1, byte;
      do {
        if (at >= buffer.length) return;
        if (at > 4) return again();
        byte = buffer[at++];
        size += (byte & 127) * 2 ** shift;
        shift += 7;
      } while (byte & 128);
      if (size > 262144) return again();
      if (buffer.length < at + size) return;
      const type = buffer[0], body = buffer.slice(at, at + size);
      buffer = buffer.slice(at + size);
      handle(type, body);
      if (!ws) return;
    }
  }

  function handle(type, body) {
    if (type >> 4 === 2) {
      if (body[1] !== 0) return again();
      send(packet(0x82, [0, 1, ...str(subscribe), 0]));
    } else if (type >> 4 === 9) {
      if (body[2] === 0x80) return again();
      clearTimeout(opening);
      ready = true;
      tries = 0;
      onStatus(true);
    } else if (type >> 4 === 3) {
      const start = 2 + (body[0] << 8) + body[1] + ((type >> 1) & 3 ? 2 : 0);
      let message;
      try { message = JSON.parse(dec.decode(body.subarray(start))); } catch { return; }
      if (message && typeof message === "object") onMessage(message);
    }
  }

  const beat = setInterval(() => {
    if (!ready) return;
    if (Date.now() - lastHeard > 50000) return again();
    send(new Uint8Array([0xc0, 0]));
  }, 20000);

  open();
  return {
    publish(topic, message) {
      if (ready) send(packet(0x30, [...str(topic), ...enc.encode(JSON.stringify(message))]));
    },
    reconnect() { tries = 0; open(); },
    lastHeard: () => lastHeard,
    stop() { stopped = true; clearTimeout(retry); clearInterval(beat); drop(); },
  };
}
