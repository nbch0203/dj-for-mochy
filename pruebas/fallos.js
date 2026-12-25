const fs = require("fs"),
  http = require("http"),
  assert = require("assert");
const D = fs.mkdtempSync(require("os").tmpdir() + "/dj-");
const E = D + "/enlace.json",
  P = 48990,
  A = 48991,
  B = 48992;
let src = fs
  .readFileSync(process.argv[2], "utf8")
  .replace("const PUERTO = 47801;", `const PUERTO = ${P};`)
  .replace("const CADA_MS = 5_000;", "const CADA_MS = 100;");
src = src.slice(0, src.indexOf("const [orden, ...datos]"));
fs.writeFileSync(
  E,
  JSON.stringify([
    {
      nombre: "MALO",
      tipo: "phone",
      yo: "d",
      movil: "a",
      clave: "ka",
      urls: ["http://127.0.0.1:" + A],
    },
    {
      nombre: "SANO",
      tipo: "desktop",
      yo: "d",
      movil: "b",
      clave: "kb",
      urls: ["http://127.0.0.1:" + B],
    },
  ]),
);
let lleno = false;
const falso = {
  ...fs,
  writeFileSync: (f, ...x) => {
    if (lleno && String(f).includes("enlace.json")) {
      fs.writeFileSync(f, "");
      throw new Error("ENOSPC: no space left on device");
    }
    return fs.writeFileSync(f, ...x);
  },
};
let a = 0,
  b = 0,
  malo = true;
const cancion = (id) => ({ id, title: "T" + id, artists: [{ name: "A" }] });
http
  .createServer((q, r) => {
    a++;
    r.end(
      JSON.stringify({
        song: malo ? { id: "1", title: "x" } : cancion("1"),
        playing: false,
        position: 1,
        duration: 2,
        upNext: [],
      }),
    );
  })
  .listen(A);
http
  .createServer((q, r) => {
    b++;
    r.end(
      JSON.stringify({ song: cancion("9"), playing: false, position: 1, duration: 2, upNext: [] }),
    );
  })
  .listen(B);
const logs = [],
  con = {
    ...console,
    log: (...x) => logs.push(x.join(" ")),
    error: (...x) => logs.push(x.join(" ")),
  };
const m = new Function(
  "require",
  "__dirname",
  "__filename",
  "process",
  "console",
  src + ";return {main,rutaModulo}",
)(
  (q) => (q === "fs" ? falso : require(q)),
  D,
  D + "/x.js",
  { ...process, env: { CLAUDE_CODE_OAUTH_TOKEN: "x" } },
  con,
);
const falla = (e) => {
  console.log("FALLA", e.message);
  process.exit(1);
};
process.on("uncaughtException", falla);
m.main().catch(falla);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await dormir(1200);
  const [a1, b1] = [a, b];
  await dormir(600);
  assert.ok(a > a1 && b > b1, "un aparato malo no para el DJ del otro ni el suyo");
  malo = false;
  await dormir(400);
  malo = true;
  await dormir(400);
  const errores = logs.filter((l) => l.includes("[MALO] ERROR")).length;
  assert.equal(errores, 2, "el error se anota una vez por episodio");
  const pedir = (x) =>
    fetch(`http://127.0.0.1:${P}${m.rutaModulo({ clave: "kb" })}/lyrics?${x}`).then(
      (r) => r.status,
    );
  const antes = fs.readFileSync(E, "utf8");
  lleno = true;
  assert.equal(await pedir("dj=false"), 200, "con el disco lleno el módulo responde");
  assert.equal(fs.readFileSync(E, "utf8"), antes, "y las claves siguen intactas");
  assert.ok(
    logs.some((l) => /No puedo guardar/.test(l)),
    "y avisa",
  );
  lleno = false;
  await pedir("dj=true&voz=false");
  assert.equal(JSON.parse(fs.readFileSync(E))[1].ajustes?.voz, false, "con sitio, guarda");
  assert.deepEqual(fs.readdirSync(D), ["enlace.json"], "sin dejar restos");
  console.log("FALLOS BIEN");
  process.exit();
})().catch(falla);
