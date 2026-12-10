// Cloud save after every duel (user, 2026-11-29, "I don't have to worry about server usage anymore"): the end of every solo
// duel ('finish') and every Tag duel uploads at once with saveNow, and the upload guard lets a finished duel through while
// its end screen is still up. Only a duel in progress waits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hasCode } from './source-text.mjs';
const mobile = fs.readFileSync(new URL('./web/mobile.js', import.meta.url), 'utf8');
assert.ok(
  hasCode(mobile, "if(statsRequest.action==='finish')void deviceBackup.saveNow();"),
  'every solo duel end uploads at once'
);
assert.ok(
  !hasCode(mobile, "statsRequest.action==='finish'&&state?.run?.stage==='complete')void deviceBackup.saveNow()"),
  'not only won runs'
);
assert.ok(
  hasCode(mobile, '.then(()=>persist(true)).then(()=>deviceBackup.saveNow())'),
  'every Tag duel end uploads at once'
);
assert.ok(
  hasCode(
    mobile,
    "deviceBackup.setUploadGuard(()=>(screen!=='duel'||duelEnding||!!engine?.finished)&&tagUI?.view?.phase!=='duel');"
  ),
  'a finished duel may upload from its end screen'
);
console.log('PASS cloud save uploads after every duel (solo and Tag)');
