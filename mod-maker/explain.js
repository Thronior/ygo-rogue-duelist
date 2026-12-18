// Explaining the Maker's features in place (help.js has the words). Added to whatever the pages draw, so no editor has
// to know about it:
// - a small "?" after a label that has help: a tap shows one muted line under the field, a second tap hides it;
// - under a "When" dropdown, one muted line saying when that trigger fires;
// - "Preview" next to "Banner text": the three kinds of on-screen text side by side, with the action's own words;
// - glossary words in page intros: dotted, a tap opens their meaning;
// - the guide (docs/modding/MODDING.md, copied to data/guide.md) in a side panel, at the page's section.
import { helpFor, WHEN_HELP, GLOSSARY, GUIDE } from "./help.js";
import { icon } from "./icons.js";
import { el, esc } from "./form.js";

const own = (label) => label.dataset.text ?? label.textContent.trim();
// Every label in `root` that has help gets its "?" once.
const pageNow = () => decodeURIComponent(location.hash.slice(1)) || "home";
export function decorate(root) {
  const page = pageNow();
  // Labels, and the titles of lists ("Slots (instead: ...)"), which are a strong in the list's head.
  for (const label of root.querySelectorAll(
    "label:not([data-text]),.list-head > strong:not([data-text])",
  )) {
    const text = label.textContent.trim();
    label.dataset.text = text;
    const help = helpFor(text, page);
    if (text === "When") whenNote(label);
    if (text === "Banner text") label.append(previewButton(label));
    if (!help) continue;
    const button = el("button", {
      type: "button",
      class: "help-q",
      title: help,
      "aria-label": `What is "${text}"?`,
      "aria-expanded": "false",
      text: "?",
    });
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      // A list's help goes under its head; a field's at the end of the field.
      const head = label.closest(".list-head"),
        field = head
          ? head.parentElement
          : label.closest(".field") || label.parentElement;
      const open = field.querySelector(":scope > .help-text");
      if (open) {
        open.remove();
        button.setAttribute("aria-expanded", "false");
        return;
      }
      const line = el("small", { class: "hint help-text", text: help });
      if (head) head.after(line);
      else field.append(line);
      button.setAttribute("aria-expanded", "true");
    });
    label.append(button);
  }
}
// Runs decorate on what a page draws, now and after every change (re-renders, opened items, added rows).
export function watch(root) {
  // The observer's callback already runs once per batch of changes; what decorate adds is marked, so it ends there.
  decorate(root);
  new MutationObserver(() => decorate(root)).observe(root, {
    childList: true,
    subtree: true,
  });
}

function whenNote(label) {
  const field = label.closest(".field"),
    select = field?.querySelector("select");
  if (!select || field.querySelector(".when-note")) return;
  const note = el("small", { class: "hint when-note" });
  const show = () => {
    note.textContent = WHEN_HELP[select.value] || "";
    note.hidden = !note.textContent;
  };
  select.addEventListener("change", show);
  show();
  select.after(note);
}

// ---- The three on-screen texts, compared ---------------------------------------------------------------------------
function previewButton(label) {
  const b = el("button", {
    type: "button",
    class: "help-q help-wide",
    title: "See how a banner, a small message and a speech bubble look",
    text: "Preview",
  });
  b.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const form = label.closest(".form"),
      value = (name) => {
        const l = [...(form?.querySelectorAll("label") || [])].find(
          (x) => own(x) === name,
        );
        return l?.closest(".field")?.querySelector("input")?.value || "";
      };
    showTexts({
      banner: value("Banner text"),
      toast: value("Small message"),
      bubble: value("Speech bubble"),
    });
  });
  return b;
}
function showTexts({ banner, toast, bubble }) {
  const d = el("dialog", { class: "texts-preview" });
  d.innerHTML = `<h3>How each text shows in the game</h3>
  <div class="tp-screen"><div class="tp-banner">${esc(banner || "Banner text")}</div></div>
  <p class="hint"><b>Banner</b>: across the middle of the screen for a few seconds ("Seconds"). For news everyone should see.</p>
  <div class="tp-screen"><div class="tp-toast">${esc(toast || "Small message")}</div></div>
  <p class="hint"><b>Small message</b>: a small note in the corner that fades out. For quiet notes.</p>
  <div class="tp-screen tp-duel"><span class="tp-face"></span><div class="tp-bubble">${esc(bubble || "Speech bubble")}</div></div>
  <p class="hint"><b>Speech bubble</b>: words from a portrait in a duel ("Bubble side" picks yours or the opponent's).</p>
  <div class="row-end"><button type="button" class="primary">Close</button></div>`;
  d.querySelector("button").onclick = () => d.close();
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}

