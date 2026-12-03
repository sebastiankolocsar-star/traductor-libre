# 🌍 Traductor Libre

Traductor de voz gratuito para conversar cara a cara en 36 idiomas. Sin registro, sin anuncios, sin pagos.

## Cómo funciona
- **Conversación manos libres** (botón de los dos bocadillos): se activa una vez y la app escucha sola. En las primeras frases aprende el tono de voz de cada persona; después sabe quién habla aunque una misma persona diga varias frases seguidas, y cambia de idioma sola (funciona mejor si las voces se distinguen: hombre/mujer, adulto/niño; si se equivoca, toca tu lado). Las risas («jajaja») y ruidos no se traducen. Da la frase por terminada tras una pausa (0,8 s por defecto, ajustable) y espera más si la frase queda a medias («y…», «porque…»).
- **Saber quién habla por el idioma 🧠** (activado por defecto, en Ajustes): en manos libres la app escucha a los dos a la vez con Whisper (reconocimiento de voz de código abierto que funciona dentro del móvil). Al terminar cada frase sabe qué idioma se habló y, por tanto, quién habla: sin turnos, sin perder palabras y aunque las voces se parezcan. Se descarga una vez (unos 80–150 MB, mejor con wifi); mientras tanto funciona el dictado normal. Pensado para móviles recientes. En Ajustes puedes elegir el reconocimiento **Rápido** (2–3 veces más veloz, ~40 MB, algo menos exacto) o **Preciso**. En iPhone/iPad, que dejan poca memoria a cada página, usa el modo Rápido de forma más ligera; si aun así la página se cerrase al cargarlo, la app lo detecta y vuelve al dictado normal. Bajo cada traducción se ve cuánto tardó: 🧠 reconocer la voz y el total desde que la persona dejó de hablar.
- **Con auriculares compartidos** la app sigue escuchando mientras suena la traducción, así que se puede hablar sin esperar.
- **Cara a cara**: pon el móvil en la mesa. Tú hablas abajo y la otra persona lee arriba (el panel de arriba está girado hacia ella). Cada uno tiene su micrófono.
- **Dictado y voz**: usa el reconocimiento y la síntesis de voz que ya trae el navegador (Chrome, Edge, Safari).
- **Traducción rápida**:
  - ⚡ **En el dispositivo** (Chrome 138+ en ordenador): usa el traductor integrado del navegador. Es instantáneo y funciona sin internet. La primera vez descarga cada idioma.
  - **En línea** (resto de navegadores): API gratuita de MyMemory, sin clave. Límite aproximado de 5.000 caracteres al día por usuario.
  - **Traducción en vivo** mientras hablas, memoria de frases ya traducidas y peticiones en paralelo.
- **Auriculares compartidos 🎧** (como Air Translator): un par de auriculares para dos personas, cada una con un auricular. Cada persona oye solo la traducción a su idioma por su lado (izquierdo o derecho). La voz se genera en el móvil con **Piper** (código abierto). Cada voz se descarga una vez (20–60 MB, mejor con WiFi) y después funciona sin internet. Idiomas con voz por auricular: es, en, fr, de, it, pt, nl, ca, ru, uk, pl, ro, el, tr, ar, fa, zh, vi, sw, sv, da, no, fi, cs y hu. El resto suena por ambos lados.
  - Consejo: usa el micrófono del móvil, no el de los auriculares. Cuando un auricular Bluetooth usa su micrófono, pasa a "modo llamada", que es mono, y entonces ambos lados oyen lo mismo.
- **Voz parecida a quien habla**: mide el tono de la voz al hablar y la clasifica como masculina (menos de 160 Hz), femenina (160–255 Hz) o infantil (más de 255 Hz). Luego responde con una voz del mismo sexo y un tono parecido. El botón 👨/👩/🧒 junto a cada idioma permite corregirlo a mano. Nota: las voces disponibles dependen del móvil; en Android muchas voces no indican su sexo y entonces solo se ajusta el tono.
- **Ajustes**: voz automática, velocidad de la voz, tamaño del texto, tema claro/oscuro y pantalla siempre encendida.
- **Historial** guardado solo en el propio móvil. Se puede instalar como app ("Añadir a pantalla de inicio").

