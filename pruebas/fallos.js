const fs = require("fs"),
  http = require("http"),
  path = require("path");
const [, , fich, modo] = process.argv;
const n = modo === "nuevo" ? 0 : 10;
const D = fs.mkdtempSync(require("os").tmpdir() + "/dj-");
const E = D + "/enlace.json",
  P = 48990 + n,
  A = 48991 + n,
  B = 48992 + n;
let src = fs
  .readFileSync(fich, "utf8")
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
  src + ";return {main,rutaModulo,firmar}",
)(
  (q) => (q === "fs" ? falso : require(q)),
  D,
  D + "/x.js",
  { ...process, env: { CLAUDE_CODE_OAUTH_TOKEN: "x" } },
  con,
);
const fin = (t) => {
  console.log(modo.toUpperCase() + ":", t);
  process.exit();
};
process.on("uncaughtException", (e) =>
  fin("SE CAE (petición) " + e.message + " | enlace.json: " + fs.statSync(E).size + " bytes"),
);
m.main().catch((e) => {
  console.log(modo.toUpperCase() + ": SE CAE (bucle)", e.message);
  if (modo === "nuevo") process.exit();
});
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await dormir(1200);
  const b1 = b,
    a1 = a;
  await dormir(600);
  console.log(
    modo.toUpperCase() + ": con un aparato malo, consultas en 0,6 s -> malo",
    a - a1,
    "sano",
    b - b1,
  );
  malo = false;
  await dormir(400);
  malo = true;
  await dormir(400);
  console.log(
    modo.toUpperCase() + ": veces que se anota el error (2 episodios):",
    logs.filter((l) => l.includes("[MALO] ERROR")).length,
  );
  const antes = fs.readFileSync(E, "utf8");
  lleno = true;
  const r = await fetch(`http://127.0.0.1:${P}${m.rutaModulo({ clave: "kb" })}/lyrics?dj=false`)
    .then((r) => r.status)
    .catch((e) => "sin respuesta");
  const b2 = b;
  const igual = fs.readFileSync(E, "utf8") === antes;
  console.log(
    modo.toUpperCase() + ": disco lleno -> módulo responde",
    r,
    "| claves intactas:",
    igual,
    "| aviso:",
    logs.some((l) => /No puedo guardar/.test(l)),
  );
  lleno = false;
  await fetch(`http://127.0.0.1:${P}${m.rutaModulo({ clave: "kb" })}/lyrics?dj=true&voz=false`);
  console.log(
    modo.toUpperCase() + ": con sitio otra vez, guarda:",
    JSON.parse(fs.readFileSync(E))[1].ajustes?.voz === false,
    "| restos:",
    fs.readdirSync(D).join(),
  );
  // petición que revienta dentro del servidor
  fin("termina en pie");
})();
