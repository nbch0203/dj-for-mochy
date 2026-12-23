// Orquestador del DJ de Mochy (corre en el contenedor udocker "mochy-dj").
// Cada 5 s mira el estado de Mochy sin gastar Claude. Llama a `claude -p` con tu suscripción
// cuando ya no quedan canciones suyas por sonar, cuando cambias el ánimo o cuando saltas 2 de las suyas.
// Claude detecta tu ánimo por el tipo de canciones que escuchas enteras y las que saltas, recibe tus gustos
// (favoritas, más escuchadas, playlists) y pone 4 canciones
// justo después de la que suena (reemplazando las suyas pendientes), por delante de la radio de Mochy.
// Variables (.env): CLAUDE_CODE_OAUTH_TOKEN, MOCHY_URL (http://IP-del-movil:47804/mcp), MOCHY_TOKEN, DJ_MODEL (opcional)
const { execFile } = require("child_process");
const fs = require("fs");

const URL_MCP = process.env.MOCHY_URL;
const TOKEN = process.env.MOCHY_TOKEN;
const MODEL = process.env.DJ_MODEL || "haiku";
const CADA_MS = 5_000;
const PAUSA_TRAS_TANDA_MS = 30_000;
const PAUSA_MAXIMA_MS = 30 * 60_000;
const SALTOS_PARA_CAMBIAR = 2;

// tras cada tanda fallida espera el doble (30 s, 1 min, 2 min…) hasta 30 min, para no gastar en bucle
function espera(fallos) {
  return Math.min(PAUSA_TRAS_TANDA_MS * 2 ** (fallos || 0), PAUSA_MAXIMA_MS);
}

// la misma canción en el mismo punto que hace 5 s: está en pausa (o aún no sabemos si suena)
function enPausa(previo, estado) {
  return !previo || (previo.sonando === estado.sonando && previo.posicionMs === estado.posicionMs);
}

function decidir(estado, ultimo, ahora, previo) {
  if (!estado || enPausa(previo, estado)) return false;
  if (ahora - ultimo.cuando < espera(ultimo.fallos)) return false;
  // "pendientes" cuenta solo canciones del DJ; al llegar a 0 suena la última suya y hay toda una canción de margen
  const cambioAnimo = ultimo.animo !== undefined && estado.animo !== ultimo.animo;
  return estado.pendientes === 0 || cambioAnimo || ultimo.saltosDj >= SALTOS_PARA_CAMBIAR;
}

// cambió la canción: si fue antes del 60 % de la anterior la saltaste, si no la escuchaste (señal de ánimo)
function cambio(previo, estado) {
  if (!previo?.sonando || !estado || estado.sonando === previo.sonando) return null;
  const saltada = previo.duracionMs > 0 && previo.posicionMs < 0.6 * previo.duracionMs;
  return { cancion: previo.sonando, dj: previo.sonandoDj, saltada };
}

// la línea "Ánimo: ..." de la respuesta de Claude
function leerAnimo(texto) {
  return /^\s*[ÁA]nimo:\s*(.+)$/im.exec(texto || "")?.[1].trim() || "";
}

// guarda las 10 últimas
function recordar(lista, cancion) {
  lista.push(cancion);
  if (lista.length > 10) lista.shift();
}

async function herramienta(nombre) {
  try {
    const r = await fetch(URL_MCP, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + TOKEN },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: {} } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null; // 403 = DJ apagado en Mochy, 401 = token mal
    const m = await r.json();
    if (m.result?.isError) return null; // Mochy no está reproduciendo
    return JSON.parse(m.result.content[0].text);
  } catch {
    return null; // móvil fuera de alcance
  }
}

async function tanda(estado, historia) {
  const gustos = await herramienta("gustos");
  const prompt = `Eres el DJ personal del oyente, como el DJ de Spotify.
Estado actual de su Mochy (JSON): ${JSON.stringify(estado)}
Sus gustos (JSON): ${JSON.stringify(gustos)}
Canciones que escuchó enteras hace poco: ${JSON.stringify(historia.escuchadas)}
Canciones que saltó hace poco (no le gustaron o no eran el momento, evita lo parecido): ${JSON.stringify(historia.saltadas)}
Ánimo que detectaste en la tanda anterior: ${JSON.stringify(historia.animoDetectado)}
Hora local: ${new Date().toLocaleString("es-ES")}.
Paso 1, el ánimo: si "animo" no está vacío, ese manda. Si está vacío, detéctalo por el tipo de canciones que escucha ahora: lo que suena y las que escuchó enteras pesan más que sus gustos generales. Fíjate en género, energía, tempo y el tono de las letras (triste, romántico, fiestero, tranquilo, rabioso…). Las saltadas dicen lo que no quiere. Si lo reciente encaja con el ánimo anterior, mantenlo; si cambió, síguelo.
Paso 2, las canciones: elige 4 que encajen con ese ánimo y sigan bien a lo que suena, mezclando sus favoritas, más escuchadas y playlists con descubrimientos parecidos. No repitas canciones que ya suenan o están en cola. Usa la herramienta buscar y luego encolar con los ids.
Responde exactamente en dos líneas: la primera "Ánimo: " y el ánimo en 2 a 5 palabras; la segunda, una sola frase de locutor.`;
  const args = ["-p", prompt, "--model", MODEL, "--mcp-config", "/tmp/mochy-mcp.json", "--strict-mcp-config",
    "--allowedTools", "mcp__mochy__estado", "mcp__mochy__buscar", "mcp__mochy__encolar", "--max-turns", "12"];
  return new Promise((ok) => execFile("claude", args, { cwd: "/tmp", timeout: 180_000 }, (err, out, errOut) => {
    console.log(new Date().toISOString(), err ? "ERROR: " + (errOut || err.message).trim() : "DJ: " + out.trim());
    const animo = leerAnimo(out);
    if (!err && animo) historia.animoDetectado = animo;
    ok(!err);
  }));
}