## Modelo híbrido: gratis para todos + intérprete con IA opcional
- **Gratis (por defecto):** traductor automático (en el dispositivo o MyMemory). Sin cuentas ni pagos.
- **✨ Intérprete con IA con clave propia:** en Ajustes, cualquiera puede pegar su clave de API de Anthropic (se crea en https://console.anthropic.com; es un servicio de pago por uso, **distinto de la suscripción de claude.ai**). La clave se guarda solo en su dispositivo y va directa a Anthropic. Cada persona paga lo suyo.
- **✨ Para todos, pagado por ti (opcional, más adelante):** con el servidor de abajo.

La app usa este orden: clave propia → tu servidor (si lo configuras) → traductor gratuito.

## Servidor del intérprete (opcional, lo pagas tú)
La carpeta `servidor/` es un pequeño servidor para Cloudflare Workers (plan gratuito). Guarda tu clave de Anthropic y pide a **Claude** que *interprete* cada frase:
- Tiene en cuenta toda la conversación (pronombres, nombres, de qué se habla).
- Mantiene el tono (formal, cariñoso, bromas, enfado) y usa expresiones naturales del otro idioma.
- Corrige los errores del dictado y concuerda el género según la voz detectada ("estoy cansada").
- La vista previa mientras se habla sigue usando el traductor gratuito; la IA solo traduce la frase final.
- Si el servidor no responde, la app usa el traductor gratuito automáticamente.

**Puesta en marcha (una vez):**
1. Crea una clave en https://console.anthropic.com → API Keys y, **muy importante**, pon un **límite de gasto mensual** en Settings → Limits.
2. Crea una cuenta gratuita en https://dash.cloudflare.com.
3. En `servidor/wrangler.toml` cambia `ALLOWED_ORIGINS` por la dirección de tu web (por ejemplo `https://tu-usuario.github.io`).
4. En una terminal, dentro de `servidor/`:
   ```bash
   npm install
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY     # pega tu clave cuando la pida
   npx wrangler deploy
   ```
5. Copia la dirección que te da (`https://traductor-libre.TU-CUENTA.workers.dev`) en `index.html`, en la línea `const AI_ENDPOINT = ...`.

**Coste:** el modelo por defecto es `claude-opus-5-5` (la mejor calidad), con esfuerzo `low` para que sea rápido. Puedes cambiar a `claude-haiku-5-5` en `MODEL` dentro de `wrangler.toml`: es mucho más barato, aunque algo menos fino con los matices. Cada IP puede hacer como máximo 30 frases por minuto (`MAX_PER_MINUTE`).

## Publicarla gratis (5 minutos)
1. Crea una cuenta en https://github.com y un repositorio nuevo público (ej. `traductor-libre`).
2. Sube estos archivos: `index.html`, `manifest.json`, `sw.js`, `icon.svg`.
3. En el repositorio: **Settings → Pages → Branch: main → Save**.
4. En un minuto tendrás tu enlace: `https://TU-USUARIO.github.io/traductor-libre/`. Compártelo con quien quieras.

(Alternativa: arrastra la carpeta a https://app.netlify.com/drop)

## Para crecer
- Más cupo de traducción: añadir `&de=tu-correo` a la URL de MyMemory (50.000 caracteres/día) o montar tu propio servidor **LibreTranslate** (código abierto, sin límites).
- Tienda de apps: envolver la web con **Capacitor** o **TWA (Bubblewrap)** para publicarla en Google Play.
- Auriculares: los auriculares Bluetooth ya funcionan como micrófono y altavoz del móvil.
