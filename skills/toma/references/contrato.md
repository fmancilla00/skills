# Contrato de la composición y API de motion.js

## El contrato

`comp.html` tiene que exponer:

```js
window.__toma = {
  duracion,          // segundos (sale de TOMA_CONFIG)
  seek(t),           // deja la escena exactamente en el instante t
  listo,             // Promise: resuelve cuando las fuentes y assets están cargados
  eventos,           // opcional: [{ t, efecto, pan }] momentos que suenan (los lee `toma sonido`)
};
```

`eventos` usa el tiempo del impacto **visual**; `toma sonido` corre el pico del efecto un frame después. `efecto` es un nombre de `sonido.json` (por defecto, uno de los materiales sintetizados).

| Campo del evento | Qué hace |
|---|---|
| `t` o `beat` + `mas` | cuándo (segundos, o relativo a un beat de toma.json) |
| `efecto` | un material (ver abajo) o un efecto propio de sonido.json |
| `pan`, `pan_a` | −1 a 1; con `pan_a` el sonido barre de un lado al otro mientras dura (whooshes que cruzan) |
| `db`, `intensidad` | ganancia extra; intensidad 0–1 también lo hace más opaco o más brillante |
| `sala` | envío a la sala compartida (0 seco, 0,5 lejano) |
| `ritmo`, `acentos` | repite el efecto: `[0, 0.25, …]` en segundos (con `acentos` en dB por golpe) o `{ patron: "X..xX..x", bpm: 120, por_pulso: 4, debil_db: -6 }` |
| cualquier otro | parámetro del material: `largo`, `tono`, `f`, `animo`, `golpe`, `notas`… |

Parámetros por material (`tono` escala la afinación en todos los que la tienen; 1 = natural):

| Material | Parámetros |
|---|---|
| `golpe`, `aterrizaje` | `largo` (cola del golpe) |
| `clic` | `doble` (bajada y subida de mouse) |
| `vidrio`, `brillo`, `aviso` | `f` (nota en Hz: afinala a la tonalidad del tema), `largo`; `aviso` también `intervalo` |
| `aire` | `largo`, `desde`, `hasta` (Hz del barrido), `forma` (dónde cae el pico, 0–1) |
| `papel`, `subida` | `largo` |
| `silbato` | `patron`: `corto`, `largo`, `doble`, `final` (o `largo` en s para un pitazo a medida) |
| `pelota` | `golpe`: `pie`, `pique`, `cabeza`, `palo` |
| `red` | `largo` |
| `bombo` | `apagado` (más corto) |
| `caja` | `largo` (bordona) |
| `redoble` | `largo` (lo que dura el redoble), `remate` (false: sin golpe final) |
| `hinchada` | `animo`: `murmullo`, `aliento` (con `bpm`), `ovacion`, `gol`, `uh`; `largo` |
| `aplauso` | `densidad` (palmas por segundo: 6 pocos, 40 tribuna), `largo` |
| `moneda` | `f`, `intervalo`, `timbre` |
| `salto` | `desde`, `hasta` (Hz; si desde > hasta, cae), `largo` |
| `motivo` | `notas` (semitonos sobre `f`), `paso` (s entre notas), `acorde` (todas juntas), `timbre`: `madera`, `vidrio`, `pulso`, `cuerda`; `largo` |

Una `subida` y un `redoble` terminan donde está el golpe: ubicalos en `t_golpe − largo`.

Reglas del contrato (las verifica `toma check`):

- **Determinismo.** `seek(3.2)` da siempre el mismo frame, venga de 0 o de 10. Todo se calcula desde `t`: nada de estado acumulado, timers, `Math.random` (usá `M.azar(semilla)`), `transition`, `animation` ni `@keyframes`.
- **Config.** `window.TOMA_CONFIG` (`ancho`, `alto`, `fps`, `duracion`, `beats`) llega desde `toma.config.js`, que la CLI regenera desde `toma.json`. Leé los tiempos de los beats de ahí (`C.beats`), no los escribas a mano en el código.
- **Simulaciones.** Si algo integra (partículas, física), simulalo entero una vez al cargar con paso fijo y guardalo en un array; `seek` solo lo muestrea.
- **Assets.** Imágenes y video en `assets/`. Si usás un `<video>`, en `seek` fijá `currentTime` y esperá `seeked` dentro de `listo`, o mejor, extraé frames a imágenes.

