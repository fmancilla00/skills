---
name: toma
description: Arma, compone, verifica y renderiza videos cortos de motion (lanzamientos, teasers, demos de producto, kinetic type, 8–60 s) como una sola toma continua en HTML, donde cada beat nace del anterior en vez de reemplazarlo como en un PowerPoint. Trae una CLI que arma el proyecto, mide referencias y música (tempo, compases, drop), captura UI real, sortea looks fuera de los defaults, sintetiza efectos y los mezcla por un bus fijo a -14 LUFS, mide continuidad entre beats, quietud, títulos que flotan y legibilidad, y renderiza con motion blur real a 1080p o 4K60. Usala siempre que alguien pida un video de producto, un promo, una intro animada, un video para redes de una app o skill, una animación de lanzamiento, o diga que una animación "parece una presentación", "es genérica", "no tiene ritmo" o "se ve hecha con IA".
license: MIT
metadata:
  version: "0.2.0"
  idioma: es-AR
---

# toma

Videos cortos de motion hechos como una sola toma: una composición HTML donde todo es función del tiempo, renderizada frame por frame. La diferencia con un video genérico está en los cortes entre beats: en cada uno, algo que está en pantalla sobrevive y se transforma en lo siguiente.

Esta skill no se apoya en reglas de memoria. Las decisiones que suelen salir mal (look por defecto, beats del mismo largo, títulos que respiran, texto ilegible, cortes de diapositiva) las chequea `toma check` con números. Vos decidís el concepto; la CLI te dice si lo que hiciste cumple.

## La CLI

```bash
node <carpeta de esta skill>/cli/toma.mjs <comando>     # o `toma <comando>` después de `toma instalar-comando`
```

Requiere Node 18+. Cada proyecto instala sus propias dependencias (Playwright, pngjs, ffmpeg-static) con npm, así que no hace falta ffmpeg ni Python en el sistema. `toma --help` lista todo.

## Protocolo

### 1 · Proyecto

```bash
toma init <carpeta> --formato 16:9|9:16|1:1|4:5 --duracion 15 [--look <nombre>]
cd <carpeta> && toma doctor
```

`init` crea `toma.json` (tamaño, fps, duración, beats: la única fuente de verdad), `DESIGN.md`, `comp.html`, `motion.js`, `look.css`, `assets/`, `refs/` y `.claude/launch.json` para la vista previa. Si `doctor` marca algo, aplicá el arreglo que propone (por ejemplo `npx playwright install chromium`).

### 2 · Brief y concepto en DESIGN.md

Completá cada `<completar>` de `DESIGN.md`. Lo central es el concepto: escribí **tres ideas distintas** de una oración, elegí una y decí por qué. Una buena idea de toma se puede contar como una transformación continua ("el cursor se vuelve la ventana, la ventana se pliega en el celular, el celular se vuelve el logo"), no como una lista de pantallas.

Si el usuario trajo una referencia en video, medila antes de opinar:

```bash
toma referencia refs/ref.mp4    # cortes, largo de planos (CV), energía, quietud, paleta y música → refs/ref.analisis.md
```

Pasá al DESIGN.md lo que querés tomar (ritmo, pausas, paleta) y lo que no. No copies su contenido.

Si la pieza muestra un producto real, capturá el material en vez de inventarlo:

```bash
toma capturar https://app.ejemplo.com --selector ".panel" --escala 2   # PNG nítido en assets/ + colores y tipografías reales
```

Con esas capturas, reconstruí la UI en HTML dentro de la composición (no la uses como imagen fija si la cámara se va a acercar).

### 3 · Look

```bash
toma look listar               # catálogo, con contraste medido
toma look sortear              # mezcla paletas y tipografías para salir de lo previsible
toma look aplicar <nombre|sorteo-N>
```

El catálogo evita a propósito Inter, Geist, Space Grotesk, Instrument Serif, el violeta y la crema con grano. Si el usuario tiene marca, escribí su paleta y tipografías en `look.css` y en `DESIGN.md`. En cualquier caso, el DESIGN.md dice por qué este look.

### 4 · Beats

Escribí los beats en `toma.json` (`{ "t": segundos, "nombre": "..." }`). Si hay música, que la música mande:

```bash
toma musica assets/tema.mp3              # tempo, primer tiempo, compases, cortes (pausas del tema) y drop
toma musica assets/tema.mp3 --aplicar    # guarda el audio y pone un beat por compás desde el primer tiempo
```

Usá los cortes del tema para las pausas de la imagen y el drop para el golpe principal. Después variá los largos: beats iguales son cadencia de diapositiva y `check` lo marca. Sin archivo, `toma beats --bpm N` arma la grilla a mano.

### 5 · Composición

Leé [references/contrato.md](references/contrato.md) antes de escribir `comp.html`: explica el contrato de `window.__toma`, los atributos que se miden y la API de `motion.js`.

- Reemplazá todo lo que tiene `data-plantilla`. El ejemplo muestra el contrato, no es un punto de partida estético.
- `seek(t)` calcula la escena entera desde `t`: nada de timers, `Math.random`, transiciones o `@keyframes` de CSS.
- Elegí curvas por rol (`M.curva.entrada`, `salida`, `apoyo`, `cambio`, `ui`), no una para todo.
- Si está la skill `principios-animacion`, el proyecto trae `vida.js` (`window.V`): anticipación, pasada, arcos, squash con área constante, overlap y duraciones por intención como funciones de t. Leé su SKILL.md para decidir qué principios trabajan en esta pieza.
- Marcá con `data-track` lo que se mueve y lo que cruza cortes, con `data-role="titulo"` los títulos, con `data-leer` el texto que hay que leer.
- Vista previa: `toma preview` (o el launch.json), con `?play` o `?t=3.2`.

