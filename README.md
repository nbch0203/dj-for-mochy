# DJ for Mochy

Un DJ personal para [Mochy Music](https://github.com/realidkroo/mochy-music), al estilo del DJ de Spotify. Mira lo que
escuchas, detecta tu ánimo, añade canciones a la cola y, si quieres, te habla entre ellas.

Funciona con la **Mochy oficial**, sin modificarla: se empareja como un ordenador más. Es un proyecto aparte y no oficial;
Mochy Music es de realidkroo.

## Qué hace

- Cuando no quedan canciones suyas en la cola, o te saltas 2 seguidas del DJ, pide a Claude otras y añade 4.
- Aprende de tu biblioteca: favoritas, playlists y lo que escuchas o saltas.
- Atiende a varios Mochy a la vez (móvil y PC), cada uno con su propia cola y ánimo.
- Dentro de Mochy tienes interruptores (DJ, voz, cortar canciones) y la casilla "Pídele algo al DJ".
- Mientras no suena música no gasta nada de Claude.

## Qué necesitas

- Un aparato siempre encendido en la misma red que Mochy, con Node.js 22.13 o posterior.
- El programa `claude` (Claude Code) instalado en ese aparato y una suscripción de Claude.

Con Docker no instalas nada de eso a mano: solo hace falta la suscripción.

## Montarlo todo con Docker

`compose.yaml` trae el entorno entero: Node, Claude Code, la voz con su modelo, el módulo de Mochy y el MCP. Es para
Linux, y no en un equipo donde uses Mochy: los dos quieren el puerto 47801.

1. Baja el proyecto y crea su `.env` con el token que da `claude setup-token` (vale hacerlo en otro equipo):

   ```
   git clone https://github.com/nbch0203/dj-for-mochy.git
   cd dj-for-mochy
   echo 'CLAUDE_CODE_OAUTH_TOKEN=tu-token' > .env
   echo 'TZ=Europe/Madrid' >> .env
   docker compose build
   ```

   `TZ` es tu zona horaria: con otra, el DJ se equivoca al calcular qué escuchaste hace poco.

2. En Mochy, abre la integración de dispositivos para que muestre su código y empareja cada aparato:

   ```
   docker compose run --rm dj node dj.js --emparejar IP-DE-MOCHY CODIGO
   ```

3. Arráncalo. Volverá solo si se cae o se reinicia el equipo:

   ```
   docker compose up -d
   docker compose logs -f
   ```

4. Saca el enlace de la extensión y ponla en Mochy como se explica en [Añadir el módulo](#añadir-el-módulo-en-mochy):

   ```
   docker compose exec dj node dj.js --modulos IP-DEL-DJ
   ```

5. Conecta el MCP como se explica en [Manejarlo desde Claude](#manejarlo-desde-claude-mcp).

El contenedor escribe `enlace.json` como usuario 1000, el primero que crea Linux: la carpeta tiene que ser suya. Para
emparejar otro aparato más adelante, antes `docker compose stop` y después `docker compose up -d`.

**Si ya tienes el DJ en otro aparato**, para aquel, copia su `.env` y su `enlace.json` a esta carpeta y salta el paso 2. Como
cambia la IP del DJ, repite los pasos 4 y 5, quitando antes el MCP anterior con `claude mcp remove --scope user mochy-dj`.

## Ponerlo en marcha a mano

1. Crea un archivo `.env` junto a `dj.js`. El token lo da `claude setup-token`:

   ```
   CLAUDE_CODE_OAUTH_TOKEN=tu-token
   ```

   Si `date` no da tu hora en ese aparato, como suele pasar en udocker, añade también tu zona: `TZ=Europe/Madrid`.

2. En Mochy, abre la integración de dispositivos para que muestre su código. Con el DJ parado, empareja cada aparato:

   ```
   node dj.js --emparejar IP-DE-MOCHY CODIGO
   ```

3. Arráncalo:

   ```
   node --env-file=.env dj.js
   ```

## Dejarlo como servicio sin Docker

Un solo servicio lo levanta todo: el DJ, el módulo, la voz y el MCP. Empareja antes y para el que hayas arrancado a mano,
para que no haya dos a la vez.

`servicio.sh` lo reinicia si se cae. Vale para Termux, udocker o cualquier Linux:

```
nohup sh servicio.sh >> dj.log 2>&1 &
```

- Ver qué hace: `tail -f dj.log`
- Pararlo: `pkill -f servicio.sh`

Para que arranque con el aparato, pon esa misma orden en lo que ejecute al encenderse (en Termux, la app Termux:Boot).

## Añadir el módulo en Mochy

Da los interruptores y es la única forma de que la voz suene en el móvil.

1. En Mochy: **Ajustes → Seguridad y privacidad → Permitir HTTP**, encendido. Permite conexiones sin cifrar dentro de tu red.
2. Saca el enlace de tu aparato: `node dj.js --modulos IP-DEL-DJ`
3. En Mochy: **Ajustes → Módulos → Añadir módulos → Agregar por enlace**. Pégalo, añádelo y pulsa **Habilitar**.

En el PC se añade igual. Ahí el encargo se envía con Enter, y la letra de la siguiente canción confirma que el DJ lo ha
recibido.

El enlace lleva una clave: no lo compartas. Si vuelves a emparejar el móvil, cambia y hay que añadirlo de nuevo.

En el móvil, además, aparece una pestaña **DJ** en la barra de abajo: un chat con sugerencias y, debajo, los interruptores.
También está en el menú **•••** del reproductor, en **Pedir algo al DJ**. Los cambios salen al pulsar **Enviar**: en
unos segundos, el DJ pone un aviso corto titulado «Recibido» y vuelve a tu canción por donde iba. Si no aparece, pon una
canción y púlsalo otra vez. En pausa también llega, pero no prepara canciones hasta que des al play. Para avisar al DJ, Enviar pone un momento la
calidad de vídeo de Mochy en 360p y él la devuelve a como estaba; por eso no puedes dejarla fija en 360p.

Si el móvil está en pausa y la música sale por otro aparato, por ejemplo porque lo controlas desde el móvil, el encargo va a ese
aparato y el aviso dice «Sonará en…». Los interruptores siguen siendo los del móvil: si solo cambias uno, el otro aparato
sigue con su encargo. Si vacías la casilla, se lo quitas.

Si pasas al PC lo que suena en el móvil, el Mochy del PC empieza la canción de cero; el DJ la lleva en unos segundos al
minuto por el que ibas. Si el móvil estaba en pausa, el PC también se queda en pausa ahí: dale al play para seguir.

Si añadiste el módulo antes de que existiera la pestaña, o si Enviar te adelanta la canción, pulsa **Buscar actualizaciones**
en su página de Mochy.

Para que además salte un cartel arriba con lo que has pedido, enciende en Mochy **Ajustes > Experimental > Mostrar de dónde
se reproducen las canciones**. Con eso, Mochy también dirá de dónde suena cada canción.

## El mini chat

Para encargarle cosas al DJ al momento, con respuesta.

**En el PC** es un botón abajo a la derecha de Mochy que despliega el chat. Mochy no deja que un módulo dibuje sobre él, así
que lo pone un programita aparte, `DJ-boton.exe`, que tiene que estar abierto. Aparece solo al añadir el módulo del DJ y se va
al apagarlo o quitarlo. Se compila una vez, en PowerShell, con lo que Windows ya trae:

```
$f = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
& "$f\csc.exe" /codepage:65001 /target:winexe /lib:"$f\WPF" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll /r:UIAutomationTypes.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll /out:DJ-boton.exe boton-pc.cs
```

Para que esté siempre, pon un acceso directo a `DJ-boton.exe` en la carpeta que abre `shell:startup`.

**En el móvil**, o en cualquier navegador, el mismo chat es una página: saca su enlace con `node dj.js --chat IP-DEL-DJ`, ábrelo y
elige **Añadir a pantalla de inicio**. El enlace también lleva clave.

## Voz (opcional)

Con Docker ya viene puesta. A mano, sin la carpeta `voz/` el DJ pone canciones pero no habla. Para que hable:

1. `npm install --prefix voz sherpa-onnx@1.13.8`
2. El modelo Supertonic 3 int8 de [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (unos 130 MB):

   ```
   mkdir -p voz/supertonic
   curl -fL https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2 | tar -xj --strip-components=1 -C voz/supertonic
   ```

En un móvil antiguo tarda casi dos minutos en preparar cada frase. En `muestras-voz/` puedes oír cómo suena.

## Manejarlo desde Claude (MCP)

Con el DJ en marcha, el MCP ya está funcionando en `http://IP-DEL-DJ:47801/mcp`. Solo hay que conectar Claude Code:

1. En el aparato del DJ, pide el comando ya relleno con tu clave:

   ```
   docker compose exec dj node dj.js --mcp IP-DEL-DJ   # con Docker
   node dj.js --mcp IP-DEL-DJ                          # sin Docker
   ```

2. Pégalo en el equipo donde usas Claude Code, añadiendo `--scope user` al final para tenerlo en todos tus proyectos:

   ```
   claude mcp add --transport http mochy-dj http://IP-DEL-DJ:47801/mcp --header "Authorization: Bearer CLAVE" --scope user
   ```

3. Comprueba que sale conectado con `claude mcp list` y abre una sesión nueva de Claude.

Ya puedes pedirle "¿qué suena en el móvil?", "pon algo para estudiar" o "quita la siguiente". Puede ver qué suena y tus
gustos, poner y quitar canciones, manejar la reproducción, encargarle un estilo al DJ y hacerle decir una frase.

**Con otra IA:** sirve cualquiera que admita MCP por HTTP con cabeceras. Dale la dirección `http://IP-DEL-DJ:47801/mcp` y la
cabecera `Authorization: Bearer CLAVE`, los dos del comando del paso 1. Al conectarse recibe un resumen de cómo está
separado todo. Si la tuya no lo tiene en cuenta, pégale [AGENTS.md](AGENTS.md), que da el contexto completo.

- **No conecta:** el equipo tiene que estar en la misma red que el DJ, y el puerto 47801 abierto en el cortafuegos del DJ.
- **Error 401:** la clave ya no vale, porque cambia al volver a emparejar. Bórralo con `claude mcp remove --scope user mochy-dj`
  y repite los pasos.
- La web y la app móvil de Claude no lo alcanzan: el DJ solo se ve dentro de tu red.

El comando lleva una clave: no lo compartas.

## Límites

- Fuera de casa necesita Tailscale en los dos aparatos y la dirección IPv6 (`--emparejar IP CODIGO IPV6`). El móvil recibe
  canciones, pero no voz.
- Si YouTube limita las búsquedas de tu conexión, el DJ no encuentra canciones y lo reintenta cada vez más espaciado.

## Pruebas

```
node dj.js --test
for p in corte modulo olvidar saludo fallos arreglos; do node pruebas/$p.js dj.js || echo "FALLA $p"; done
```

## No subas nunca

`.env` y `enlace.json`: contienen tus claves. Ya están en `.gitignore`.
