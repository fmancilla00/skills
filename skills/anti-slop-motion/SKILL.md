---
name: anti-slop-motion
description: Dirección de arte y oficio de animación para que los motion graphics hechos con código o con IA no parezcan "AI slop" — easing uniforme (power2.out a 0.5s en todo), fade-and-slide-up genérico, títulos que flotan o "respiran", degradados violeta, glassmorphism, Inter/Geist por defecto, pivotes y contactos rotos en SVG, audio desfasado y tipografía deformada en video generativo. Usala siempre que armes, edites o revises una animación o video en Remotion, HyperFrames, GSAP, Motion/Framer Motion, CSS/WAAPI, Three.js, SVG, Lottie o After Effects, o cuando escribas prompts para Runway, Veo, Kling, Seedance o Wan; también cuando alguien diga que una animación "se ve genérica", "se ve hecha con IA", "está flotando", "le falta peso" o "parece un PowerPoint", aunque no diga "slop".
license: MIT
metadata:
  version: "1.0.0"
  idioma: es-AR
---

# Anti-slop para motion graphics

El slop cinético viene de lo mismo que el textual: convergencia al promedio. Sin un contrato explícito, un agente anima todo con la misma curva y la misma duración, hace entrar cada elemento con opacidad + desplazamiento hacia arriba, deja los títulos flotando en bucle y viste todo con modo oscuro, violeta y vidrio esmerilado. En SVG, más de 4 de cada 10 fallas son de pose o de contacto espacial: piezas que no se tocan donde deberían o que giran sobre el pivote equivocado.

Decir "hacelo fluido" o "más premium" no cambia nada. Lo que cambia el resultado son números: curvas por rol, duraciones, resortes, staggers, quietud, grilla de ritmo. Esta skill trabaja en tres compuertas.

## Compuerta 1 · DESIGN.md antes del primer frame

Si el proyecto ya tiene un `DESIGN.md` (o una guía de marca equivalente), leelo y respetalo: manda sobre las reglas por defecto de esta skill.

Si no existe, creá uno a partir de [assets/DESIGN.template.md](assets/DESIGN.template.md) **antes** de escribir código de animación. Como mínimo tiene que fijar:

- Paleta exacta en hex (con roles: fondo, texto, acento, apoyo).
- Tipografías elegidas para esta pieza. Inter, Geist, Space Grotesk, Instrument Serif y Poppins solo si el brief o la marca las piden; no como default.
- Personalidad de movimiento: curva de entrada, curva de salida, duración base, si hay rebote o no.
- Formato y zonas seguras (16:9, 9:16, 1:1), fps y duración total.
- Audio: BPM o grilla de cortes, y el loudness objetivo.
- Una lista "Nunca" con lo que esta pieza no va a hacer.

Si el usuario no dio datos de marca, tomá decisiones concretas y anotalas en el DESIGN.md; mostráselas en una línea. Tampoco reemplaces un default de slop por otro ("segunda ola": crema con grano y serif elegante en todo).

## Compuerta 2 · Animar con reglas por rol

Leé [references/reglas-motion.md](references/reglas-motion.md) antes de animar. Lo esencial:

- **Entradas** con desaceleración larga (`expo.out`, `power4.out` o `cubic-bezier(0.05, 0.7, 0.1, 1)`). **Salidas** aceleradas (`power3.in`) y 40–50% más cortas que la entrada.
- No repetir la misma curva y duración en todo. Cada rol (protagonista, apoyo, UI, transición) tiene la suya.
- Resortes con damping ratio 0,7–0,85 para un toque premium, 1,0 si no debe rebotar. Rebota la posición o la escala, **nunca** la opacidad ni el color.
- Staggers de 60–120 ms entre palabras (80 ms base), 40–80 ms en listas, solapados al 30–50%.
- Cuando un título aterriza, **se queda quieto** (hold de hasta 1,5 s). Nada de flotar ni "respirar".
- Pivotes y contactos explícitos en coordenadas. La pose del primer y último frame tiene que coincidir con la de referencia.
- Golpes de audio calculados desde el índice, no acumulados: `frame = round(i * fps * 60 / BPM)`.
- Texto y logos siempre en vector, compuestos encima. Nunca dentro de video generado por difusión.

En Remotion todo deriva de `useCurrentFrame()`: cero `transition` ni `@keyframes` de CSS, cero `Math.random()` sin semilla, cero timers.

## Compuerta 3 · Verificación externa

No declares la pieza terminada porque "debería verse bien". Verificá con herramientas:

1. **Escaneo estático** del código:

   ```bash
   python3 scripts/audit_motion.py scan src/
   ```

   Detecta monocultivo de easing, duraciones uniformes, entradas fade+slide repetidas, bucles infinitos sobre títulos, CSS transitions en Remotion, aleatoriedad sin semilla, tipografías y paletas por defecto, glassmorphism, bordes de acento en un solo lado sobre cajas redondeadas (`border-top`/`border-left` + `border-radius`) y falta de DESIGN.md. Marca candidatos: si algo está decidido en el DESIGN.md, ignoralo.

2. **Grilla de ritmo** cuando hay música:

   ```bash
   python3 scripts/audit_motion.py beats --bpm 120 --fps 30 --n 32
   ```

   Da el frame de cada golpe y el frame del pico de SFX (+1).

3. **Revisión de render** con [references/qa.md](references/qa.md): hoja de contacto de frames, revisión a 0,5x, prueba sin sonido, zonas seguras en celular, loudness. Los comandos de ffmpeg están ahí.

4. **Juez visual opcional (TypeSafe)**: si hay `TYPESAFE_API_KEY` y el usuario aceptó mandar frames a `api.typesafe.ai`, pasale hasta 12 frames chicos (los de corte y aterrizaje):

   ```bash
   python3 scripts/audit_motion.py juez frames/*.png          # --payload para ver el request sin mandarlo
   ```

   Hace seis preguntas por frame (protagonista claro, texto deformado, texto cortado, texto sobre caras, fondo violeta, vidrio con brillo) en una sola request, y el código decide con umbrales 0,7 / 0,3. Cuesta centavos de centavo. Las imágenes en TypeSafe están en etapa de prueba: tomalo como segunda opinión. Las preguntas están en `scripts/juez_motion.py`. Si la API falla, sale con código 2 y no hay veredicto.

5. **Segunda pasada en frío**: mirá la pieza entera una vez más y preguntate "¿qué transición sigue pareciendo de plantilla?". Reemplazala por un corte con intención, una pausa o un movimiento motivado.

(Las rutas de scripts son relativas a la carpeta de esta skill. `audit_motion.py` no tiene dependencias externas.)

## Qué entregar

El código o el prompt, el DESIGN.md si lo creaste, y una línea con lo que verificaste (y con qué). Si no pudiste renderizar para revisar, decilo; no lo des por visto.