### 6 · Verificación

```bash
toma check          # puerta: tiene que pasar antes de mostrar nada
toma stills         # hoja de contacto en .toma/stills.png: abrila y mirala
```

`check` revisa: DESIGN.md sin pendientes, restos de plantilla, contrato f(t), tipografías por defecto, contraste, cadencia de beats, quietud medida en píxeles, **continuidad** (qué elemento cruza cada corte), títulos que nunca aterrizan o que oscilan, títulos fuera de cuadro o de la zona segura en vertical, tamaño y tiempo de lectura del texto, y errores de consola. Si está instalada la skill `anti-slop-motion`, suma su escaneo de código; si está `principios-animacion`, suma la medición cuadro a cuadro de los 12 principios y deja el gráfico de espaciado en `.principios/espaciado.png`.

Si una alerta te parece un falso positivo, explicáselo al usuario con el dato. No la esquives sacando `data-track` o `data-leer`: eso apaga la medición, no arregla la pieza.

Después de `check`, mirá la hoja de contacto con tus propios ojos (leé la imagen) y preguntate qué corte sigue pareciendo de plantilla.

### 7 · Sonido

Toda pieza lleva sonido. Declará en la composición los momentos que suenan: `window.__toma.eventos = [{ t, efecto, pan, ... }]`, con un evento por cada impacto, contacto o movimiento que el ojo sigue, no por cada cosa que se mueve. El `pan` sigue la posición en pantalla.

Cada efecto sale de dos fuentes posibles:
- **Síntesis** (por defecto). Son materiales con capas (transitorio, cuerpo, cola) que varían en cada aparición, así que no hay dos iguales:
  - Interfaz y objetos: `golpe`, `aterrizaje`, `clic`, `tecla`, `vidrio`, `pop`, `aire`, `papel`, `subida`, `brillo`, `aviso`.
  - Cancha y tribuna: `silbato` (`patron`: corto, doble, final), `pelota` (`golpe`: pie, pique, cabeza, palo), `red`, `bombo`, `caja`, `redoble` (crece hasta un remate), `hinchada` (`animo`: murmullo, aliento, ovacion, gol, uh) y `aplauso` (`densidad`).
  - Juego y marca: `moneda` (cobrar algo), `salto` (personaje que salta o cae) y `motivo` (una frase de notas con `timbre` madera, vidrio, pulso o cuerda: la base de una firma sonora).
- **Grabaciones**: `"archivos": [...]` en `sonido.json`, con 2–3 tomas que rotan solas. Si hay buenas grabaciones, suenan más reales que la síntesis.

Tres herramientas para no repetir trabajo entre piezas:
- **Efectos con nombre propio.** En `sonido.json`, `"firma": { "sintesis": "motivo", "params": { "notas": [0, 7, 12], "timbre": "madera" } }` define un efecto nuevo a partir de un material.
- **Paleta compartida.** `"base": "../../sonido.base.json"` hereda efectos y ajustes de otro archivo: una marca con varias piezas suena siempre igual.
- **Ritmo.** Cualquier evento se repite con `"ritmo": [0, 0.25, 0.5]` (segundos) o `"ritmo": { "patron": "X..xX..x", "bpm": 120 }` (X acento, x golpe débil, . silencio). Cada golpe es una toma distinta y el patrón cuenta como un solo evento en la densidad.

```bash
toma sonido --paleta      # escuchá los materiales y sus variantes: .toma/paleta.wav (+ espectrograma)
toma sonido --paleta --solo hinchada,silbato
toma sonido               # → render/mezcla.wav
toma sonido --espectro    # además, .toma/mezcla.png para mirar la mezcla
```

Todo pasa por el mismo bus, en todas las piezas:
1. Cada efecto suena un frame después del impacto visual.
2. Una sola sala compartida, con envío distinto por material.
3. Limpieza de graves y medios graves.
4. La música se agacha bajo los efectos.
5. Compresión de pegamento y un poco de aire arriba.
6. Normalización a −14 LUFS con true peak ≤ −1 dBTP.

El reporte marca densidad excesiva (más de 4 efectos por segundo), efectos iguales pegados entre sí y grabaciones únicas repetidas.

Ajustá con `db`, `intensidad` (0–1), `pan_a` (barrido de paneo) y `sala`. Todo lo demás que lleve el evento (`largo`, `tono`, `f`, `animo`, `golpe`, `notas`…) llega al material como parámetro. Los parámetros de cada material están en [references/contrato.md](references/contrato.md).

### 8 · Render

```bash
toma render                      # borrador 1080p, obturador 180°, motion blur por submuestras en luz lineal
toma render --desde 4 --hasta 7  # solo un tramo, para revisar un corte
toma render --escala 0.333       # 360p para revisar el ritmo rápido (no para publicar)
toma render --audio otra.wav     # por defecto usa render/mezcla.wav, o la música cruda de toma.json
toma render --final              # 4K60: solo con el corte aprobado por el usuario
```

Mostrá el borrador al usuario. El final se renderiza cuando lo aprueba.

## Qué entregar

El MP4 (borrador o final, con la mezcla), la hoja de contacto y una línea con el resultado de `toma check`. Si quedó alguna alerta sin resolver, decí cuál y por qué.
