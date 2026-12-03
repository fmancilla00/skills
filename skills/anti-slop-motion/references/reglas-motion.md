# Reglas de oficio para motion graphics

Contratos numéricos por rol. Son el default cuando el DESIGN.md no dice otra cosa; si lo dice, manda el DESIGN.md.

## Índice

1. [Las dos formas de slop](#1-las-dos-formas-de-slop)
2. [Curvas y duraciones por rol](#2-curvas-y-duraciones-por-rol)
3. [Resortes y escala](#3-resortes-y-escala)
4. [Coreografía: staggers, solapes y quietud](#4-coreografía-staggers-solapes-y-quietud)
5. [Física, pivotes y contacto (SVG, Lottie, rigs)](#5-física-pivotes-y-contacto)
6. [Cámara, cortes y motion blur](#6-cámara-cortes-y-motion-blur)
7. [Tipografía en movimiento](#7-tipografía-en-movimiento)
8. [Audio y grilla de ritmo](#8-audio-y-grilla-de-ritmo)
9. [Reglas por herramienta](#9-reglas-por-herramienta)
10. [Video generativo](#10-video-generativo)

---

## 1. Las dos formas de slop

**Estética ("AI UI slop").** Modo oscuro permanente, degradados índigo/violeta, tarjetas de vidrio esmerilado con brillo neón, tarjetas redondeadas con borde grueso de acento solo arriba (`border-top`) o a la izquierda (`border-left`), íconos genéricos de Lucide, grillas bento forzadas, Inter o Geist. Y su segunda ola, igual de reconocible: Space Grotesk o Instrument Serif sobre crema con grano. Ninguno de estos recursos está prohibido en sí; lo que delata es usarlos porque sí. Si aparecen, que sea porque el DESIGN.md los eligió.

**Cinética.** La misma curva (`power2.out`, `ease-in-out`) a 0,5 s en todo. Cada elemento entra con fade + 20–40 px hacia arriba. Staggers robóticos uno detrás de otro sin solape. Títulos que después de entrar flotan, laten o "respiran" en bucle. Rebotes caricaturescos en una pieza seria. Movimiento lineal. Rotaciones sobre el centro de la caja cuando el pivote real está en otro lado.

## 2. Curvas y duraciones por rol

| Rol | Curva | Duración típica | Anti-patrón que reemplaza |
|---|---|---|---|
| Entrada protagonista | `expo.out` / `power4.out` | 600–900 ms | `power2.out` 0,5 s en todo |
| Entrada de apoyo | `power3.out` / `power4.out` | 400–600 ms | misma curva que el protagonista |
| Salida | `power3.in` / `power2.in` | 40–50% de la entrada | salida igual de larga que la entrada |
| Desplazamiento entre estados | `power3.inOut` / `expo.inOut` | 500–800 ms | `linear` |
| UI y microinteracciones | `cubic-bezier(0.05, 0.7, 0.1, 1)` | < 300 ms | transiciones de 500 ms en botones |
| Loop ambiental (fondo) | `sine.inOut`, amplitud mínima | 4–8 s | loop sobre el título |

Equivalencias aproximadas:

- `expo.out` ≈ `cubic-bezier(0.16, 1, 0.3, 1)`
- `power4.out` ≈ `cubic-bezier(0.165, 0.84, 0.44, 1)`
- `power3.in` ≈ `cubic-bezier(0.55, 0.055, 0.675, 0.19)`
- En Remotion: `Easing.bezier(0.16, 1, 0.3, 1)` dentro de `interpolate(..., { easing, extrapolateRight: 'clamp' })`

Principios:

- **Asimetría.** Llegar con desaceleración larga y salir rápido. Lo que se va importa menos que lo que llega.
- **Anticipación** en movimientos grandes: un retroceso de 3–8% antes de arrancar. No en UI.
- **Variar el espaciado temporal.** Si todas las duraciones son iguales, la pieza se lee como metrónomo.
- **Nunca `linear`** en movimiento de objetos. Solo en rotaciones continuas, barras de progreso o contadores atados al tiempo.

## 3. Resortes y escala

- **Damping ratio** 0,7–0,85 para un rebote sutil. 1,0 para cero rebote. Por debajo de 0,5 es dibujo animado: solo si la marca es así.
  - Remotion: `spring({ frame, fps, config: { damping: 200 } })` no rebota. Para un toque de rebote, `damping` 12–20 con `stiffness` 100–200 y `mass` 1; verificá el ratio: ζ = damping / (2·√(stiffness·mass)).
  - Motion / Framer Motion: `type: "spring", bounce: 0.15–0.25`, o `visualDuration`.
- **Qué rebota**: posición, escala, rotación. **Qué nunca rebota**: opacidad, color, blur. Una opacidad que se pasa de 1 y vuelve no existe.
- **Escala perceptual.** Una escala de 0 a 1 interpolada lineal parece frenarse al crecer. Interpolá en espacio logarítmico (`Math.exp(lerp(Math.log(a), Math.log(b), t))`) o arrancá de 0,85–0,95 en lugar de 0.
- No escales texto de cuerpo más allá de ±5%.

## 4. Coreografía: staggers, solapes y quietud

- **Un protagonista por beat.** Si todo entra a la vez, nada entra.
- **Staggers**: palabras 60–120 ms (80 ms base); ítems de lista 40–80 ms; letras 20–40 ms y solo en títulos cortos.
- **Solape del 30–50%**: el siguiente elemento arranca cuando el anterior va por la mitad. Sin solape, la secuencia se ve robótica.
- **Dirección motivada**: los elementos entran desde donde tiene sentido (desde el objeto que los causa, en la dirección de lectura, desde el borde por el que salió el anterior). No todo "desde abajo".
- **Quietud.** Cuando un título aterriza, se queda inmóvil. Hold de 0,8–1,5 s según el largo (regla práctica: 0,3 s + 0,05 s por carácter, mínimo 0,8 s). La quietud es lo que hace que el movimiento anterior se lea como intencional.
- **Carry, no reemplazo.** Entre beats, que algo del beat anterior lleve al siguiente (un elemento que se transforma, un movimiento que continúa) antes de recurrir a fade-out/fade-in.

## 5. Física, pivotes y contacto

Donde más fallan los LLMs: pose de referencia rota, contacto espacial perdido, articulación sobre el pivote equivocado, trayectoria incorrecta, fases descoordinadas. Reglas para SVG, Lottie y rigs:

- **Declarar el pivote en coordenadas absolutas** antes de animar. En SVG: `transform-box: fill-box; transform-origin: <x> <y>` o `rotate(θ, cx, cy)` explícito. Nunca dejar el default (origen del viewBox o centro de la caja) si la articulación está en otro lado (codo, bisagra, base de una aguja).
- **Pose de referencia**: el frame 0 y el frame final reproducen exactamente la ilustración original. Comparalo numéricamente (mismo `d`, mismos transforms) o con una captura superpuesta.
- **Contacto**: si dos piezas se tocan (pie y piso, tapa y caja, mano y objeto), el punto de contacto sale de la misma coordenada para ambas en cada frame. No animes cada pieza por separado esperando que coincidan.
- **Cadenas jerárquicas**: hijo dentro del grupo del padre (brazo → antebrazo → mano). Cada articulación rota en su propio grupo.
- **Trayectorias**: arcos, no rectas, para cualquier cosa con masa. Usá un path de movimiento o curvas distintas en x e y.
- **Fases**: en ciclos (caminata, péndulo, engranajes) calculá todas las fases desde una sola variable de tiempo. Engranajes: velocidad angular inversamente proporcional a la cantidad de dientes, sentidos alternados.
- **Peso**: lo pesado arranca y frena más lento. Lo que cae acelera (`power2.in`), lo que sube desacelera (`power2.out`).

## 6. Cámara, cortes y motion blur

- **La cámara se mueve por algo**: seguir a un sujeto, revelar información, marcar un beat. Nada de deriva lenta constante "para que no quede quieto".
- **Push-in** hacia el protagonista en el momento clave. No cortes de un push-in a un plano estático sin motivo.
- **Corte seco** donde cambia la idea. Transición animada donde la idea continúa. No una transición distinta en cada corte.
- **Motion blur** en desplazamientos rápidos (más de ~1/10 del ancho de pantalla por frame, o golpes de 0,3–0,6 s): sub-frame, con obturador de 180° como referencia. Sin blur, los movimientos rápidos estroboscopean.
- **Causalidad**: la reacción ocurre después de la causa (clic → respuesta; impacto → temblor). Invertirla delata generación.

## 7. Tipografía en movimiento

- Siempre en vector (DOM, SVG, capas de texto). Nunca rasterizada y escalada, nunca generada por un modelo de video.
- Tamaño mínimo para celular: ~48 px a 1080 px de ancho en vertical; contraste ≥ 4,5:1.
- Nada de texto sobre caras ni sobre zonas de mucho detalle.
- Zonas seguras de cada red (en 9:16, dejar libres ~250 px arriba y ~340 px abajo a 1920 de alto).
- Kinetic type: animá por palabra o por línea, no por letra, salvo títulos de 1–3 palabras.
- En español, mayúscula solo en la primera palabra y en nombres propios (también en pantalla).

## 8. Audio y grilla de ritmo

- **Golpes desde el índice**: `frame_i = round(i * fps * 60 / BPM) + offset`. Sumar una duración fija de beat a beat acumula deriva; calcular desde el índice no. Usá `audit_motion.py beats`.
- **Pico de SFX 1 frame después del impacto visual**: el cerebro acepta el sonido apenas tarde, nunca antes.
- **SFX 3–6 dB sobre la base musical**, con 2–3 tomas que rotan. El mismo whoosh en cada corte es slop sonoro.
- **J-cut y L-cut**: el sonido de la escena siguiente entra antes del corte (J) o el de la anterior se queda un poco (L).
- **Foley** mínimo en los contactos importantes (clic, golpe, papel). Solo música se siente plano.
- **Loudness**: −14 LUFS integrado para redes (−16 con voz suave), true peak ≤ −1 dBTP. Broadcast: −23 LUFS.
- **Prueba sin sonido**: la mayoría de los videos sociales se ven muteados. La pieza tiene que entenderse sin audio.

## 9. Reglas por herramienta

**Remotion**
- Todo deriva de `useCurrentFrame()` y `useVideoConfig()`. Cero `transition`, `animation` o `@keyframes` de CSS; cero `setTimeout`, `setInterval`, `requestAnimationFrame`.
- Aleatoriedad con `random('semilla')` de `remotion`, nunca `Math.random()`.
- `interpolate` con `extrapolateLeft/Right: 'clamp'` salvo que quieras que siga de largo.
- Secuencias con `<Sequence from durationInFrames>` o `<Series>`; tiempos en frames calculados como segundos × fps, no números sueltos.

**GSAP / HyperFrames**
- Timelines con labels por beat; posiciones relativas (`"<0.3"`, `"-=40%"`) para los solapes.
- Sin `repeat: -1` / `yoyo: true` sobre títulos o protagonistas.
- Presets por rol (`entrada`, `salida`, `ui`) en lugar de un único `gsap.defaults`.

**CSS / WAAPI / Motion**
- Animá `transform` y `opacity`; no `top/left/width/height`.
- En web, respetá `prefers-reduced-motion`: reducir a opacidad o cortar.
- Motion: `layout` y `AnimatePresence` para transiciones entre estados en lugar de fade genérico.

**After Effects / Lottie**
- Graph editor: influencia alta (70–90%) en el extremo que desacelera.
- Exportar a Lottie solo con transforms soportados; verificar anchor points después de exportar.

## 10. Video generativo

Runway, Veo, Kling, Seedance, Wan y similares. Seis fallas que destruyen la confianza de marca:

1. **Texto y logos deformados** (cerca de 1 de cada 4 palabras sale mal) y marcas ajenas alucinadas. → Nunca le pidas texto ni logos al modelo. Generá el plano limpio y componé la tipografía en vector encima.
2. **Textura de plástico**: piel, pelo y tela cerosos. → Pedí lente, luz y grano concretos (focal, hora, fuente). Clips cortos.
3. **Parpadeo temporal y morphing**: patrones que reptan, objetos que cambian de forma. → Clips de 3–6 s; elegí tomas, no las estires. Revisá manos, ojos y bordes a 0,5x.
4. **Temperatura de color distinta entre planos.** → Etalonado común en post, una sola LUT.
5. **Montaje plano y cámara sin intención**: deriva, push-in que termina en plano estático, causalidad invertida. → Escribí el movimiento de cámara y su motivo en el prompt; montá en post con criterio.
6. **Física ingrávida**: objetos que flotan, caídas lentas, contactos que no apoyan. → Describí peso y contacto ("la taza golpea la mesa y el café se mueve"); descartá las tomas donde no se cumpla.

Estructura de prompt: sujeto concreto + acción con causa + cámara (plano, lente, movimiento y por qué) + luz (fuente, hora, temperatura) + textura (película, grano) + duración. Sin adjetivos vacíos ("épico", "cinematográfico", "impresionante").
