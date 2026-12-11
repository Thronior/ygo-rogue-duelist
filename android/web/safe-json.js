// Imported by collector-ui.js, spectate-ui.js, tag-peer.js and tag-session.js.
// Data from another player's device (Tag partner frames over the hub or WebRTC, Draft/Collector hub events that carry
// an opponent's answers) is parsed without the keys that can reach an object's prototype (user, 2026-11-30: nothing
// in online play may be usable for injection). JSON.parse keeps "__proto__" as a plain own key, which a later merge
// or assignment (decode() in tag-session.js, Object.assign, value[key]=...) would turn into a prototype change.
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// JSON.parse reviver: drops the unsafe keys.
const revive = (key, value) => (UNSAFE_KEYS.has(key) ? undefined : value);
// JSON.parse for text that came from another device.
export const parseRemote = text => JSON.parse(text, revive);
