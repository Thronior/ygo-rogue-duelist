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

// A label's own text, without the "?" or "Preview" button decorate added to it.
const own = (label) => label.dataset.text ?? label.textContent.trim();
// The page shown now (the address after "#").
const pageNow = () => decodeURIComponent(location.hash.slice(1)) || "home";
// Every label in `root` that has help gets its "?" once.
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
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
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

// The muted line under a "When" dropdown saying when the picked trigger fires.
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
// The "Preview" button after "Banner text": shows the action's three texts as the game shows them.
function previewButton(label) {
  const button = el("button", {
    type: "button",
    class: "help-q help-wide",
    title: "See how a banner, a small message and a speech bubble look",
    text: "Preview",
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const form = label.closest(".form"),
      value = (name) => {
        const field = [...(form?.querySelectorAll("label") || [])].find(
          (other) => own(other) === name,
        );
        return field?.closest(".field")?.querySelector("input")?.value || "";
      };
    showTexts({
      banner: value("Banner text"),
      toast: value("Small message"),
      bubble: value("Speech bubble"),
    });
  });
  return button;
}
// A window with a banner, a small message and a speech bubble side by side.
function showTexts({ banner, toast, bubble }) {
  const dialog = el("dialog", { class: "texts-preview" });
  dialog.innerHTML = `<h3>How each text shows in the game</h3>
  <div class="tp-screen"><div class="tp-banner">${esc(banner || "Banner text")}</div></div>
  <p class="hint"><b>Banner</b>: across the middle of the screen for a few seconds ("Seconds"). For news everyone should see.</p>
  <div class="tp-screen"><div class="tp-toast">${esc(toast || "Small message")}</div></div>
  <p class="hint"><b>Small message</b>: a small note in the corner that fades out. For quiet notes.</p>
  <div class="tp-screen tp-duel"><span class="tp-face"></span><div class="tp-bubble">${esc(bubble || "Speech bubble")}</div></div>
  <p class="hint"><b>Speech bubble</b>: words from a portrait in a duel ("Bubble side" picks yours or the opponent's).</p>
  <div class="row-end"><button type="button" class="primary">Close</button></div>`;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

// ---- Glossary words in a text: the first two found are dotted buttons -----------------------------------------------
// Glossary words, longest first (so "Challenge Level" wins over "level").
const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
// At most this many words of a text become buttons.
const MAX_TERM_BUTTONS = 2;
// The text as [text, button, text, ...]: each word once, and not the page's own subject (no "relic" button on the
// Relics page).
export function withTerms(text, pageTitle = "") {
  const out = [],
    done = new Set(),
    title = pageTitle.toLowerCase();
  let rest = String(text || ""),
    used = 0;
  while (rest && used < MAX_TERM_BUTTONS) {
    // The term found earliest in the rest of the text: {t: term, m: its match}. "Deck" matches only with a capital D.
    let best = null;
    for (const term of TERMS) {
      if (done.has(term) || title.includes(term.toLowerCase())) continue;
      const match = new RegExp(
        `\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`,
        term === "Deck" ? "" : "i",
      ).exec(rest);
      if (match && (!best || match.index < best.m.index))
        best = { t: term, m: match };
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
// The guide's sections, [{title, lines}], loaded once.
let guide = null;
// Loads data/guide.md and splits it at its # and ## headings.
async function loadGuide() {
  if (guide) return guide;
  const markdownText = await fetch("data/guide.md")
    .then((response) => (response.ok ? response.text() : ""))
    .catch(() => "");
  const sections = [];
  let current = null;
  for (const line of markdownText.split(/\r?\n/)) {
    const heading = /^(#{1,2}) (.+)$/.exec(line);
    if (heading) {
      current = { title: heading[2].trim(), lines: [] };
      sections.push(current);
      continue;
    }
    current?.lines.push(line);
  }
  return (guide = sections);
}
// One line of Markdown as HTML: `code`, **bold** and links (only http(s) links stay links).
const inline = (text) =>
  esc(text)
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
  let paragraph = [],
    code = null,
    depth = 0;
  const flush = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(" "))}</p>`);
      paragraph = [];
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
    const heading = /^###+ (.+)$/.exec(line);
    if (heading) {
      flush();
      closeLists(0);
      out.push(`<h4>${inline(heading[1])}</h4>`);
      continue;
    }
    const listItem = /^(\s*)- (.*)$/.exec(line);
    if (listItem) {
      flush();
      // Two spaces of indent per list level.
      const level = Math.floor(listItem[1].length / 2) + 1;
      if (level > depth) {
        while (depth < level) {
          out.push("<ul><li>");
          depth++;
        }
      } else {
        closeLists(level);
        out.push("</li><li>");
      }
      out.push(inline(listItem[2]));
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
    paragraph.push(line.trim());
  }
  flush();
  closeLists(0);
  if (code) out.push(`<pre>${esc(code.join("\n"))}</pre>`);
  return out.join("");
}
// The glossary's entry in the guide's section menu.
const WORDS = "Words used here";
// Opens the guide panel at the page's section, or at a glossary word when `term` is given.
export async function openGuide(pageId, term = null) {
  const sections = await loadGuide();
  let panel = document.querySelector("dialog.guide");
  if (!panel) {
    panel = el("dialog", { class: "guide", "aria-label": "Modding guide" });
    panel.addEventListener("click", (event) => {
      if (event.target === panel) panel.close();
    });
    document.body.append(panel);
  }
  const pick = el(
    "select",
    { "aria-label": "Guide section" },
    el("option", { value: WORDS, text: WORDS }),
    ...sections.map((section) =>
      el("option", { value: section.title, text: section.title }),
    ),
  );
  const body = el("div", { class: "guide-body" });
  const show = (title) => {
    pick.value = title;
    body.scrollTop = 0;
    if (title === WORDS) {
      body.innerHTML = `<dl>${Object.entries(GLOSSARY)
        .map(
          ([word, meaning]) =>
            `<dt id="term-${esc(word.replace(/\W+/g, "-"))}">${esc(word)}</dt><dd>${esc(meaning)}</dd>`,
        )
        .join("")}</dl>`;
      return;
    }
    const section = sections.find((other) => other.title === title);
    body.innerHTML = section
      ? markdown(section.lines)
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
  show(
    sections.some((section) => section.title === want) || want === WORDS
      ? want
      : WORDS,
  );
  if (!panel.open) panel.showModal();
  if (term) {
    const entry = body.querySelector(
      `#term-${CSS.escape(term.replace(/\W+/g, "-"))}`,
    );
    entry?.classList.add("flash-term");
    entry?.scrollIntoView({ block: "center" });
  }
}
