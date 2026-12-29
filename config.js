// Message services that pass game messages between the host screen and the phones.
// The host tries them in order. The first letter of the room code tells each phone
// which one the host is using, so every "letter" must be different.
// These are free public test services. To use your own MQTT broker, put its
// secure WebSocket address (wss://...) first in the list.
export const servers = [
  { letter: "A", url: "wss://broker.emqx.io:8084/mqtt" },
  { letter: "B", url: "wss://broker.hivemq.com:8884/mqtt" },
  { letter: "C", url: "wss://test.mosquitto.org:8081/" },
];

export const defaultTeams = ["Team Mango", "Team Masala", "Team Chai", "Team Samosa", "Team Ladoo", "Team Tandoor"];

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O or 1/I/L
export const topicFor = (code, side) => `desi-game-night/v1/${code}/${side}`;
export const makeCode = (letter) =>
  letter + [...crypto.getRandomValues(new Uint32Array(5))].map((n) => ALPHABET[n % ALPHABET.length]).join("");
export const cleanCode = (text) => String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const serverFor = (code) => servers.find((s) => s.letter === code[0]);
