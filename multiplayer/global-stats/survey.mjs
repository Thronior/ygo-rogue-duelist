// Survey answer storage for the stats Worker (global-stats/worker.mjs routes /v1/survey* here; client: android/web/survey.js, tools/export_survey.mjs).
// 10K player survey answers (android/web/survey.js, user 2026-11-24). Its own Durable Object (SURVEY, one object
// "survey-v1"), so the STATS namespace, class and global-v1 object stay exactly as AGENTS.md requires.
//   POST /v1/survey       one player's answers; the same response ID again is accepted and not stored twice
//   GET  /v1/survey.csv   every answer as CSV; needs "Authorization: Bearer <SURVEY_ADMIN_TOKEN>" (tools/export_survey.mjs)
// A row holds only what the player chose to send, plus when it arrived. No address, device or build is stored.
// The columns match tools/survey_csv.py, which records the local QA demo.
// SURVEY_ID is the id every answer of the 10K survey must carry in its `survey` field (client: android/web/survey.js).
export const SURVEY_ID = '10k-2026';
// The 50K player survey (user, 2026-12-09): same questions and row format, kept apart from the 10K answers ("collect
// the replies separately"): its own route, its own object "survey-50k" in the same SURVEY namespace (no new class or
// migration) and its own CSV. SURVEY_50K_CLOSED=true ends it, like SURVEY_CLOSED for the 10K survey.
//   POST /v1/survey-50k       GET /v1/survey-50k.csv (same token)
// Route table: answer route -> survey id, Durable Object name inside the SURVEY namespace, the Worker variable that closes it ("true" = answers get 410),
// and the CSV file name. Object names are live data and must stay.
export const SURVEYS = {
  '/v1/survey': { id: SURVEY_ID, object: 'survey-v1', closed: 'SURVEY_CLOSED', file: 'survey-answers.csv' },
  '/v1/survey-50k': {
    id: '50k-2026',
    object: 'survey-50k',
    closed: 'SURVEY_50K_CLOSED',
    file: 'survey-50k-answers.csv'
  }
};
// The survey a path belongs to (its answer route or its .csv export), or null.
export const surveyFor = path => SURVEYS[String(path).replace(/\.csv$/, '')] || null;
// The question keys a survey answer may contain (all string values); anything else makes the answer invalid.
export const ANSWERS = [
  'fav_character',
  'least_character',
  'fav_relic',
  'fav_shadow_relic',
  'fav_fused_relic',
  'fav_opponent',
  'least_opponent',
  'fav_online_mode'
];
// CSV column order (matches tools/survey_csv.py).
export const COLUMNS = ['received_utc', 'response_id', 'country_code', 'country', ...ANSWERS, 'wish'];
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
// MAX_BODY bytes per answer; ID = response id (UUID-like); COUNTRY = two-letter country code.
const MAX_BODY = 8192,
  ID = /^[0-9a-fA-F-]{8,64}$/,
  COUNTRY = /^[A-Z]{2}$/;
// Answers per address per day, counted in memory only: enough for a family or a school sharing one connection.
const PER_ADDRESS = 10;
// Addresses counted at most per day (more answer 429).
const MAX_TRACKED_ADDRESSES = 50000;
// Longest kept answer text and wish text (characters).
const ANSWER_MAX = 80;
const WISH_MAX = 1000;
// Shortest SURVEY_ADMIN_TOKEN accepted.
const MIN_TOKEN_LENGTH = 16;
// Rows per storage page of the CSV export.
const EXPORT_PAGE = 1000;
// Removes control characters, trims and cuts to `limit` characters.
const clean = (value, limit) =>
  String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, limit);

