const fs = require("fs"),
  assert = require("assert"),
  http = require("http");
let src = fs
  .readFileSync(process.argv[2], "utf8")
  .replace("const PUERTO = 47801;", "const PUERTO = 48960;");
src = src.slice(0, src.indexOf("const [orden, ...datos]"));
const D = fs.mkdtempSync(require("os").tmpdir() + "/dj-");
const m = new Function(
  "require",
  "__dirname",
  "process",
  src + ";return {escuchar,rutaModulo,encendido,interrumpir,idVoz,nombreVoz}",
)(require, D, process);
const pc = {
    nombre: "PC",
    movil: "p",
    yo: "d",
    clave: "k1",
    tipo: "desktop",
    urls: ["http://127.0.0.1:48961"],
  },
  mv = { nombre: "MOVIL", movil: "m", yo: "d", clave: "k2", tipo: "phone", urls: ["x"] };
(async () => {
  m.escuchar([pc, mv]);
  await new Promise((r) => setTimeout(r, 200));
  const B = "http://127.0.0.1:48960",
    P = B + m.rutaModulo(pc);
  const man = await (await fetch(P + "/manifest.json")).json();
  assert.deepEqual(
    [man.id, man.resources, man.settings.map((s) => [s.key, s.type, s.default])],
    [
      "dj-claude",
      ["lyrics", "search", "stream"],
      [
        ["pedido", "text", ""],
        ["dj", "toggle", "true"],
        ["voz", "toggle", "true"],
        ["corte", "toggle", "true"],
      ],
    ],
  );
  // la barra y el menú del móvil abren una página que existe, con todos los ajustes
  assert.equal(man.actions[0].page, man.pages[0].id);
  assert.equal(man.bar.tabs.find((t) => t.page).page, man.pages[0].id);
  const usados = new Set();
  JSON.stringify(man.pages[0].blocks, (clave, x) => {
    if (clave === "setSetting") return; // ese es de Mochy, no del módulo
    if (["key", "toggle", "when"].includes(clave)) usados.add(/^!?(\w+)/.exec(x)[1]);
    return x;
  });
  assert.deepEqual([...usados].sort(), man.settings.map((s) => s.key).sort());
  // Mochy borra sin avisar lo que pase de 3 niveles, y las tarjetas dentro de otra
  (function niveles(blocks, hondo, enTarjeta) {
    for (const b of blocks.filter((x) => x.blocks)) {
      assert.ok(hondo < 3 && !(enTarjeta && b.type === "card"), JSON.stringify(b));
      niveles(b.blocks, hondo + 1, enTarjeta || b.type === "card");
    }
  })(man.pages[0].blocks, 0, false);
  let r = await fetch(P + "/lyrics?title=X&artist=Y&dj=true&voz=false&corte=true");
  assert.equal(r.status, 200);
  assert.match((await r.json()).plainLyrics, /recibido\nEncargo: ninguno\n.*voz no/, "lo confirma");
  // Mochy manda lo mismo en cada pista y a veces pregunta antes por otra cosa o por la letra de la voz
  const pide = async (raiz, ruta) =>
    (await fetch(raiz + ruta + "&dj=true&voz=false&corte=true")).text();
  assert.equal(await pide(P, "/lyrics?title=X"), "{}", "una sola vez");
  await pide(P, "/search?q=x&pedido=rock");
  assert.equal(await pide(P, "/lyrics?title=DJ Claude&pedido=rock"), "{}", "no en la voz");
  assert.match(await pide(P, "/lyrics?title=Y&pedido=rock"), /Encargo: rock/);
  const M = B + m.rutaModulo(mv);
  assert.equal(await pide(M, "/lyrics?title=X&pedido=pop"), "{}", "el móvil guarda las letras");
  await fetch(M + "/lyrics?voz=true");
  assert.ok(!m.encendido(pc, "voz") && m.encendido(mv, "voz"), "separados");
  assert.equal((await fetch(B + "/modulo/" + "0".repeat(32) + "/lyrics?dj=false")).status, 404);
  assert.equal((await fetch(B + "/modulo/x")).status, 404);
  assert.ok(m.encendido(pc, "dj"));
  assert.ok(
    JSON.parse(fs.readFileSync(D + "/enlace.json")).find((e) => e.nombre === "PC").ajustes.voz ===
      false,
    "guardado",
  );
  await fetch(P + "/lyrics?voz=true");
  // el móvil pide la voz como una pista del módulo: primero dónde está y luego el audio, a trozos si quiere
  const Q = B + m.rutaModulo(mv),
    id = m.nombreVoz(m.idVoz(mv, 3));
  fs.mkdirSync(D + "/voz/audios", { recursive: true });
  fs.writeFileSync(D + "/voz/audios/" + id + ".wav", "RIFF0123456789");
  assert.deepEqual(await (await fetch(Q + "/search?q=x&dj=true")).json(), { tracks: [] });
  const st = await (await fetch(Q + "/stream/" + id + "?quality=LOSSLESS&dj=true")).json();
  assert.ok(st.url.startsWith(Q) && st.format === "wav", st.url);
  let au = await fetch(st.url);
  assert.deepEqual(
    [au.status, au.headers.get("content-type"), await au.text()],
    [200, "audio/wav", "RIFF0123456789"],
  );
  au = await fetch(st.url, { headers: { range: "bytes=4-" } });
  assert.deepEqual([au.status, await au.text()], [206, "0123456789"]);
  for (const x of [
    "/voz/djvoz-0000000000000000.wav",
    "/voz",
    "/stream/x",
    "/voz/..%2f..%2fenlace.json",
  ])
    assert.equal((await fetch(Q + x)).status, 404, x);
  assert.ok(mv.modulo, "recuerda que ese Mochy tiene el módulo");
  // Mochy pide "letras" al empezar la voz, con el interruptor ya apagado por el usuario durante la canción
  const V = { id: "LOCAL_djvoz-0123456789abcdef" };
  let c = [{ id: "A" }, { id: "B" }],
    i = 0,
    pos = 60000,
    t = Date.now(),
    dicho = 0;
  http
    .createServer((q, z) => {
      let b = "";
      q.on("data", (d) => (b += d)).on("end", () => {
        const n = Date.now();
        pos += n - t;
        if (c[i].id === V.id) dicho += n - t;
        t = n;
        const j = b ? JSON.parse(b) : {};
        if (q.url === "/now")
          return z.end(
            JSON.stringify({
              song: c[i],
              playing: true,
              position: pos,
              index: i,
              upNext: c.slice(i + 1).map((s, k) => ({ index: i + 1 + k, song: s })),
            }),
          );
        if (q.url === "/next") c.splice(i + 1, 0, ...j.songs);
        if (q.url === "/jump") {
          i = j.index;
          pos = 0;
          if (c[i].id === V.id) fetch(P + "/lyrics?title=DJ&dj=true&voz=false&corte=true");
        }
        if (q.url === "/remove") c.splice(j.index, 1);
        if (j.action === "seek") pos = j.position;
        z.end("{}");
      });
    })
    .listen(48961);
  await m.interrumpir(pc, { ...V, title: "v", artists: [] }, 8000);
  console.log(
    "habló",
    (dicho / 1000).toFixed(1),
    "s de 8 | suena",
    c[i].id,
    (pos / 1000).toFixed(1),
    "s | cola",
    c.map((x) => x.id).join(),
  );
  assert.ok(dicho < 1000 && c[i].id === "A" && pos >= 60000 && c.length === 2);
  console.log("MÓDULO BIEN");
  process.exit();
})().catch((e) => {
  console.log("FALLA", e.stack);
  process.exit(1);
});
