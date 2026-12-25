// fallos que ya hubo, para que no vuelvan: node pruebas/arreglos.js dj.js
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { spawn } = require("child_process");

const fuente = fs.readFileSync(process.argv[2], "utf8");
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), "dj-"));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
// espera a que pase algo, como mucho 15 s: con el equipo cargado, un tiempo fijo se queda corto
async function hasta(pasa) {
  for (const fin = Date.now() + 15_000; !(await pasa()) && Date.now() < fin; ) await dormir(50);
}
const cancion = (id) => ({ id, title: id, artists: [{ name: "x" }] });
const conPuerto = (s, puerto) => s.replace("const PUERTO = 47801;", `const PUERTO = ${puerto};`);

function cargar(sale, opciones = {}) {
  const { puerto = 48970, dir = carpeta(), fichero = "x.js", tandas } = opciones;
  const { pedir = require, avisos = [] } = opciones;
  let s = conPuerto(fuente, puerto).replace("const CADA_MS = 5_000;", "const CADA_MS = 50;");
  if (tandas)
    s = s.replace(
      "async function tanda(",
      "async function tanda(...x) { return tandas(...x); }\nasync function tandaReal(",
    );
  s = s.slice(0, s.indexOf("const [orden, ...datos]"));
  const consola = { log: (...x) => void avisos.push(x.join(" ")) };
  const args = ["require", "__dirname", "__filename", "process", "tandas", "console"];
  const programa = new Function(...args, `${s};return {${sale}}`);
  return programa(pedir, dir, fichero, process, tandas, consola);
}

// un Mochy simulado: `ahora()` da lo que suena, o null si está cerrado
function mochy(puerto, ahora, alPedir = () => {}) {
  http
    .createServer(async (q, r) => {
      let cuerpo = "";
      for await (const d of q) cuerpo += d;
      alPedir(q.url, cuerpo && JSON.parse(cuerpo));
      const a = ahora();
      r.writeHead(a ? 200 : 409).end(JSON.stringify(a || {}));
    })
    .listen(puerto);
  const urls = [`http://127.0.0.1:${puerto}`];
  return { nombre: "M", movil: `m${puerto}`, yo: "d", clave: "k", tipo: "phone", urls };
}
const suena = (cola, i, position = 20_000) => ({
  song: cancion(cola[i]),
  playing: true,
  position,
  duration: 200_000,
  index: i,
  upNext: cola.slice(i + 1).map((id, k) => ({ index: i + 1 + k, song: cancion(id) })),
});

// otro que sí mueve su cola, como el de verdad
function mochyConCola(puerto, ids) {
  const estado = { cola: ids.map(cancion), i: 0, miradas: 0 };
  http
    .createServer(async (q, r) => {
      let cuerpo = "";
      for await (const d of q) cuerpo += d;
      if (estado.cerrado) return r.writeHead(409).end("{}");
      const { cola, i } = estado;
      if (q.url === "/now") estado.miradas++;
      const j = cuerpo ? JSON.parse(cuerpo) : {};
      // recién abierto, el móvil cambia la cola entera por lo que llegue con /next
      if (q.url === "/next") cola.splice(...(estado.recien ? [0, 99] : [i + 1, 0]), ...j.songs);
      if (j.songs) estado.recien = false;
      if (q.url === "/queue") cola.splice(cola.length, 0, ...j.songs);
      if (q.url === "/remove") cola.splice(j.index, 1);
      if (q.url === "/jump") Object.assign(estado, { i: j.index, desde: Date.now(), pausa: 0 });
      if (j.action === "pause") estado.pausa = 1;
      if (q.url === "/settings" && j.key) estado.video = j.value;
      const settings = [{ key: "videoQuality", value: estado.video || "AUTO" }];
      const upNext = cola.slice(i + 1).map((song, k) => ({ index: i + 1 + k, song }));
      const suena = estado.avanza && estado.desde ? Date.now() - estado.desde : 1;
      const [playing, position] = [!estado.pausa, estado.pausa || suena];
      const ahora = { song: cola[i], index: i, playing, position, duration: 200_000, upNext };
      r.end(JSON.stringify(q.url === "/now" ? ahora : { settings }));
    })
    .listen(puerto);
  estado.ids = () => estado.cola.map((c) => c.id).join();
  estado.enlace = { nombre: "M", movil: `m${puerto}`, yo: "d", clave: "k", tipo: "desktop" };
  estado.enlace.urls = [`http://127.0.0.1:${puerto}`];
  return estado;
}