// The answer as a stored row, or null when it isn't a valid answer to this survey.
export function surveyRow(data, now = Date.now(), surveyId = SURVEY_ID) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.survey !== surveyId) return null;
  if (Object.keys(data).some(key => !['survey', 'id', 'country', 'countryName', 'answers', 'wish'].includes(key)))
    return null;
  const id = String(data.id || ''),
    country = String(data.country || ''),
    answers = data.answers ?? {};
  if (!ID.test(id) || (country && !COUNTRY.test(country))) return null;
  if (
    typeof answers !== 'object' ||
    Array.isArray(answers) ||
    Object.keys(answers).some(key => !ANSWERS.includes(key)) ||
    Object.values(answers).some(answer => typeof answer !== 'string')
  )
    return null;
  if (typeof (data.wish ?? '') !== 'string' || typeof (data.countryName ?? '') !== 'string') return null;
  const row = {
    received_utc: new Date(now).toISOString().slice(0, 16).replace('T', ' '),
    response_id: id.toLowerCase(),
    country_code: country,
    country: country ? clean(data.countryName, ANSWER_MAX) : ''
  };
  for (const key of ANSWERS) row[key] = clean(answers[key], ANSWER_MAX);
  row.wish = clean(data.wish, WISH_MAX);
  return row;
}

// RFC 4180 with a byte-order mark for Excel. A cell starting with = + - @ gets a ' so a spreadsheet never runs it.
export function surveyCsv(rows) {
  // One CSV cell: formula-like starts get a ', and cells with quotes, commas or line breaks are quoted.
  const cell = value => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return (
    '﻿' +
    [COLUMNS.join(','), ...rows.map(row => COLUMNS.map(column => cell(row[column])).join(','))].join('\r\n') +
    '\r\n'
  );
}

// Constant-time token check.
export function adminAllowed(request, env) {
  const token = String(env?.SURVEY_ADMIN_TOKEN || ''),
    given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (token.length < MIN_TOKEN_LENGTH || given.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// Durable Object, one per survey. Storage key 'a:<response id lowercase>' = one row (see surveyRow); the same id twice is accepted and stored once.
// Answers: 200 {accepted:true}, 400 invalid, 413 too large, 429 over PER_ADDRESS, 410 survey closed; GET .csv -> the CSV (token checked by the Worker).
export class SurveyAnswers {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    // In memory only: answers per address on the UTC day in `day` (PER_ADDRESS); cleared when the day changes.
    this.addresses = new Map();
    this.day = '';
  }
  async fetch(request) {
    const path = new URL(request.url).pathname,
      survey = surveyFor(path);
    if (!survey) return reply({ error: 'Not found' }, 404);
    if (request.method === 'GET' && path.endsWith('.csv')) return this.export(survey);
    if (request.method !== 'POST' || path.endsWith('.csv')) return reply({ error: 'Not found' }, 404);
    // SURVEY_CLOSED=true ends the survey: clients drop their waiting answer on 410.
    if (String(this.env?.[survey.closed] || '') === 'true') return reply({ error: 'This survey has ended.' }, 410);
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: 'Missing body' }, 400);
    let size = 0,
      raw = '';
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        return reply({ error: 'Too large' }, 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    let row = null;
    try {
      row = surveyRow(JSON.parse(raw), Date.now(), survey.id);
    } catch {}
    if (!row) return reply({ error: 'Invalid survey answer' }, 400);
    const key = 'a:' + row.response_id;
    if ((await this.ctx.storage.get(key)) !== undefined) return reply({ accepted: true });
    const today = row.received_utc.slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.addresses.clear();
    }
    const address = request.headers.get('CF-Connecting-IP') || 'unknown',
      answersToday = (this.addresses.get(address) || 0) + 1;
    if (answersToday > PER_ADDRESS || (!this.addresses.has(address) && this.addresses.size >= MAX_TRACKED_ADDRESSES))
      return reply({ error: 'Too many answers from your network today.' }, 429);
    this.addresses.set(address, answersToday);
    await this.ctx.storage.put(key, row);
    return reply({ accepted: true });
  }
  // All rows, oldest first, as a CSV download (EXPORT_PAGE rows per storage page).
  async export(survey = SURVEYS['/v1/survey']) {
    const rows = [];
    let startAfter;
    for (;;) {
      const page = await this.ctx.storage.list({ prefix: 'a:', startAfter, limit: EXPORT_PAGE });
      for (const row of page.values()) rows.push(row);
      if (page.size < EXPORT_PAGE) break;
      startAfter = [...page.keys()].pop();
    }
    rows.sort((a, b) => a.received_utc.localeCompare(b.received_utc) || a.response_id.localeCompare(b.response_id));
    return new Response(surveyCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${survey.file}"`,
        'Cache-Control': 'no-store'
      }
    });
  }
}
