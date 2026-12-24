// The survey results on their own subdomain (user, 2026-12-10: "host the survey results thing on an actual subdomain
// rather than just running it locally"; password-protected): the 150K + Christmas poll at / (user, 2026-12-24) and the
// 50K survey at /50k. tools/survey_site.py builds this file into a Cloudflare Pages deployment (branch "survey" of the
// ygo-rogue project) as _worker.js, with CONFIG filled in.
//
// It does what tools/survey_live.py does on the PC, in the cloud:
// - every request needs the page password (HTTP Basic, any user name): the page holds players' free-text wishes. The
//   password is the Pages secret SURVEY_PAGE_PASSWORD; without it set the page stays closed;
// - the answers come from the stats Worker's CSV export of each survey (/v1/survey-150k.csv, /v1/survey-50k.csv) with
//   the SURVEY_ADMIN_TOKEN secret, which never reaches the browser; a download is reused for 2 minutes;
// - the page is the same template and the same numbers as tools/survey_report.py build(), and reloads itself every 5
//   minutes keeping its scroll position. Pictures are small WebP thumbnails under /art/, behind the same password.
// Filled in by survey_site.py: stats (the stats Worker's address), pages (path -> { route: the CSV export path,
// questions: [column, title] pairs, template: the page HTML, art: name -> thumbnail path, poll: true for the 150K poll,
// cards: card passcode -> thumbnail path on the poll }), stop (words left out of the wish word cloud), themes (the wish
// themes), reload (the self-reload script and the closing </body>, put in place of the page's </body>).
const CONFIG = /*CONFIG*/ null;
const REUSE_MS = 120e3;
const STOP = new Set(CONFIG.stop);
// tools/survey_report.py WISH_THEMES: the patterns read the lower-cased wish; without the u flag \w and \b are ASCII, as
// re.ASCII makes them in Python, so both count the same wishes.
const THEMES = CONFIG.themes.map((theme) => ({
  label: theme.label,
  skip: theme.skip ? new RegExp(theme.skip, "g") : null,
  any: theme.any.map((pattern) => new RegExp(pattern)),
}));
const BASIC_PREFIX_LENGTH = 6; // 'Basic '.length, before the base64 user:password
const WORD_CLOUD_SIZE = 40; // words shown in the wish word cloud
const PICTURED_ANSWERS = 40; // answers per question that get a thumbnail on the page
// Per page path: the last download and the page built from it (rebuilt only when the CSV changed).
const caches = new Map();
// The page a request path shows ("/50k/" and "/index.html" too), or undefined.
const pageFor = (path) =>
  CONFIG.pages[path.replace(/\/index\.html$/, "/").replace(/(.)\/$/, "$1")];

export default {
  async fetch(request, env) {
    const headers = {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    };
    if (!env.SURVEY_PAGE_PASSWORD)
      return new Response("The survey page has no password yet.", {
        status: 503,
        headers,
      });
    if (!authorized(request, env.SURVEY_PAGE_PASSWORD))
      return new Response("Password needed.", {
        status: 401,
        headers: {
          ...headers,
          "WWW-Authenticate": 'Basic realm="YGO Rogue survey", charset="UTF-8"',
        },
      });
    const path = new URL(request.url).pathname;
    if (path === "/robots.txt")
      return new Response("User-agent: *\nDisallow: /\n", { headers });
    if (path.startsWith("/art/")) {
      const art = await env.ASSETS.fetch(request);
      const out = new Response(art.body, art);
      out.headers.set("Cache-Control", "private, max-age=86400");
      return out;
    }
    const survey = pageFor(path);
    if (!survey) return new Response("Not found.", { status: 404, headers });
    try {
      return new Response(await page(env, survey), {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    } catch (error) {
      return new Response(
        `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="300"><title>Survey</title><p>Could not load the survey: ${String(error.message || error).replace(/[<&]/g, "")}</p>`,
        {
          status: 502,
          headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
        },
      );
    }
  },
};

// Basic auth: the user name is ignored, the password must match (compared in constant time).
function authorized(request, password) {
  const header = request.headers.get("Authorization") || "";
  if (!header.startsWith("Basic ")) return false;
  let given = "";
  try {
    const bytes = Uint8Array.from(
      atob(header.slice(BASIC_PREFIX_LENGTH).trim()),
      (char) => char.charCodeAt(0),
    );
    const text = new TextDecoder().decode(bytes);
    given = text.slice(text.indexOf(":") + 1);
  } catch {
    return false;
  }
  const givenBytes = new TextEncoder().encode(given),
    passwordBytes = new TextEncoder().encode(password);
  let diff = givenBytes.length ^ passwordBytes.length;
  for (let i = 0; i < passwordBytes.length; i++)
    diff |= (givenBytes[i] ?? 0) ^ passwordBytes[i];
  return diff === 0;
}

// A survey's results page HTML, downloading its answers at most every 2 minutes.
async function page(env, survey) {
  let cache = caches.get(survey.route) || { at: 0, csv: null, page: null };
  if (Date.now() - cache.at < REUSE_MS && cache.page) return cache.page;
  if (!env.SURVEY_ADMIN_TOKEN) throw new Error("the survey token is not set");
  const response = await fetch(CONFIG.stats + survey.route, {
    headers: {
      Authorization: "Bearer " + env.SURVEY_ADMIN_TOKEN,
      "User-Agent": "survey-site",
    },
  });
  if (!response.ok)
    throw new Error(
      `the stats server refused the download (${response.status})`,
    );
  const csv = (await response.text()).replace(/^﻿/, "");
  cache.at = Date.now();
  if (csv !== cache.csv || !cache.page)
    cache = { at: cache.at, csv, page: render(csv, survey) };
  caches.set(survey.route, cache);
  return cache.page;
}

// A CSV parser for the stats Worker's export (quoted fields may hold commas, quotes and line breaks).
function parseCSV(text) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head = [], ...body] = rows;
  return body
    .filter((record) => record.length > 1 || record[0])
    .map((record) =>
      Object.fromEntries(head.map((column, i) => [column, record[i] ?? ""])),
    );
}