// YouTube Music de mentira: encuentra «Título Artista» como «yt-Título»; «Nada» no existe y «Bloqueo» da error
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, x) => {
  if (!String(url).startsWith("https://music.youtube.com")) return fetchReal(url, x);
  const [titulo, artista] = JSON.parse(x.body).query.split(" ");
  if (titulo === "Bloqueo") return new Response("{}", { status: 429 });
  const columna = (text) => ({
    musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text }] } },
  });
  const fila = {
    playlistItemData: { videoId: `yt-${titulo}` },
    flexColumns: [columna(titulo), columna(`${artista} • Disco • 3:20`)],
  };
  const filas = titulo === "Nada" ? [] : [{ musicResponsiveListItemRenderer: fila }];
  return new Response(JSON.stringify({ contents: filas }));
};

// lanza el programa de verdad, con su propio enlace.json
function lanzar(puerto, enlaces, ...orden) {
  const dir = carpeta();
  fs.writeFileSync(path.join(dir, "dj.js"), conPuerto(fuente, puerto));
  if (enlaces) fs.writeFileSync(path.join(dir, "enlace.json"), JSON.stringify(enlaces));
  const env = { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: "x" };
  const p = spawn(process.execPath, ["dj.js", ...orden], { cwd: dir, env });
  let texto = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (texto += d));
  return new Promise((ok) => {
    const reloj = setTimeout(() => p.kill(), 4000);
    p.on("close", (codigo) => {
      clearTimeout(reloj);
      ok({ codigo, texto });
    });
  });
}

