// Keeps the duel board's DOM between snapshots (a small virtual-DOM style patcher). Used by mobile.js for the duel
// screen. `state` per container holds the previous template tree and the live nodes made from it.
// Retain the board DOM between snapshots. The previous template describes only
// renderer-owned nodes; animation overlays and LP meters are owned by their effects.
const states = new WeakMap();
const ELEMENT_NODE = 1; // Node.ELEMENT_NODE
const TEXT_NODE = 3; // Node.TEXT_NODE
// Forget the kept tree (call when the duel screen is torn down), so the next render builds from scratch.
export function clearDuelDOM(container) {
  states.delete(container);
}
// Key that decides which old node a new template node reuses: attribute-identified nodes match by that attribute,
// others by tag and first class. Same-key siblings are matched in order.
const key = (node) => {
  if (node.nodeType !== ELEMENT_NODE) return "#" + node.nodeType;
  // data-response: a prompt choice keeps its node when another choice is staged (class "selected" moves), so the
  // controller's selection stays on the call it pressed (Heads/Tails swapped nodes, 2026-12-07).
  for (const attr of [
    "id",
    "data-zone",
    "data-pile",
    "data-hand",
    "data-phase",
    "data-stat",
    "data-response",
  ])
    if (node.hasAttribute(attr))
      return node.tagName + ":" + attr + ":" + node.getAttribute(attr);
  return node.tagName + ":" + (node.getAttribute("class") || "").split(" ")[0];
};
// Renders `html` into `container` by patching the live nodes instead of replacing them, so running animations and
// effect overlays survive each snapshot. Returns counts {created, removed, attributes, text} for tests and profiling.
// Hot path: runs on every duel update; keep it allocation-light.
export function renderDuelDOM(container, html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const next = template.content.firstElementChild;
  let state = states.get(container);
  const stats = { created: 0, removed: 0, attributes: 0, text: 0 };
  // template node -> live node, for this render (kept in state.refs for the next one).
  const refs = new WeakMap();
  function create(node) {
    const live = node.cloneNode(false);
    refs.set(node, live);
    stats.created++;
    for (const child of node.childNodes) live.append(create(child));
    return live;
  }
  function update(old, node, live) {
    refs.set(node, live);
    if (node.nodeType !== ELEMENT_NODE) {
      if (old.nodeValue !== node.nodeValue) {
        live.nodeValue = node.nodeValue;
        stats.text++;
      }
      return;
    }
    // Move cues insert their own card image. It is temporary presentation, not a
    // template node: remove it before reconciling, even when the zone is now empty.
    // Otherwise the extra image covers stat labels and survives card removal.
    if (node.hasAttribute("data-zone")) {
      const owned = new Set(
        [...old.childNodes].map((child) => state.refs.get(child)),
      );
      for (const image of [...live.children].filter(
        (child) => child.tagName === "IMG",
      )) {
        if (!owned.has(image)) {
          image.remove();
          stats.removed++;
        }
      }
      for (const name of ["empty", "defense"])
        live.classList.toggle(name, node.classList.contains(name));
      // Flip cues write these on the live zone. A face-down card landing there must not inherit them.
      for (const name of ["data-code", "data-preview"]) {
        const after = node.getAttribute(name);
        if (after === null) live.removeAttribute(name);
        else if (live.getAttribute(name) !== after)
          live.setAttribute(name, after);
      }
    }
    // patchHand updates the opponent's hand count attributes between snapshots; restore them from the settled template.
    if (node.classList.contains("enemy-hand")) {
      for (const name of ["data-count", "data-crowded"]) {
        const after = node.getAttribute(name);
        if (after === null) live.removeAttribute(name);
        else if (live.getAttribute(name) !== after)
          live.setAttribute(name, after);
      }
    }
    const attrs = new Set(
      [...old.attributes, ...node.attributes].map(
        (attribute) => attribute.name,
      ),
    );
    for (const name of attrs) {
      const before = old.getAttribute(name),
        after = node.getAttribute(name);
      // Flip cues swap a card image in place; an unchanged template must still restore it.
      if (
        before === after &&
        (name !== "src" || live.getAttribute(name) === after)
      )
        continue;
      if (name === "class") {
        const oldClasses = new Set((before || "").split(/\s+/).filter(Boolean)),
          newClasses = new Set((after || "").split(/\s+/).filter(Boolean));
        for (const className of oldClasses)
          if (!newClasses.has(className)) live.classList.remove(className);
        for (const className of newClasses)
          if (!oldClasses.has(className)) live.classList.add(className);
      } else if (name === "style") {
        for (const property of old.style)
          if (!node.style.getPropertyValue(property))
            live.style.removeProperty(property);
        for (const property of node.style)
          if (
            old.style.getPropertyValue(property) !==
            node.style.getPropertyValue(property)
          )
            live.style.setProperty(
              property,
              node.style.getPropertyValue(property),
              node.style.getPropertyPriority(property),
            );
      } else if (after === null) live.removeAttribute(name);
      else live.setAttribute(name, after);
      stats.attributes++;
    }
    // Card taps replace this preview outside the board reconciler. Never merge
    // its old detached children with the freshly rendered card details.
    if (node.classList.contains("inspection")) {
      if (live.innerHTML !== node.innerHTML) live.innerHTML = node.innerHTML;
      return;
    }
    const buckets = new Map();
    for (const child of old.childNodes) {
      const childKey = key(child);
      if (!buckets.has(childKey)) buckets.set(childKey, []);
      buckets.get(childKey).push(child);
    }
    let previous = null,
      owned = null;
    const placed = new Set();
    for (const child of node.childNodes) {
      const prior = buckets.get(key(child))?.shift();
      let element = prior && state.refs.get(prior);
      // Counter painters set textContent, replacing the text node but not its label.
      if (prior && child.nodeType === TEXT_NODE && element?.parentNode !== live)
        element = [...live.childNodes].find(
          (liveChild) => liveChild.nodeType === TEXT_NODE,
        );
      if (!element || element.parentNode !== live) {
        // Move cues can replace zone art themselves before the settled snapshot: drop that cue picture, never a
        // template picture beside it. flag Dec 11 (91107651, dd9678d4): in the opponent's hand row (card backs side by
        // side) a card the CPU played from the middle of its hand wiped all the others, so the row showed 1 card.
        if (prior && child.nodeName === "IMG") {
          owned ??= new Set(
            [...old.childNodes].map((oldChild) => state.refs.get(oldChild)),
          );
          for (const image of [...live.children].filter(
            (liveChild) =>
              liveChild.tagName === "IMG" &&
              !owned.has(liveChild) &&
              !placed.has(liveChild),
          ))
            image.remove();
        }
        element = create(child);
      } else update(prior, child, element);
      // Ignore effect-owned siblings while preserving the template's ordering.
      if (!element.parentNode)
        live.insertBefore(
          element,
          previous ? previous.nextSibling : live.firstChild,
        );
      else if (
        previous &&
        previous.compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_PRECEDING
      )
        live.insertBefore(element, previous.nextSibling);
      previous = element;
      placed.add(element);
    }
    for (const bucket of buckets.values())
      for (const prior of bucket) {
        const element = state.refs.get(prior);
        if (element?.parentNode === live) {
          element.remove();
          stats.removed++;
        }
      }
  }
  if (!state || state.root.parentNode !== container) {
    const root = create(next);
    container.replaceChildren(root);
    state = { root };
  } else update(state.tree, next, state.root);
  state.tree = next;
  state.refs = refs;
  states.set(container, state);
  return stats;
}
