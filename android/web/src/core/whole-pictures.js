const SIMULTANEOUS_LOADS = 8;
const kept = [];
const RELICS = "assets/relics/";
const escapeCharacter = (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase();
export const pictureAddress = (path) =>
  path.startsWith(RELICS)
    ? RELICS +
      encodeURIComponent(path.slice(RELICS.length)).replace(
        /['()*!]/g,
        escapeCharacter,
      )
    : path;
export async function keepWholePictures({
  protocol = location.protocol,
  request = fetch,
  makeImage = () => new Image(),
} = {}) {
  if (protocol !== "ygo:") return 0;
  const response = await request("startup-assets.json");
  if (!response.ok) return 0;
  const paths = (await response.json()).images.filter((path) =>
    /\.(png|webp)$/i.test(path),
  );
  let next = 0;
  const load = (path) =>
    new Promise((resolve) => {
      const image = makeImage();
      image.onload = () => {
        kept.push(image);
        resolve();
      };
      image.onerror = resolve;
      image.src = pictureAddress(path);
    });
  await Promise.all(
    Array.from({ length: SIMULTANEOUS_LOADS }, async () => {
      while (next < paths.length) await load(paths[next++]);
    }),
  );
  return kept.length;
}
