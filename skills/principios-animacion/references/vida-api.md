# API de vida.js (`window.V`)

Todas las funciones son puras: reciben t en segundos y devuelven números. Se combinan con lo que ya tengas (`motion.js` de toma, CSS variables, GSAP con `.seek`).

```bash
node <skill>/scripts/principios.mjs kit <carpeta>   # copia vida.js
```

```html
<script src="vida.js"></script>
```

## Timing y curvas

| Función | Qué hace |
|---|---|
| `V.duracion(intencion)` | segundos según la tabla de intención: `impacto`, `golpe`, `tic`, `esquiva`, `orden`, `amable`, `atraccion`, `mirar`, `buscar`, `considerar`, `estirar` |
| `V.duracionPorDistancia(px, base=0.45, ref=400)` | más recorrido, más tiempo; crece con la raíz |
| `V.desacelera(p)`, `V.acelera(p)` | curvas para lo que llega y lo que se va |
| `V.minJerk(p)` | viaje entre dos poses con continuidad de 3.er orden |
| `V.suave(p)`, `V.progreso(t, t0, d)`, `V.lerp`, `V.clamp` | básicos |

## Acciones

| Función | Qué hace |
|---|---|
| `V.accion(t, t0, d, desde, hasta, { anticipa, prep, pasada, curva })` | pose a pose con anticipación antes de `t0` y pasada opcional al llegar; `V.accion2` para `[x, y]` |
| `V.caricatura(f, { sigma, k })` | filtro de Wang 2006 sobre cualquier `f(t)`: agrega anticipación y pasada proporcionales a la aceleración. σ ≈ ¼ de la duración; k 0,3 sutil, 1 caricatura |
| `V.secundaria(t, tPrincipalLlega, { demora, d, amplitud })` | 0 → amplitud, después de que la principal se apoya |

## Squash & stretch

| Función | Qué hace |
|---|---|
| `V.vel(f, t)` | derivada numérica de `f(t)` (número o `[x, y]`) |
| `V.estiramiento([vx, vy], { max, tasa, umbral })` | `{ s, ang, transform }`: estiramiento por velocidad con área constante, alineado al movimiento |
| `V.aplastar(t, tImpacto, { cantidad, zeta, frec })` | `{ sx, sy }`: aplastado en el contacto que se recupera con resorte |

## Follow-through y overlap

| Función | Qué hace |
|---|---|
| `V.resorte(t, { zeta, frec, v0 })` | 0 → 1 en forma cerrada (Juckett), con velocidad inicial |
| `V.pasadaDeZeta(z)`, `V.zetaDePasada(p)`, `V.zetaDeBounce(b)` | traducciones entre amortiguamiento, pasada y bounce de Apple |
| `V.pasadaAlLlegar(t, tLlegada, vLlegada, { freq, decay })` | pasada al estilo Ebberts, desde la velocidad de llegada |
| `V.seguir(f, t, retraso)` | la parte liviana repite al líder con retraso (0,04–0,08 s) |
| `V.seguidor(objetivo, { f, zeta, r, hasta })` | resorte de 2.º orden que persigue a `objetivo(t)`; se simula una vez y devuelve un muestreador puro. `r < 0` anticipa, `r > 1` se pasa |
| `V.escalon(t, t0, i, paso)` | tiempo local del ítem `i` en un escalonado |

## Arcos y peso

| Función | Qué hace |
|---|---|
| `V.arco(a, b, comba)` | `f(p) → [x, y]` sobre un arco entre dos puntos, por longitud de arco |
| `V.camino([p0, c1, c2, p1])` | lo mismo sobre una Bézier cúbica; `f.largo` es la longitud |
| `V.caida(t, { altura, g, e, rebotes })` | `{ y, contacto, v }`: caída y rebotes balísticos |

## Aplicar

`V.aplicar(el, { x, y, r, s, sx, sy, o, estira, origen })` arma el transform. `estira` es lo que devuelve `V.estiramiento`, y se aplica en el marco de la velocidad.

Ejemplo, una pelota que salta en arco, se estira en el aire y se aplasta al caer:

```js
const salto = V.arco([260, 760], [1100, 760], 0.28);
const t0 = 0.5, d = V.duracion('buscar'), tLlega = t0 + d;
const pos = (t) => salto(V.minJerk(V.progreso(t, t0, d)));

function seek(t) {
  const [x, y] = pos(t);
  const enVuelo = t > t0 && t < tLlega;
  const { sx, sy } = V.aplastar(t, tLlega);
  V.aplicar(pelota, { x, y, sx, sy, origen: '50% 100%',
                      estira: enVuelo ? V.estiramiento(V.vel(pos, t)) : null });
}
```
