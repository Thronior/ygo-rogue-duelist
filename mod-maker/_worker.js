// The Mod Maker site's one server route (Cloudflare Pages, advanced mode; _routes.json sends only /card-pic/* here, so the
// rest of the site stays plain files and costs no Worker requests).
//
// /card-pic/<id>.jpg is YGOPRODeck's full-size picture of a real card (421x614), passed on with CORS so the Maker's page
// can draw it on a canvas. YGOPRODeck's own image server sends no CORS header, and EDOPro's picture server (which does)
// only has 177x254 pictures, which came out blurry when the Maker scaled them up to the game's 288x420 (user, Dec 13:
// "the card images of imported cards look really blurry compared to the cards that are already in the game").
// The Maker saves each picture into the mod once, so a card is fetched once per mod, as YGOPRODeck asks (download and
// keep, don't hotlink). Cloudflare's edge cache keeps a copy for 30 days, so repeated imports barely reach YGOPRODeck.
const SOURCE = (id) => `https://images.ygoprodeck.com/images/cards/${id}.jpg`;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};

export async function cardPicture(request, fetchImpl = fetch) {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("Method not allowed", { status: 405, headers: CORS });
  // A real card's ID only: the mods' own IDs (191,000,000 and up) have no YGOPRODeck picture.
  const m = /^\/card-pic\/(\d{1,9})\.jpg$/.exec(new URL(request.url).pathname);
  if (!m || Number(m[1]) <= 0 || Number(m[1]) >= 191000000)
    return new Response("Not found", { status: 404, headers: CORS });
  const upstream = await fetchImpl(SOURCE(Number(m[1])), {
    cf: {
      cacheEverything: true,
      cacheTtl: 2592000,
      cacheTtlByStatus: { "200-299": 2592000, 404: 86400, "500-599": 0 },
    },
  }).catch(() => null);
  const type = upstream?.headers.get("content-type") || "";
  // YGOPRODeck answers an unknown card with 404, or with a page that is not a picture.
  if (!upstream?.ok || !type.startsWith("image/"))
    return new Response("No picture", {
      status: upstream && upstream.status !== 200 ? upstream.status : 404,
      headers: { ...CORS, "Cache-Control": "public, max-age=3600" },
    });
  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: 200,
    headers: {
      ...CORS,
      "Content-Type": type,
      "Cache-Control": "public, max-age=2592000",
    },
  });
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith("/card-pic/"))
      return cardPicture(request);
    return env.ASSETS.fetch(request);
  },
};
