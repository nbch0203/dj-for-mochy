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

## Ponerlo en marcha

1. Crea un archivo `.env` junto a `dj.js`. El token lo da `claude setup-token`:

   ```
   CLAUDE_CODE_OAUTH_TOKEN=tu-token
   ```

2. En Mochy, abre la integración de dispositivos para que muestre su código. Con el DJ parado, empareja cada aparato:

   ```
   node dj.js --emparejar IP-DE-MOCHY CODIGO
   ```

3. Arráncalo:

   ```
   set -a; . ./.env; set +a; node dj.js
   ```

## Añadir el módulo en el móvil

Da los interruptores y es la única forma de que la voz suene en el móvil.

1. En Mochy: **Ajustes → Seguridad y privacidad → Permitir HTTP**, encendido. Permite conexiones sin cifrar dentro de tu red.
2. Saca el enlace de tu móvil: `node dj.js --modulos IP-DEL-DJ`
3. En Mochy: **Ajustes → Módulos → Añadir módulos → Agregar por enlace**. Pégalo, añádelo y pulsa **Habilitar**.

El enlace lleva una clave: no lo compartas. Si vuelves a emparejar el móvil, cambia y hay que añadirlo de nuevo.

## Voz (opcional)

Sin la carpeta `voz/`, el DJ pone canciones pero no habla. Para que hable:

1. `npm install --prefix voz sherpa-onnx@1.13.8`
2. Descarga el modelo Supertonic 3 int8 de los `tts-models` de [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) y deja
   sus archivos en `voz/supertonic/`.

En un móvil antiguo tarda casi dos minutos en preparar cada frase. En `muestras-voz/` puedes oír cómo suena.

## Manejarlo desde Claude

`node dj.js --mcp IP-DEL-DJ` muestra cómo conectarlo. Ese comando también lleva una clave.

## Límites

- Fuera de casa necesita Tailscale en los dos aparatos y la dirección IPv6 (`--emparejar IP CODIGO IPV6`). El móvil recibe
  canciones, pero no voz.
- Si YouTube limita las búsquedas de tu conexión, el DJ no encuentra canciones y lo reintenta cada vez más espaciado.

## Pruebas

```
node dj.js --test
for p in corte modulo olvidar saludo; do node pruebas/$p.js dj.js; done
node pruebas/fallos.js dj.js nuevo
```

## No subas nunca

`.env` y `enlace.json`: contienen tus claves. Ya están en `.gitignore`.