const casos = {
  async "el chat encarga al momento, cuenta lo que pasa y no se confunde con el módulo"() {
    let falla = true;
    const m = cargar("escuchar,atender,rutaModulo", {
      puerto: 48986,
      tandas: async () => {
        if (falla) throw new Error("sin saldo");
        return true;
      },
    });
    const e = mochy(48987, () => suena(["a", "b"], 0));
    e.puestas = ["b"]; // le queda una suya: solo prepara otra tanda si se lo piden
    m.escuchar([e]);
    m.atender([e], e);
    await dormir(200);
    const raiz = `http://127.0.0.1:48986${m.rutaModulo(e)}`;
    const charla = async (datos) => (await fetch(`${raiz}/charla`, datos)).json();
    const textos = async () => (await charla()).mensajes.map((x) => x.texto);
    const pagina = await fetch(`${raiz}/chat`);
    assert.match(pagina.headers.get("content-type"), /html/);
    new Function(/<script>([^]*)<\/script>/.exec(await pagina.text())[1]); // que al menos sea código válido
    assert.deepEqual(await charla(), { pedido: "", mensajes: [] });
    assert.ok(!e.modulo, "abrir el chat no es tener el módulo");

    const r = await charla({ method: "POST", body: "  rock   de los 90 " });
    assert.equal(r.pedido, "rock de los 90");
    assert.deepEqual(r.mensajes[0], { texto: "rock de los 90", yo: true });
    assert.match(r.mensajes[1].texto, /^Recibido/);
    await hasta(async () => (await textos()).length >= 4);
    const [, , busca, no] = await textos();
    assert.match(busca, /^Buscando/);
    assert.match(no, /^No he podido/);

    falla = false;
    e.ajustes = { dj: false };
    assert.match((await charla({ method: "POST", body: "" })).mensajes.at(-1).texto, /apagado/);
    assert.equal(e.pedido, "", "vacío lo quita");

    const largo = await fetch(`${raiz}/charla`, { method: "POST", body: "x".repeat(3000) });
    assert.equal(largo.status, 413);
    const ajena = raiz.replace(/[^/]+$/, "0".repeat(32));
    for (const [ruta, method] of [
      [`${ajena}/chat`, "GET"],
      [`${ajena}/charla`, "POST"],
      [`${raiz}/lyrics`, "POST"],
    ])
      assert.equal((await fetch(ruta, { method })).status, 404, ruta);
  },

  async "el móvil avisa de que recibió el encargo, una vez, y deja la cola como estaba"() {
    const dir = carpeta();
    const vistos = [];
    const x = mochyConCola(48988, ["suena", "b"]);
    const viejo = path.join(dir, "voz/audios/viejo.wav");
    fs.mkdirSync(path.dirname(viejo), { recursive: true });
    fs.writeFileSync(viejo, "");
    fs.utimesSync(viejo, 0, 0);
    const m = cargar("atender,esVoz", {
      dir,
      tandas: async () => vistos.push(x.ids()) && true,
    });
    x.avanza = true;
    const meter = x.cola.splice.bind(x.cola);
    x.cola.splice = (i, n, ...c) => {
      if (c.length) vistos.push(c[0]);
      return meter(i, n, ...c);
    };
    const e = Object.assign(x.enlace, { tipo: "phone", modulo: true, puestas: ["b"] });
    Object.assign(e, { pedido: "rock", pedidoNuevo: true });
    m.atender([e], e);
    await hasta(() => vistos.length === 2);
    await dormir(300);
    assert.equal(vistos.length, 2, "un aviso y una tanda");
    assert.equal(vistos[0].title, "Recibido: rock");
    assert.ok(m.esVoz(vistos[0].id), "el DJ no lo toma por canción");
    assert.deepEqual([vistos[1], x.i], ["suena,b", 0], "quitado antes de la tanda");
    const [wav, ...resto] = fs.readdirSync(path.join(dir, "voz/audios"));
    assert.deepEqual(resto, [], "sin voz también se borran los audios viejos");
    const audio = fs.readFileSync(path.join(dir, "voz/audios", wav));
    assert.equal((audio.length - 44) / audio.readUInt32LE(28), 4);

    e.ajustes = { corte: false };
    Object.assign(e, { pedido: "pop", pedidoNuevo: true });
    await hasta(() => vistos.length === 3);
    assert.equal(vistos.length, 3, "sin permiso para cortar, no corta");
  },

  async "el botón Enviar del móvil trae los cambios, también con el DJ apagado"() {
    const vistos = [];
    let ultima;
    const x = mochyConCola(48984, ["suena", "b"]);
    const m = cargar("atender,escuchar,rutaModulo", {
      puerto: 48983,
      dir: carpeta(),
      tandas: async () => true,
    });
    Object.assign(x, { avanza: true, desde: Date.now() - 50_000, video: "Q720" });
    const meter = x.cola.splice.bind(x.cola);
    x.cola.splice = (i, n, ...c) => {
      if (c.length) vistos.push(c[0].title) && (ultima = c[0].id);
      return meter(i, n, ...c);
    };
    const e = Object.assign(x.enlace, { tipo: "phone", modulo: true, ajustes: { dj: false } });
    m.atender([e], e);
    await hasta(() => x.miradas > 2);
    assert.deepEqual(vistos, [], "sin pulsar no hay aviso");
    x.cerrado = true; // justo al pulsar, el móvil no contesta un momento
    x.video = "Q360";
    await dormir(300);
    x.cerrado = false;
    await hasta(() => vistos.length && x.ids() === "suena,b");
    await dormir(300);
    assert.deepEqual([vistos, x.ids(), x.i], [["Recibido"], "suena,b", 0]);
    assert.equal(x.video, "Q720", "devuelve la calidad que había");
    m.escuchar([e]);
    await dormir(200);
    const cartel = async (id) => {
      const nombre = Buffer.from(id.split(":")[2], "base64url");
      const u = `http://127.0.0.1:48983${m.rutaModulo(e)}/stream/${nombre}?dj=false&pedido=rock`;
      return (await (await fetch(u)).json()).quality;
    };
    assert.equal(
      await cartel(ultima),
      "Recibido: rock",
      "el encargo que llega en esa misma petición",
    );
    const otra = `mochytrack:x:${Buffer.from("djvoz-0123456789abcdef").toString("base64url")}`;
    assert.equal(await cartel(otra), undefined, "las voces no llevan cartel");

    x.pausa = 20_000;
    const van = x.miradas;
    await hasta(() => x.miradas > van + 3);
    assert.equal(vistos.length, 1, "en pausa y sin pulsar no hay aviso");
    x.video = "Q360";
    await hasta(() => vistos.length > 1 && x.ids() === "suena,b" && x.pausa);
    assert.deepEqual([vistos.length, x.ids(), x.i, !!x.pausa], [2, "suena,b", 0, true]);
  },

  async "con el móvil en pausa, el encargo va al aparato que suena"() {
    const [x, pc] = [mochyConCola(48930, ["suena"]), mochyConCola(48931, ["pc"])];
    const m = cargar("atender,aplicar", { dir: carpeta(), tandas: async () => true });
    const ajustes = { dj: false };
    const e = Object.assign(x.enlace, { tipo: "phone", modulo: true, ajustes });
    let llega = { dj: "false", pedido: "rock" }; // lo que Mochy manda al pedir el aviso
    const p = Object.assign(pc.enlace, { nombre: "PC", ajustes });
    let artista;
    const meter = x.cola.splice.bind(x.cola);
    x.cola.splice = (i, n, ...c) => {
      if (c.length) m.aplicar(e, llega);
      artista = c[0]?.artists[0].name || artista;
      return meter(i, n, ...c);
    };
    Object.assign(x, { avanza: true, pausa: 20_000, video: "Q360", recien: true });
    m.atender([e, p], e);
    await hasta(() => p.pedido);
    assert.deepEqual([p.pedido, p.pedidoNuevo, e.pedidoNuevo], ["rock", true, false]);
    assert.equal(artista, "Tu DJ está apagado en PC");
    assert.deepEqual([x.ids(), !!x.pausa], ["suena", true], "no pierde la cola del móvil");

    const enviar = async (consulta) => {
      [llega, artista] = [consulta, ""];
      x.video = "Q360";
      await hasta(() => artista && x.ids() === "suena" && x.pausa);
      await dormir(300);
    };
    p.pedido = "jazz"; // por su chat
    await enviar({ dj: "false", voz: "false", pedido: "rock" });
    assert.equal(p.pedido, "jazz", "tocar un interruptor no pisa el encargo del otro");
    await enviar({ dj: "false", voz: "false", pedido: "rock" });
    assert.equal(p.pedido, "rock", "repetir el encargo sí lo pasa");
    await enviar({ dj: "false", voz: "false" });
    assert.equal(p.pedido, "", "vaciar la casilla lo quita");

    llega = { dj: "false", pedido: "pop" };
    x.pausa = 0;
    x.desde = Date.now() - 20_000;
    const van = x.miradas;
    await hasta(() => x.miradas > van + 2);
    artista = "";
    x.video = "Q360";
    await hasta(() => artista && x.ids() === "suena");
    await dormir(300);
    assert.equal(p.pedido, "", "sonando en el móvil, el encargo es del móvil");
  },

  async "la canción que el móvil pasa al PC sigue por donde iba, aunque el DJ esté ocupado"() {
    const avisos = [];
    let [enMovil, enPc, saltos] = [
      suena(["a", "b"], 0, 90_000),
      suena(["dj1", "dj2"], 0, 40_000),
      0,
    ];
    const e = mochy(48932, () => enMovil);
    let miradas = 0;
    const alPedir = (url) => {
      if (url === "/now") miradas++;
      // la primera vez aún está cargando y no hace caso
      if (url === "/control" && ++saltos === 2) enPc = suena(["a", "b"], 0, 90_000);
    };
    const p = { ...mochy(48933, () => enPc, alPedir), nombre: "PC", tipo: "desktop" };
    Object.assign(p, { puestas: ["dj1", "dj2"], pedidoNuevo: false });
    let preparando = false;
    const tandas = () => ((preparando = true), new Promise(() => {}));
    const m = cargar("atender,vigilarPasos,igualarAlMovil", { dir: carpeta(), avisos, tandas });
    m.atender([e, p], p);
    await hasta(() => miradas > 2);
    enPc = suena(["a", "b"], 0, 1_000);
    const dice = (que) => avisos.filter((l) => l.includes(que)).length;
    await hasta(() => dice("Música pasada"));
    assert.deepEqual([dice("Música pasada"), dice("Saltaste")], [1, 0], "pasarla no es saltarla");
    await hasta(() => preparando);
    assert.ok(preparando, "el DJ se queda preparando canciones");
    m.vigilarPasos([e, p], p);
    await hasta(() => dice("Sigue por"));
    assert.deepEqual([saltos, dice("Sigue por")], [2, 1], "insiste, y lo cuenta cuando es verdad");

    for (const [movil, pc] of [
      [enMovil, suena(["a"], 0, 89_500)], // ya va a la par
      [enMovil, suena(["b"], 0, 1_000)], // otra canción
    ]) {
      [enMovil, enPc] = [movil, pc];
      await m.igualarAlMovil([e, p], p, pc, null);
    }
    assert.equal(saltos, 2, "solo cuando el móvil se la está pasando");
  },

  async "en pausa, el PC se queda en pausa por donde iba el móvil, y solo si se la está pasando"() {
    const enMovil = { ...suena(["a", "b", "c"], 0, 90_000), playing: false };
    const recien = suena(["a", "b", "c"], 0, 1_000);
    const otra = suena(["x", "y"], 0, 50_000);
    let [enPc, ordenes] = [recien, []];
    const e = mochy(48934, () => enMovil);
    const p = mochy(
      48935,
      () => enPc,
      (url, j) => {
        if (url !== "/control") return;
        ordenes.push(j.action);
        // la primera vuelta aún está cargando y no hace caso
        if (ordenes.length > 2 && j.action === "pause") enPc = { ...enPc, playing: false };
        if (ordenes.length > 2 && j.action === "seek") enPc = { ...enPc, position: j.position };
      },
    );
    const { igualarAlMovil } = cargar("igualarAlMovil");
    const pasa = async (antes, pc = recien) => {
      [enPc, ordenes] = [pc, []];
      await igualarAlMovil([e, p], p, pc, antes);
      return ordenes.length;
    };
    assert.equal(await pasa(otra), 4, "insiste hasta que hace caso");
    assert.deepEqual([enPc.playing, enPc.position], [false, 90_000]);
    const enPausa = { ...recien, playing: false, position: 70_000 };
    assert.equal(await pasa(enPausa), 4, "el PC ya tenía esa cola, parada");

    const nada = {
      "recién arrancado, no sabe qué había antes": [null],
      "la reinicias tú en el PC": [suena(["a", "b", "c"], 0, 95_000)],
      "vuelves a ella desde la siguiente": [suena(["a", "b", "c"], 1, 5_000)],
      "llega sola desde la anterior": [
        suena(["z", "a", "b", "c"], 0),
        suena(["z", "a", "b", "c"], 1, 1_000),
      ],
      "la pones tú en el PC, con otra cola": [otra, suena(["a", "q"], 0, 1_000)],
      "la reanudas en el PC": [{ ...recien, playing: false }],
    };
    for (const [caso, datos] of Object.entries(nada)) assert.equal(await pasa(...datos), 0, caso);
  },

  async "un saludo desde casa recupera la dirección de casa, y el del PC, la voz"() {
    const m = cargar("escuchar,firmar,puedeOir", { puerto: 48985 });
    const [casa, fuera] = ["http://127.0.0.2:47999", "http://[fd7a::1]:47999"];
    const base = { yo: "d", clave: "k", modulo: true };
    const movil = { ...base, nombre: "M", movil: "m", tipo: "phone", urls: [fuera, casa] };
    const pc = { ...base, nombre: "P", movil: "p", tipo: "desktop", modulo: false, urls: [casa] };
    m.escuchar([movil, pc]);
    await dormir(200);
    assert.deepEqual([m.puedeOir(movil), m.puedeOir(pc)], [false, false]);
    for (const { movil: id } of [movil, pc]) {
      const [hora, nonce] = [Date.now(), `n-${id}`];
      const firma = m.firmar("k", "GET", "/hello", { port: "47999" }, hora, nonce, "");
      const estado = await new Promise((ok, mal) =>
        http
          .get(
            {
              host: "127.0.0.1",
              port: 48985,
              localAddress: "127.0.0.2",
              path: "/hello?port=47999",
              headers: { "x-mochy-auth": `v2 ${id} ${hora} ${nonce} ${firma}` },
            },
            (r) => ok(r.resume().statusCode),
          )
          .on("error", mal),
      );
      assert.equal(estado, 200);
    }
    assert.deepEqual(movil.urls, [casa, fuera]);
    assert.deepEqual([m.puedeOir(movil), m.puedeOir(pc)], [true, true]);
  },

  async "Claude se lanza en una carpeta que existe y su error no lleva los gustos"() {
    const cp = require("child_process");
    let carpetaUsada;
    const claude = (codigo, opciones = {}) => ({
      ...cp,
      execFile: (_, args, o, fin) => {
        carpetaUsada = o.cwd;
        return cp.execFile(process.execPath, ["-e", codigo, "--", ...args], opciones, fin);
      },
    });
    const error = (falso) => {
      const pedir = (q) => (q === "child_process" ? falso : require(q));
      const { preguntar } = cargar("preguntar", { pedir });
      return preguntar("MIS GUSTOS ".repeat(500)).then(
        () => "",
        (e) => e.message,
      );
    };
    const lenta = await error(claude("setTimeout(() => {}, 9000)", { timeout: 300 }));
    assert.equal(lenta, "Claude no contestó a tiempo");
    assert.ok(fs.existsSync(carpetaUsada), carpetaUsada);
    const muda = await error(claude("process.exit(1)"));
    assert.ok(muda && muda.length <= 300 && !muda.includes("MIS GUSTOS"), muda);
    assert.equal(await error(claude("console.error('sin saldo'); process.exit(1)")), "sin saldo");
  },

  async "la tanda cambia solo las canciones del DJ y las pone detrás de la que suena"() {
    const respuesta = ["U", "D", "T", "C", "S"].map((t) => `Canción: ${t} - Art`).join("\n");
    const claude = {
      ...require("child_process"),
      execFile: (_, __, ___, fin) => {
        setTimeout(() => fin(null, `Ánimo: feliz\nFrase: hola\n${respuesta}`));
        return { stdin: { end() {} } };
      },
    };
    const m = cargar("tanda,charlas", {
      pedir: (q) => (q === "child_process" ? claude : require(q)),
    });
    const x = mochyConCola(48978, ["suena", "dj1", "tuya1", "dj2", "tuya2"]);
    const puestas = new Set(["dj1", "dj2"]);
    const historia = { escuchadas: [], saltadas: [], animo: "" };
    const estado = { id: "suena", sonando: "suena", siguientes: [] };
    assert.ok(await m.tanda([x.enlace], x.enlace, estado, historia, puestas, "prueba"));
    assert.equal(x.ids(), "suena,yt-U,yt-D,yt-T,yt-C,tuya1,tuya2");
    assert.match(m.charlas.get(x.enlace).at(-1).texto, /^En la cola:\nU - .*\nD - /, "y lo cuenta");
    assert.ok(puestas.has("yt-U") && historia.animo === "feliz");
  },

  async "el MCP pone y quita justo lo pedido"() {
    const m = cargar("responderMcp");
    const x = mochyConCola(48979, ["suena", "b", "c", "d"]);
    const usar = async (name, args) => {
      const params = { name, arguments: { aparato: "M", ...args } };
      return m.responderMcp({ method: "tools/call", params }, [x.enlace]);
    };
    await usar("quitar", { indice: 2 });
    assert.equal(x.ids(), "suena,b,d");
    assert.ok((await usar("quitar", { indice: 0 })).isError, "la que suena no se quita");
    const r = await usar("poner", { canciones: ["Uno - Art", "Nada - Art"] });
    assert.deepEqual(JSON.parse(r.content[0].text).sinHallar, ["Nada - Art"]);
    await usar("poner", { canciones: ["Dos - Art"], cuando: "final" });
    assert.equal(x.ids(), "suena,yt-Uno,b,d,yt-Dos");
    await usar("poner", { canciones: ["Tres - Art"], cuando: "ahora" });
    assert.equal(x.cola[x.i].id, "yt-Tres");
    assert.ok(!JSON.parse(r.content[0].text).nota);
    Object.assign(x, { pausa: 1 });
    x.enlace.tipo = "phone";
    const enPausa = await usar("poner", { canciones: ["Seis - Art"] });
    assert.match(JSON.parse(enPausa.content[0].text).nota, /en pausa/);
    assert.ok(x.ids().endsWith("yt-Seis"));
  },

  async "la búsqueda no cuela a otro artista y avisa si YouTube la rechaza"() {
    const avisos = [];
    const m = cargar("elegir,buscar", { avisos });
    const da = (pedido, hallado) =>
      !!m.elegir([{ artists: [{ name: hallado }] }], { artista: pedido });
    for (const [a, b] of [
      ["Tyler, The Creator", "Bonnie Tyler"],
      ["Sia", "Siames"],
    ])
      assert.ok(!da(a, b), `${a} no es ${b}`);
    for (const [a, b] of [
      ["Beatles", "The Beatles"],
      ["Tom Petty", "Tom Petty and the Heartbreakers"],
      ["Simon & Garfunkel", "Simon & Garfunkel"],
      ["Rosalia", "ROSALÍA"],
    ])
      assert.ok(da(a, b), `${a} es ${b}`);
    await m.buscar({ titulo: "Bloqueo", artista: "Art" });
    assert.ok(
      avisos.some((l) => /429/.test(l)),
      "sin aviso",
    );
  },

  async "lo que acaba mientras prepara una tanda lenta no es un salto"() {
    let veces = 0;
    const cola = ["1", "2", "3", "4", "5"];
    let ahora = suena(cola, 0);
    const lenta = async () => {
      veces++;
      await dormir(300);
      ahora = suena(cola, 1); // la 1 terminó mientras tanto
      return true;
    };
    const avisos = [];
    const m = cargar("atender", { tandas: lenta, avisos });
    const e = mochy(48980, () => ahora);
    Object.assign(e, { puestas: [...cola], pedido: "rock", pedidoNuevo: true });
    m.atender([e], e);
    await dormir(900);
    assert.equal(veces, 1);
    assert.ok(!avisos.some((l) => /Saltaste/.test(l)), avisos.join());
  },

  async "sin el módulo, la voz no vuelve a cortar la música"() {
    const m = cargar("interrumpir,puedeOir");
    const x = mochyConCola(48981, ["suena", "b"]);
    Object.assign(x.enlace, { tipo: "phone", modulo: true });
    const voz = { ...cancion("voz"), duration: 0 };
    // position 1 y nunca avanza; con 0 la voz no ha empezado
    const mudo = http
      .createServer(async (q, r) => {
        let cuerpo = "";
        for await (const d of q) cuerpo += d;
        const real = await fetchReal(x.enlace.urls[0] + q.url, {
          method: q.method,
          ...(cuerpo && { body: cuerpo }),
        });
        const j = await real.json();
        r.end(JSON.stringify(j.song?.id === "voz" ? { ...j, position: 0 } : j));
      })
      .listen(48982);
    const e = { ...x.enlace, urls: ["http://127.0.0.1:48982"] };
    assert.ok(m.puedeOir(e));
    assert.equal(await m.interrumpir(e, voz, 1000), "no llegó a empezar");
    mudo.close();
    assert.ok(!m.puedeOir(e));
  },

  async "emparejar con el DJ en marcha se niega, y dos nombres iguales se distinguen"() {
    const ocupa = http.createServer().listen(48983);
    const { codigo, texto } = await lanzar(48983, null, "--emparejar", "127.0.0.1", "1234");
    ocupa.close();
    assert.deepEqual([codigo, /para antes el DJ/.test(texto)], [1, true], texto);
    const dos = ["Pixel", "Pixel", "Pixel 2"].map((nombre, i) => ({
      nombre,
      movil: `${i}`,
      clave: "k",
      urls: ["x"],
    }));
    const r = await lanzar(48984, dos, "--modulos", "1.2.3.4");
    assert.deepEqual(
      r.texto.match(/^[^:]+(?=: http:\/\/1\.2\.3\.4:48984\/)/gm),
      ["Pixel", "Pixel 2", "Pixel 2 2"],
      r.texto,
    );
  },

  async "cerrar Mochy a media canción no es saltarla"() {
    let veces = 0;
    const cola = ["1", "2", "3", "4"];
    let ahora = suena(cola, 0);
    const m = cargar("atender", { tandas: async () => ++veces });
    const e = mochy(48971, () => ahora);
    e.puestas = [...cola];
    m.atender([e], e);
    for (const i of [1, 2]) {
      await dormir(300);
      ahora = null;
      await dormir(300);
      ahora = suena(cola, i);
    }
    await dormir(300);
    // dos saltos falsos habrían pedido otra tanda; la que queda pendiente evita la normal
    assert.equal(veces, 0);
  },

  async "solo cambia la tanda con 2 saltos seguidos"() {
    let veces = 0;
    const cola = ["1", "2", "3", "4", "5", "6"];
    let ahora = suena(cola, 0);
    const m = cargar("atender", { tandas: async () => ++veces });
    const e = mochy(48972, () => ahora);
    e.puestas = [...cola];
    m.atender([e], e);
    await dormir(300);
    ahora = suena(cola, 1, 190_000); // salta la 1 y oye la 2 entera
    await dormir(300);
    ahora = suena(cola, 2);
    await dormir(300);
    ahora = suena(cola, 3); // salta la 3
    await dormir(300);
    assert.equal(veces, 0, "saltos sueltos");
    ahora = suena(cola, 4); // y la 4
    await dormir(300);
    assert.equal(veces, 1, "dos seguidos");
  },

  async "no presenta canciones que otra tanda ya quitó"() {
    const dir = carpeta();
    fs.mkdirSync(path.join(dir, "voz/supertonic"), { recursive: true });
    fs.writeFileSync(path.join(dir, "voz/supertonic/voice.bin"), "x");
    const fichero = path.join(dir, "voz-falsa.js");
    fs.writeFileSync(
      fichero,
      `const b = Buffer.alloc(1044); b.writeUInt32LE(1000, 28); require("fs").writeFileSync(process.argv[3], b);`,
    );
    const m = cargar("hablar,ocupados", { dir, fichero });
    let cola = ["s", "vieja"];
    let puesta = 0;
    const e = mochy(
      48973,
      () => ({ ...suena(cola, 0), playing: false }),
      (url) => url === "/next" && puesta++,
    );
    e.tipo = "desktop";
    m.ocupados.add(e.movil);
    setTimeout(() => {
      cola = ["s", "nueva"];
      m.ocupados.delete(e.movil);
    }, 4500);
    await m.hablar([e], e, "Ahora, la vieja", ["vieja"], new Set(["vieja"]));
    assert.equal(puesta, 0, "se calla");
    assert.ok(!m.ocupados.has(e.movil), "y suelta el turno");
    await m.hablar([e], e, "Ahora, la nueva", ["nueva"], new Set(["nueva"]));
    assert.equal(puesta, 1, "si sigue en la cola, habla");
  },

  async "la voz del DJ no cuenta como canción escuchada en el móvil"() {
    const m = cargar("leerGustos,idVoz");
    const voz = m.idVoz({ tipo: "phone", clave: "k" }, 1);
    const fichero = path.join(carpeta(), "b.db");
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(fichero);
    const t = Date.now() - new Date().getTimezoneOffset() * 60_000 - 60_000;
    db.exec(`CREATE TABLE song(id, title, duration, liked, likedDate); CREATE TABLE artist(id, name);
      CREATE TABLE song_artist_map(songId, artistId, position); CREATE TABLE event(songId, timestamp, playTime);
      CREATE TABLE playlist(id, name, bookmarkedAt, lastUpdateTime); CREATE TABLE playlist_song_map(songId, playlistId);
      INSERT INTO song VALUES ('1','Cortada',100,0,0),('${voz}','DJ Claude',10,0,0);
      INSERT INTO event VALUES ('1',${t},45000),('${voz}',${t + 1},9000),('1',${t + 2},50000);`);
    db.close();
    const g = m.leerGustos(fichero);
    assert.deepEqual(
      [g.ultimas.map((x) => x.id), g.aMedias, g.masEscuchadas],
      [["1"], [], ["Cortada - "]],
    );
  },

  async "una descarga cortada cierra el archivo, y el MCP pide la clave"() {
    const dir = carpeta();
    const m = cargar("escuchar,rutaModulo,idVoz,nombreVoz,llaveMcp", { puerto: 48974, dir });
    const e = { nombre: "M", movil: "m", yo: "d", clave: "k", tipo: "phone", urls: ["x"] };
    const id = m.nombreVoz(m.idVoz(e, 1));
    fs.mkdirSync(path.join(dir, "voz/audios"), { recursive: true });
    fs.writeFileSync(path.join(dir, `voz/audios/${id}.wav`), Buffer.alloc(20e6));
    const abiertos = [];
    const original = fs.createReadStream;
    fs.createReadStream = (...x) => {
      abiertos.push(original(...x));
      return abiertos.at(-1);
    };
    m.escuchar([e]);
    await dormir(200);
    const base = "http://127.0.0.1:48974";
    await new Promise((ok) => {
      const q = http.get(`${base}${m.rutaModulo(e)}/voz/${id}.wav`, (r) =>
        r.once("data", () => ok(q.destroy())),
      );
    });
    await dormir(500);
    assert.deepEqual(
      abiertos.map((s) => s.destroyed),
      [true],
    );

    const mcp = (clave, name, args) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: { authorization: `Bearer ${clave}` },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
    assert.equal((await mcp("mala", "estado", {})).status, 401);
    const decir = async () =>
      (await (await mcp(m.llaveMcp(e), "decir", { aparato: "M", frase: "hola" })).json()).result;
    let r = await decir();
    assert.ok(r.isError && /voz instalada/.test(r.content[0].text), "sin voz lo dice");
    fs.mkdirSync(path.join(dir, "voz/supertonic"));
    fs.writeFileSync(path.join(dir, "voz/supertonic/voice.bin"), "x");
    r = await decir();
    assert.ok(r.isError && /falta el módulo/.test(r.content[0].text), "sin módulo también");
  },

  async "con el puerto ocupado, se para"() {
    const ocupa = http.createServer().listen(48975);
    const { codigo, texto } = await lanzar(48975, [
      { nombre: "M", movil: "m", yo: "d", clave: "k", tipo: "phone", urls: ["http://127.0.0.1:9"] },
    ]);
    ocupa.close();
    assert.equal(codigo, 1, texto);
  },

  async "una orden desconocida o sin emparejar se explica"() {
    const [mala, mcp, sinIp] = await Promise.all([
      lanzar(48976, [{ nombre: "M", movil: "m", clave: "k", urls: ["x"] }], "--emparejr"),
      lanzar(48977, null, "--mcp", "1.2.3.4"),
      lanzar(48977, [{ nombre: "M", movil: "m", clave: "k", urls: ["x"] }], "--mcp"),
    ]);
    assert.deepEqual([mala.codigo, /no conozco/.test(mala.texto)], [1, true], mala.texto);
    assert.deepEqual([mcp.codigo, /sin emparejar/.test(mcp.texto)], [1, true], mcp.texto);
    assert.deepEqual([sinIp.codigo, /falta la IP/.test(sinIp.texto)], [1, true], sinIp.texto);
  },
};

Promise.all(
  Object.entries(casos).map(([nombre, caso]) =>
    caso().then(
      () => true,
      (e) => console.log("FALLA", nombre, "-", e.message.split("\n")[0]),
    ),
  ),
).then((r) => {
  if (r.every(Boolean)) console.log("ARREGLOS BIEN");
  process.exit(r.every(Boolean) ? 0 : 1);
});
