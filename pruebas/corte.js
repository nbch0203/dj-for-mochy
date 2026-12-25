// un Mochy simulado con reloj de verdad; cada caso, su aparato y su puerto
const fs = require("fs"),
  http = require("http"),
  assert = require("assert");
let src = fs.readFileSync(process.argv[2], "utf8");
src = src.slice(0, src.indexOf("const [orden, ...datos]"));
const { interrumpir } = new Function(
  "require",
  "__dirname",
  "process",
  src + ";return {interrumpir}",
)(require, __dirname, process);
const s = (id, d) => ({ id, title: id, artists: [{ name: "X" }], duration: d });
let puerto = 48810;
async function caso(nombre, { antes, durante, tipo = "phone" }) {
  const p = {
    cola: [s("A", 200), s("B", 200)],
    i: 0,
    pos: 60000,
    on: true,
    t: Date.now(),
    dicho: 0,
    traza: [],
  };
  const V = "djvoz-0123456789abcdef";
  const mueve = () => {
    const n = Date.now(),
      d = n - p.t;
    p.t = n;
    if (p.on && !(p.muda && p.cola[p.i].id === V)) {
      p.pos += d;
      if (p.cola[p.i].id === V) p.dicho += d;
      if (p.pos >= (p.cola[p.i].id === V ? 4000 : p.cola[p.i].duration * 1000)) {
        p.i++;
        p.pos = 0;
      }
    }
  };
  const salta = (i) => {
    p.i = i;
    p.pos = 0;
    p.on = true;
  };
  const srv = http
    .createServer((q, r) => {
      let b = "";
      q.on("data", (d) => (b += d)).on("end", () => {
        mueve();
        const j = b ? JSON.parse(b) : {};
        if (q.url === "/now") {
          return r.end(
            JSON.stringify({
              song: p.cola[p.i],
              playing: p.on,
              ...(tipo === "phone" && { playWhenReady: p.on }),
              position: p.pos,
              duration: 200000,
              index: p.i,
              upNext: p.cola.slice(p.i + 1).map((c, k) => ({ index: p.i + 1 + k, song: c })),
            }),
          );
        }
        if (["/next", "/queue"].includes(q.url)) p.cola.splice(p.i + 1, 0, ...j.songs);
        if (q.url === "/jump") salta(j.index);
        if (q.url === "/remove" && j.index !== p.i) {
          p.cola.splice(j.index, 1);
          if (j.index < p.i) p.i--;
        }
        if (q.url === "/control") {
          if (j.action === "play" && !p.llamada) p.on = true;
          if (j.action === "pause") p.on = false;
          if (j.action === "seek") p.pos = j.position;
        }
        r.end("{}");
      });
    })
    .listen(++puerto);
  antes?.(p);
  const u =
    durante &&
    setInterval(() => {
      mueve();
      if (p.cola[p.i].id === V) durante(p, salta);
    }, 100);
  const como = await interrumpir(
    { urls: ["http://127.0.0.1:" + puerto], yo: "d", movil: nombre, clave: "k", nombre },
    { ...s(V, 4) },
    4000,
  );
  mueve();
  clearInterval(u);
  const f = {
    como,
    suena: p.cola[p.i].id === V ? "VOZ" : p.cola[p.i].id,
    seg: +(p.pos / 1000).toFixed(1),
    on: p.on,
    dicho: +(p.dicho / 1000).toFixed(1),
    cola: p.cola.map((x) => (x.id === V ? "VOZ" : x.id)).join(),
  };
  console.log(nombre.padEnd(14), JSON.stringify(f));
  srv.close();
  srv.closeAllConnections?.();
  return f;
}
(async () => {
  let u1 = 0,
    u2 = 0,
    u3 = 0;
  const r = await Promise.all([
    caso("normal", {}),
    caso("normal-PC", { tipo: "desktop" }),
    caso("pausa", {
      durante: (p) => {
        if (p.pos > 1500 && !u1++) p.on = false;
      },
    }),
    caso("salta", {
      durante: (p, j) => {
        if (p.pos > 1500 && !u2++) j(p.i + 1);
      },
    }),
    caso("atras", {
      durante: (p, j) => {
        if (p.pos > 1500 && !u3++) j(p.i - 1);
      },
    }),
    caso("muda", {
      antes: (p) => {
        p.muda = true;
      },
    }),
    caso("en-pausa", {
      antes: (p) => {
        p.on = false;
      },
    }),
    caso("llamada", {
      durante: (p) => {
        if (p.pos > 1000) {
          p.on = false;
          p.llamada = true;
        }
      },
    }),
  ]);
  const [n, pc, pa, sa, at, mu, ep, ll] = r;
  assert.ok(
    mu.como === "no llegó a empezar" &&
      mu.suena === "A" &&
      mu.on &&
      mu.seg >= 60 &&
      mu.seg < 62 &&
      mu.cola === "A,B",
    "si la voz falla, vuelve la canción y no queda atascada: " + JSON.stringify(mu),
  );
  for (const x of [n, pc, at])
    assert.ok(
      x.suena === "A" && x.on && x.seg >= 60 && x.seg < 62 && x.cola === "A,B" && x.dicho >= 3.5,
      JSON.stringify(x),
    );
  assert.ok(
    pa.suena === "A" && !pa.on && pa.seg < 62 && pa.dicho >= 3.5 && pa.cola === "A,B",
    "pausa",
  );
  assert.ok(sa.dicho >= 3.5 && sa.on && (sa.suena === "VOZ" || sa.suena === "B"), "salta");
  assert.ok(ep.suena === "A" && !ep.on && ep.dicho === 0 && ep.cola === "A,VOZ,B", "en pausa");
  assert.ok(!ll.on && /parado tú/.test(ll.como) && ll.dicho < 2, "cede");
  console.log("TODO BIEN");
  process.exit();
})().catch((e) => {
  console.log("FALLA", e.message);
  process.exit(1);
});
