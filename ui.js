// Small helpers shared by both screens. Text is always added as plain text, never as HTML.
export const SHAPES = ["▲", "◆", "●", "■"];

export const maker = (doc) => function h(tag, props, ...kids) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
  return el;
};

// Swaps the screen while keeping keyboard focus on the same control.
export function show(doc, root, ...nodes) {
  const id = doc.activeElement?.id;
  root.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  const target = (id && doc.getElementById(id)) || root.querySelector("[data-focus]");
  target?.focus({ preventScroll: true });
}

export const points = (n) => Number(n).toLocaleString("en-US");
export const ordinal = (n) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || "th");
