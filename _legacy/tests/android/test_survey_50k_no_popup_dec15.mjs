// The 50K survey results popup no longer opens on its own (user, 2026-12-15: "remove the popup for the 50K players
// survey (only keep it in the patchnotes section)"): the bell's patch notes window keeps the results card.
import assert from "node:assert/strict";
import fs from "node:fs";
const survey = fs.readFileSync(
  new URL("./web/survey-50k.js", import.meta.url),
  "utf8",
);
assert.match(survey, /const SURVEY_50K_CLOSED=true;/);
// Closed: maybeShowSurvey50k opens nothing and a closing window never retries a popup.
assert.match(
  survey,
  /if\(closed\(\)\)return false;/,
  "closed survey: no popup on the main menu",
);
assert.match(
  survey,
  /if\(closed\(\)\)return;/,
  "closed survey: no retry when a window closes",
);
assert.ok(
  !/maybeShowReveal|openSurveyResults50k\('reveal'/.test(survey),
  "nothing opens the reveal popup",
);
// The bell card still offers the results and the minigame.
assert.match(survey, /data-survey="hol-results"/);
assert.match(survey, /data-survey="hol-game"/);
console.log(
  "PASS 50K survey: no results popup, results stay in the bell window",
);
