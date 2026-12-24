// node pruebas/saludo.js dj.js — un saludo desde nuestra propia dirección (así llega por Tailscale) no cambia dónde está Mochy; desde otra, sí
const fs = require("fs"),
  os = require("os"),
  assert = require("assert"),
  D = fs.mkdtempSync(os.tmpdir() + "/dj-");
let s = fs
  .readFileSync(process.argv[2], "utf8")
  .replace("const PUERTO = 47801;", "const PUERTO = 48950;");
s = s.slice(0, s.indexOf("const [orden, ...datos]"));
const m = new Function("require", "__dirname", "process", s + ";return {escuchar,firmar}")(
  require,
  D,
  process,
);
const http = require("http"),
  e = {
    nombre: "M",
    movil: "m",
    yo: "d",
    clave: "k",
    tipo: "phone",
    urls: ["http://10.0.0.5:47801", "http://[fd7a::1]:47801"],
  };
const saluda = (desde) =>
  new Promise((ok, mal) => {
    const h = Date.now(),
      n = String(Math.random()),
      q = { port: "47801", kind: "phone" };
    http
      .get(
        {
          host: "127.0.0.1",
          port: 48950,
          localAddress: desde,
          path: "/hello?port=47801&kind=phone",
          headers: {
            "x-mochy-auth": `v2 m ${h} ${n} ${m.firmar("k", "GET", "/hello", q, h, n, "")}`,
          },
        },
        (r) => {
          r.resume();
          ok(r.statusCode);
        },
      )
      .on("error", mal);
  });
(async () => {
  m.escuchar([e]);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await saluda("127.0.0.1"), 200);
  assert.deepEqual(e.urls, ["http://10.0.0.5:47801", "http://[fd7a::1]:47801"]);
  assert.equal(await saluda("127.0.0.2"), 200);
  assert.equal(e.urls[0], "http://127.0.0.2:47801");
  console.log("SALUDO BIEN");
  process.exit();
})().catch((x) => {
  console.log("FALLA", x.message);
  process.exit(1);
});