## Atributos que se miden

| Atributo | Qué activa en `toma check` |
|---|---|
| `data-track="nombre"` | se sigue su caja cada 0,1 s: continuidad entre beats y quietud por elemento |
| `data-role="titulo"` | tiene que aterrizar y quedarse quieto; sin oscilar; dentro del cuadro y de la zona segura (vertical) |
| `data-leer` | tamaño mínimo de letra (2,6 % del alto en horizontal, 4 % del ancho en vertical) y tiempo en pantalla (0,3 s + 0,05 s por carácter) |
| `data-plantilla` | marca el ejemplo: `check` falla mientras quede alguno |

En texto se mide la tinta (el rango del contenido), no la caja del contenedor.

**Continuidad**: en cada corte entre beats, un elemento con `data-track` tiene que estar visible 0,25 s antes, en el corte y 0,25 s después, y cambiar (moverse, escalar o cambiar de opacidad) en esa ventana. Si nada lo cumple, es un corte de diapositiva.

## API de motion.js (`window.M`)

| Función | Qué hace |
|---|---|
| `M.curva.entrada / apoyo / salida / cambio / ui / suave / lineal` | curvas por rol, `p → p'` en [0, 1] |
| `M.dur.entrada / apoyo / salida / cambio / ui` | duraciones base en segundos (salida ≈ 45 % de la entrada) |
| `M.progreso(t, t0, d)` | progreso lineal 0–1 de un tramo |
| `M.tramo(t, t0, d, desde, hasta, curva)` | valor interpolado con curva |
| `M.claves(t, [[t, v, curva?], ...])` | interpolación por claves (números o arrays); la curva de cada clave gobierna el tramo que termina en ella |
| `M.escalon(t, t0, i, paso)` | tiempo local del ítem `i` en un stagger (palabras 0,06–0,12 s, listas 0,04–0,08 s) |
| `M.resorte(t, { zeta, frec })` | resorte normalizado 0 → 1; zeta 0,7–0,85 rebote sutil, 1 sin rebote |
| `M.escalaLog(a, b, p)` | escala perceptual (crecer sin parecer frenarse) |
| `M.arco(p, [x0, y0], [x1, y1], altura)` | trayectoria en arco |
| `M.temblor(t, t0, amp, d, semilla)` | sacudida determinista que decae, para impactos |
| `M.camara(t, [[t, [x, y, zoom], curva], ...], [W, H])` | transform CSS para el contenedor del mundo |
| `M.azar(semilla)` | generador aleatorio determinista |
| `M.set(el, { x, y, s, sx, sy, r, o, origen })` | aplica transform y opacidad |

## Patrones de carry

Formas de que un beat nazca del anterior. Son puntos de partida, no recetas:

- **Una forma se vuelve otra.** Una línea que subraya se abre en una tarjeta; un punto se estira en un cursor; un botón se expande en la pantalla que abre.
- **Atravesar.** La cámara entra en un elemento hasta que su interior es la escena siguiente (`M.camara` con zoom alto sobre el elemento).
- **Reacomodar.** Los mismos elementos se reordenan en otra composición (ventana → celular, lista → grilla).
- **Causa y efecto.** Un impacto o un clic dispara el beat siguiente; la reacción llega después de la causa.
- **Un hilo.** Un elemento chico (una luz, un trazo, un cursor) viaja y conecta beats que de otro modo serían cortes.
- **Corte seco con intención.** Cuando la idea cambia de verdad, un corte seco puede ser lo correcto. Que sea la excepción y que sea en el golpe musical.

## Cámara

Tres usos con motivo: **seguir** al protagonista (clave un poco adelantada, curva `cambio`), **revelar** información y **marcar** un golpe (push-in corto + `M.temblor`). Entre movimientos, quieta. Una deriva lenta constante "para que no quede estático" es slop.