// Python's Counter(...).most_common(): highest count first, ties in first-seen order.
function mostCommon(values, limit = Infinity) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

// The 40 most used words across the wishes (each counted once per wish, stop words left out), only those used twice
// or more: [word, count] pairs.
function words(wishes) {
  const counts = new Map();
  for (const text of wishes) {
    const seen = new Set();
    for (let word of text
      .toLowerCase()
      .match(/[\p{L}\p{M}][\p{L}\p{M}\p{N}_'-]{2,}/gu) || []) {
      word = word.replace(/^['-]+|['-]+$/g, "");
      if (!STOP.has(word) && !seen.has(word) && word.length > 2) {
        seen.add(word);
        counts.set(word, (counts.get(word) || 0) + 1);
      }
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, WORD_CLOUD_SIZE)
    .filter(([, count]) => count > 1);
}

// The indices of the THEMES one wish asks for (survey_report.py wish_themes()).
function themesOf(text) {
  const lower = text.toLowerCase(),
    found = [];
  THEMES.forEach((theme, i) => {
    const seen = theme.skip ? lower.replace(theme.skip, " ") : lower;
    if (theme.any.some((pattern) => pattern.test(seen))) found.push(i);
  });
  return found;
}

// The 150K poll's Christmas wish shadow relics, newest first (survey_report.py wish_relics()).
const RELIC_COLUMNS = [
  "relic_name",
  "relic_positive",
  "relic_negative",
  "relic_card",
  "relic_card_name",
];
const unquote = (text) => String(text || "").replace(/^'+/, "");
function wishRelics(rows) {
  return rows
    .filter((answer) =>
      RELIC_COLUMNS.some((column) => (answer[column] || "").trim()),
    )
    .map((answer) => ({
      at: answer.received_utc || "",
      from: answer.country || "",
      name: unquote(answer.relic_name),
      positive: unquote(answer.relic_positive),
      negative: unquote(answer.relic_negative),
      card: answer.relic_card || "",
      cardName: unquote(answer.relic_card_name),
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

// Builds a survey's page: the template with its data placeholder replaced by the tallies (the same fields as
// survey_report.py build()).
function render(csv, survey) {
  const rows = parseCSV(csv);
  const tally = Object.fromEntries(
    survey.questions.map(([key]) => [
      key,
      mostCommon(rows.map((answer) => answer[key]).filter(Boolean)),
    ]),
  );
  const used = new Set(
    Object.values(tally).flatMap((counts) =>
      counts.slice(0, PICTURED_ANSWERS).map(([name]) => name),
    ),
  );
  const images = Object.fromEntries(
    [...used]
      .filter((name) => survey.art[name])
      .map((name) => [name, "/" + survey.art[name]]),
  );
  const wishes = rows
    .filter((answer) => (answer.wish || "").trim())
    .map((answer) => ({
      at: answer.received_utc || "",
      from: answer.country || "",
      text: answer.wish.replace(/^'+/, ""),
    }));
  wishes.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  for (const wish of wishes) wish.t = themesOf(wish.text);
  const now = new Date().toISOString();
  const data = {
    generated: `${now.slice(0, 10)} ${now.slice(11, 16)} UTC`,
    total: rows.length,
    answered: Object.fromEntries(
      survey.questions.map(([key]) => [
        key,
        tally[key].reduce((sum, [, count]) => sum + count, 0),
      ]),
    ),
    questions: Object.fromEntries(
      survey.questions.map(([key, title]) => [
        key,
        { title, counts: tally[key] },
      ]),
    ),
    countries: mostCommon(rows.map((answer) => answer.country).filter(Boolean)),
    // The map colours countries by ISO code; the name is for its tooltip (survey_report.py build() does the same).
    countryCodes: mostCommon(
      rows.map((answer) => answer.country_code).filter(Boolean),
    ).map(([code, count]) => [
      code,
      (rows.find((answer) => answer.country_code === code) || {}).country ||
        code,
      count,
    ]),
    skippedCountry: rows.filter((answer) => !answer.country).length,
    days: mostCommon(
      rows
        .map((answer) => (answer.received_utc || "").slice(0, 10))
        .filter(Boolean),
    ).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    wishes,
    words: words(wishes.map((wish) => wish.text)),
    images,
    themes: THEMES.map((theme, i) => [
      theme.label,
      wishes.filter((w) => w.t.includes(i)).length,
    ]),
    last: rows.reduce(
      (max, answer) =>
        (answer.received_utc || "") > max ? answer.received_utc : max,
      "",
    ),
  };
  if (survey.poll) {
    data.relics = wishRelics(rows);
    data.cards = Object.fromEntries(
      data.relics
        .filter((relic) => survey.cards[relic.card])
        .map((relic) => [relic.card, "/" + survey.cards[relic.card]]),
    );
  }
  return survey.template
    .replace(/\/\*DATA\*\/\s*null/, () =>
      JSON.stringify(data).replace(/<\//g, "<\\/"),
    )
    .replace("</body>", () => CONFIG.reload);
}