async function main() {
  for (const v of ["CLAUDE_CODE_OAUTH_TOKEN", "MOCHY_URL", "MOCHY_TOKEN"]) if (!process.env[v]) throw new Error("falta " + v + " en .env");
  fs.writeFileSync("/tmp/mochy-mcp.json", JSON.stringify({
    mcpServers: { mochy: { type: "http", url: URL_MCP, headers: { Authorization: "Bearer " + TOKEN } } },
  }), { mode: 0o600 });
  console.log(new Date().toISOString(), "DJ escuchando a", URL_MCP, "con", MODEL);
  const ultimo = { cuando: 0, animo: undefined, saltosDj: 0, fallos: 0 };
  const historia = { escuchadas: [], saltadas: [], animoDetectado: "" };
  let previo = null;
  for (;;) {
    const estado = await herramienta("estado");
    const c = cambio(previo, estado);
    if (c?.saltada) {
      recordar(historia.saltadas, c.cancion);
      if (c.dj) ultimo.saltosDj++;
      console.log(new Date().toISOString(), "Saltaste:", c.cancion, c.dj ? "(del DJ)" : "");
    } else if (c) {
      recordar(historia.escuchadas, c.cancion);
    }
    if (decidir(estado, ultimo, Date.now(), previo)) {
      ultimo.cuando = Date.now();
      ultimo.saltosDj = 0;
      const sinError = await tanda(estado, historia);
      // fallida si Claude dio error o terminó sin dejar ninguna canción suya en cola
      const despues = await herramienta("estado");
      if (sinError && despues?.pendientes > 0) {
        ultimo.fallos = 0;
      } else {
        ultimo.fallos++;
        console.log(new Date().toISOString(), "Tanda fallida; la próxima en", espera(ultimo.fallos) / 1000, "s como pronto");
      }
    }
    if (estado) { ultimo.animo = estado.animo; previo = estado; }
    await new Promise((r) => setTimeout(r, CADA_MS));
  }
}

if (process.argv[2] === "--test") {
  const assert = require("assert");
  const viejo = { cuando: 0, animo: "", saltosDj: 0, fallos: 0 };
  const suena = { sonando: "X", posicionMs: 1_000 }; // hace 5 s sonaba otra cosa: no está en pausa
  const quieto = { sonando: "X", posicionMs: 1_000, pendientes: 0, animo: "" };
  assert.equal(decidir(quieto, viejo, 1e9, { ...quieto }), false, "en pausa: no gasta");
  assert.equal(decidir(quieto, viejo, 1e9, null), false, "primera consulta: aún no sabe si suena");
  assert.equal(decidir({ pendientes: 0, animo: "" }, { ...viejo, cuando: 1e9 - 45_000, fallos: 1 }, 1e9, suena), false, "tras 1 fallo espera 1 min");
  assert.equal(decidir({ pendientes: 0, animo: "" }, { ...viejo, cuando: 1e9 - 61_000, fallos: 1 }, 1e9, suena), true, "pasado 1 min reintenta");
  assert.equal(espera(20), 30 * 60_000, "nunca más de 30 min");
  assert.equal(decidir(null, viejo, 1e9, suena), false, "sin Mochy no hace nada");
  assert.equal(decidir({ pendientes: 0, animo: "" }, viejo, 1e9, suena), true, "no quedan canciones del DJ");
  assert.equal(decidir({ pendientes: 1, animo: "" }, viejo, 1e9, suena), false, "aún queda una del DJ");
  assert.equal(decidir({ pendientes: 5, animo: "fiesta" }, viejo, 1e9, suena), true, "cambió el ánimo");
  assert.equal(decidir({ pendientes: 3, animo: "fiesta" }, { cuando: 0, animo: undefined, saltosDj: 0 }, 1e9, suena), false, "al arrancar no cuenta como cambio de ánimo");
  assert.equal(decidir({ pendientes: 0, animo: "" }, { cuando: 1e9 - 1000, animo: "", saltosDj: 0 }, 1e9, suena), false, "pausa tras tanda");
  assert.equal(decidir({ pendientes: 3, animo: "" }, { cuando: 0, animo: "", saltosDj: 2 }, 1e9, suena), true, "saltó 2 del DJ");
  const a = { sonando: "A", sonandoDj: true, posicionMs: 20_000, duracionMs: 200_000 };
  assert.deepEqual(cambio(a, { sonando: "B" }), { cancion: "A", dj: true, saltada: true }, "cambió pronto: salto");
  assert.equal(cambio({ ...a, posicionMs: 190_000 }, { sonando: "B" }).saltada, false, "terminó casi entera: escuchada");
  assert.equal(cambio(a, { sonando: "A" }), null, "misma canción: nada");
  assert.equal(cambio(a, null), null, "sin estado: nada");
  assert.equal(leerAnimo("Ánimo: melancólico nocturno\nTe dejo esto…"), "melancólico nocturno", "lee el ánimo");
  assert.equal(leerAnimo("animo: fiesta"), "fiesta", "sin tilde ni mayúscula");
  assert.equal(leerAnimo("Solo una frase"), "", "sin línea de ánimo");
  const l = []; for (let i = 0; i < 12; i++) recordar(l, i);
  assert.deepEqual(l, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], "guarda solo las 10 últimas");
  console.log("ok");
} else {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