// ---- Glossary words in a text: the first two found are dotted buttons -----------------------------------------------
const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
// Each word once, and not the page's own subject (no "relic" button on the Relics page).
export function withTerms(text, pageTitle = "") {
  const out = [],
    done = new Set(),
    title = pageTitle.toLowerCase();
  let rest = String(text || ""),
    used = 0;
  while (rest && used < 2) {
    let best = null;
    for (const t of TERMS) {
      if (done.has(t) || title.includes(t.toLowerCase())) continue;
      const m = new RegExp(
        `\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`,
        t === "Deck" ? "" : "i",
      ).exec(rest);
      if (m && (!best || m.index < best.m.index)) best = { t, m };
    }
    if (!best) break;
    done.add(best.t);
    out.push(rest.slice(0, best.m.index));
    out.push(
      el("button", {
        type: "button",
        class: "term",
        title: GLOSSARY[best.t],
        text: best.m[0],
        onclick: () => openGuide(null, best.t),
      }),
    );
    rest = rest.slice(best.m.index + best.m[0].length);
    used++;
  }
  out.push(rest);
  return out;
}

// ---- The guide panel --------------------------------------------------------------------------------------------------
let guide = null;
async function loadGuide() {
  if (guide) return guide;
  const md = await fetch("data/guide.md")
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  const sections = [];
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    const h = /^(#{1,2}) (.+)$/.exec(line);
    if (h) {
      cur = { title: h[2].trim(), lines: [] };
      sections.push(cur);
      continue;
    }
    cur?.lines.push(line);
  }
  return (guide = sections);
}
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(
      /\[([^\]]+)\]\((https?:[^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>',
    )
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
// The small part of Markdown the guide uses: ### headings, paragraphs, - lists (nested by indent), ``` code.
function markdown(lines) {
  const out = [];
  let para = [],
    code = null,
    depth = 0;
  const flush = () => {
    if (para.length) {
      out.push(`<p>${inline(para.join(" "))}</p>`);
      para = [];
    }
  };
  const closeLists = (to) => {
    while (depth > to) {
      out.push("</li></ul>");
      depth--;
    }
  };
  for (const line of lines) {
    if (code !== null) {
      if (/^\s*```/.test(line)) {
        out.push(`<pre>${esc(code.join("\n"))}</pre>`);
        code = null;
      } else code.push(line);
      continue;
    }
    if (/^\s*```/.test(line)) {
      flush();
      closeLists(0);
      code = [];
      continue;
    }
    const h = /^###+ (.+)$/.exec(line);
    if (h) {
      flush();
      closeLists(0);
      out.push(`<h4>${inline(h[1])}</h4>`);
      continue;
    }
    const li = /^(\s*)- (.*)$/.exec(line);
    if (li) {
      flush();
      const level = Math.floor(li[1].length / 2) + 1;
      if (level > depth) {
        while (depth < level) {
          out.push("<ul><li>");
          depth++;
        }
      } else {
        closeLists(level);
        out.push("</li><li>");
      }
      out.push(inline(li[2]));
      continue;
    }
    if (!line.trim()) {
      flush();
      closeLists(0);
      continue;
    }
    if (depth && /^\s+\S/.test(line)) {
      out.push(" " + inline(line.trim()));
      continue;
    }
    closeLists(0);
    para.push(line.trim());
  }
  flush();
  closeLists(0);
  if (code) out.push(`<pre>${esc(code.join("\n"))}</pre>`);
  return out.join("");
}
const WORDS = "Words used here";
export async function openGuide(pageId, term = null) {
  const sections = await loadGuide();
  let panel = document.querySelector("dialog.guide");
  if (!panel) {
    panel = el("dialog", { class: "guide", "aria-label": "Modding guide" });
    panel.addEventListener("click", (e) => {
      if (e.target === panel) panel.close();
    });
    document.body.append(panel);
  }
  const pick = el(
    "select",
    { "aria-label": "Guide section" },
    el("option", { value: WORDS, text: WORDS }),
    ...sections.map((s) => el("option", { value: s.title, text: s.title })),
  );
  const body = el("div", { class: "guide-body" });
  const show = (title) => {
    pick.value = title;
    body.scrollTop = 0;
    if (title === WORDS) {
      body.innerHTML = `<dl>${Object.entries(GLOSSARY)
        .map(
          ([t, d]) =>
            `<dt id="term-${esc(t.replace(/\W+/g, "-"))}">${esc(t)}</dt><dd>${esc(d)}</dd>`,
        )
        .join("")}</dl>`;
      return;
    }
    const s = sections.find((x) => x.title === title);
    body.innerHTML = s
      ? markdown(s.lines)
      : `<p class="muted">The guide could not be loaded. It is docs/modding/MODDING.md in the game's files.</p>`;
  };
  pick.onchange = () => show(pick.value);
  panel.replaceChildren(
    el(
      "div",
      { class: "guide-head" },
      icon("file"),
      el("strong", { text: "Guide" }),
      pick,
      el(
        "button",
        {
          type: "button",
          class: "icon-button",
          title: "Close",
          "aria-label": "Close",
          onclick: () => panel.close(),
        },
        icon("close"),
      ),
    ),
    body,
  );
  const want = term ? WORDS : GUIDE[pageId] || GUIDE.home;
  show(sections.some((s) => s.title === want) || want === WORDS ? want : WORDS);
  if (!panel.open) panel.showModal();
  if (term) {
    const dt = body.querySelector(
      `#term-${CSS.escape(term.replace(/\W+/g, "-"))}`,
    );
    dt?.classList.add("flash-term");
    dt?.scrollIntoView({ block: "center" });
  }
}
