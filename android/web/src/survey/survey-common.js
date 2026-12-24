// Helpers shared by the player surveys (survey-50k.js keeps the closed 50K survey's results, survey-150k.js runs the
// 150K + Christmas poll): HTML escaping, JSON in localStorage, and the country list with names in the player's language.

// Escapes text for HTML markup and attribute values.
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
// JSON read and write on localStorage; a blocked or broken entry reads as null, and writing null removes the key.
export const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
};
export const write = (key, value) => {
  try {
    value == null
      ? localStorage.removeItem(key)
      : localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
// ISO 3166-1 alpha-2; names come from the browser in the player's language (Intl.DisplayNames).
export const COUNTRIES =
  "AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR XK KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW".split(
    " ",
  );
// Intl.DisplayNames for country names in the given language, or null where the browser lacks it.
export const regionNames = (lang) => {
  try {
    return new Intl.DisplayNames([lang], { type: "region" });
  } catch {
    return null;
  }
};
// A region code's name in this language (Intl.DisplayNames), or the code itself.
export const countryName = (code, lang = "en") => {
  try {
    return regionNames(lang)?.of(code) || code;
  } catch {
    return code;
  }
};
// A random response ID, so a retried send never counts twice.
export const responseId = () =>
  crypto.randomUUID?.() ||
  String(Date.now()) + Math.random().toString(16).slice(2);
