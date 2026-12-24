// La canción que puso el DJ y ya sonó, si la tienes tú otra vez en la cola, es tuya: node pruebas/olvidar.js dj.js
const fs = require("fs"),
  assert = require("assert"),
  http = require("http");
let src = fs
  .readFileSync(process.argv[2], "utf8")
  .replace("const CADA_MS = 5_000;", "const CADA_MS = 50;")
  .replace(
    /async function tanda\(/,
    "async function tanda(...x) { return tandas(...x); }\nasync function tandaReal(",
  );
src = src.slice(0, src.indexOf("const [orden, ...datos]"));
const D = fs.mkdtempSync(require("os").tmpdir() + "/dj-");
let veces = 0;
const { atender } = new Function(
  "require",
  "__dirname",
  "process",
  "tandas",
  src + ";return {atender}",
)(require, D, process, async () => {
  veces++;
  return true;
});
const cola = ["judas", "a", "b", "judas"].map((id) => ({
  id,
  title: id,
  artists: [{ name: "x" }],
  duration: 200,
})); // la última la pusiste tú
let i = 0;
http
  .createServer((q, z) =>
    z.end(
      JSON.stringify({
        song: cola[i],
        playing: true,
        position: 190_000,
        duration: 200_000,
        index: i,
        upNext: cola.slice(i + 1).map((song, k) => ({ index: i + 1 + k, song })),
      }),
    ),
  )
  .listen(48962);
const movil = {
  nombre: "MOVIL",
  movil: "m",
  yo: "d",
  clave: "k",
  tipo: "phone",
  urls: ["http://127.0.0.1:48962"],
  puestas: ["judas"],
};
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  atender([movil], movil);
  await dormir(500);
  assert.equal(veces, 0, "mientras suena la suya y queda en la cola no prepara otra");
  i = 1;
  await dormir(500);
  assert.deepEqual(
    [veces, movil.puestas],
    [1, []],
    "ya sonó: la que queda es tuya y prepara tanda",
  );
  console.log("OLVIDAR BIEN");
  process.exit();
})().catch((e) => {
  console.log("FALLA", e.message);
  process.exit(1);
});
