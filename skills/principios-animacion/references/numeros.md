# Números y de dónde salen

El canon (Thomas & Johnston, Lasseter, Williams) da definiciones y casos concretos, pero casi ningún porcentaje. Los rangos de esta skill vienen de tres lugares con distinta autoridad, y cada uno está etiquetado:

- **[canon]**: Thomas & Johnston 1981, Lasseter 1987, Williams 2001. Son definiciones y casos concretos.
- **[plataforma]**: Material, Apple, Fluent y Kowalski. Son prescriptivos para UI.
- **[estudio]**: papers con experimento. Su validación perceptual es limitada.
- **[propuesta]**: síntesis propia sin validar. Si tu ojo o las evals dicen otra cosa, cambiala.

## Timing: duración según la intención

Viene de la tabla de giro de cabeza de Whitaker & Halas, citada por Lasseter **[canon]**. La conversión a segundos asume 2(N+1) cuadros a 24 fps en "dos" **[propuesta]**.

| `V.duracion(...)` | Intercalados | Lectura | Segundos |
|---|---|---|---|
| `impacto` | 0 | golpeado por una fuerza tremenda | 0,085 |
| `golpe` | 1 | golpeado por un ladrillo | 0,17 |
| `tic` | 2 | tic nervioso | 0,25 |
| `esquiva` | 3 | esquiva algo | 0,33 |
| `orden` | 4 | orden seca | 0,42 |
| `amable` | 5 | "vení", amistoso | 0,5 |
| `atraccion` | 6 | ve algo que le gusta | 0,58 |
| `mirar` | 7 | intenta ver mejor | 0,67 |
| `buscar` | 8 | busca algo | 0,75 |
| `considerar` | 9 | lo piensa | 0,83 |
| `estirar` | 10 | estira un músculo | 0,92 |

Otros números del canon:
- El zip de Wally B. dura 3–4 cuadros (125–170 ms a 24 fps).
- Los pies de Wally B. se desfasan 1–2 cuadros y los brazos de Luxo Jr. se cierran 2 cuadros después del contacto.
- Williams usa dos para la acción normal y unos para la rápida; su anticipación oculta es de 1–3 cuadros en contra. El acento visual va 1–2 cuadros antes del sonido; `toma sonido` lo resuelve al revés, con el sonido un cuadro después del impacto.
- Para pasar de 24 a 60 fps, multiplicá los cuadros por 2,5.

## Dos registros

Los rangos de esta tabla son **[propuesta]**, armada a partir de las fuentes de cada fila.

| | `--registro ui` | `--registro motion` |
|---|---|---|
| Duraciones | 150–300 ms; hasta 400 lo grande o lejano. Material: más de 400 ms se siente lento. | Beats de 400–1000 ms, según la intención (tabla de arriba). |
| Anticipación | Ninguna: la respuesta empieza en el cuadro del input. | 4–10 % del recorrido en contra, 0,1–0,2 s antes. Solo en lo grande o rápido. |
| Pasada | 0 a ~5 %. Opacidad y color sin rebote. | Hasta 10–15 % en el momento héroe del beat; el resto, sutil. |
| Squash | 3–5 % (press a `scale(0.97)`, Kowalski). | Con área conservada en los impactos: 10–15 % notorio. Garcia 2008 llegó al 60–80 % en cartoon. |
| Entradas | Desde escala 0,9–0,95 con opacidad, con ease-out. | Desde otro objeto (cloning, transformación) mejor que desde la nada. |
| Salidas | Más cortas que la entrada; Material usa 195 ms contra 225 ms. | 45–90 % de la entrada, acelerando. |

## Resortes: amortiguamiento y pasada

La pasada del primer pico ante un escalón vale `exp(−πζ/√(1−ζ²))`. En `vida.js`: `V.pasadaDeZeta(z)` y `V.zetaDePasada(p)`.

| ζ | Pasada | Lectura |
|---|---|---|
| 1 | 0 % | llega sin pasarse; para opacidad y color (Material 3: ζ 1 para efectos) |
| 0,9 | 0,15 % | imperceptible; Material 3 lo usa para movimiento espacial |
| 0,8 | 1,5 % | apenas vivo |
| 0,7 | 4,6 % | rebote notorio; techo razonable de UI |
| 0,6 | 9,5 % | exagerado para UI; acento en motion |
| 0,5 | 16 % | caricatura; momento héroe |
| 0,3 | 37 % | gomoso |

El tiempo de asentamiento al 2 % es ≈ 4/(ζ·2π·frec).

Bounce de Apple (WWDC23):
- Recomendaciones de Apple: 0 por defecto, ~0,15 sutil, ~0,3 notorio. Más de ~0,4 se ve exagerado en UI.
- La conversión a ζ es **[propuesta]**: `ζ ≈ 1 − bounce` (`V.zetaDeBounce`), sin verificar contra la sesión.
- Con esa conversión, el bounce 0,4 corresponde a ~9,5 % de pasada. El umbral de "exagerado" de Apple cae cerca del 10 %.

Material 3 (springs de `material-components-android`) **[plataforma]**:
- Para movimiento usa ζ 0,9, con rigidez 1400, 700 o 300 (rápido, normal, lento).
- Para color y opacidad usa ζ 1, con rigidez 3800, 1600 u 800.

Dan Ebberts, overshoot de After Effects **[plataforma]**:
- La fórmula es `v·sin(t·2π·freq)/exp(decay·t)/(2π·freq)`, con freq 3 y decay 5.
- El tamaño de la pasada lo da la velocidad de llegada.
- En `vida.js`: `V.pasadaAlLlegar`.

## Curvas de plataforma

Para cuando el usuario pide "como Material" o "como iOS":

| Nombre | cubic-bezier |
|---|---|
| Material 3 standard | (0.2, 0, 0, 1) |
| Material 3 emphasized decelerate | (0.05, 0.7, 0.1, 1) |
| Material 3 emphasized accelerate | (0.3, 0, 0.8, 0.15) |
| Material 2 standard | (0.4, 0, 0.2, 1) |
| Material 2 decelerate / accelerate | (0, 0, 0.2, 1) / (0.4, 0, 1, 1) |
| Fluent 2 decelerateMax | (0.1, 0.9, 0.2, 1) |

Duraciones de Material 3: escalones de 50 ms, de 50 a 1000. Fluent 2: de 50 a 500 ms.

## Estudios que respaldan algo

- **Dragicevic et al., CHI 2011.** Error de seguimiento en transiciones de 1 s: slow in/out 0,28, velocidad constante 0,49, fast in/out 0,65. Es el único principio con un experimento controlado.
- **Chevalier, Dragicevic & Franconeri, 2014.** El stagger no mejoró el seguimiento. Sirve para comunicar orden o jerarquía, no para que se entienda mejor el movimiento.
- **Garcia, Dingliana & O'Sullivan, APGV 2008.**
  - Fórmula del estiramiento por velocidad: `s = (vα·sm·sc + 1)/(vα·sc + 1)`, con `vα = max(|v| − α, 0)`.
  - Con estiramiento, la trayectoria se predijo mejor (24 participantes).
  - La versión cartoon se eligió como más atractiva casi el doble de veces.
- **Wang, Drucker, Agrawala & Cohen, SIGGRAPH 2006 (Cartoon Animation Filter).**
  - Fórmula: `x*(t) = x(t) − x''(t) ⊗ G`.
  - Los lóbulos negativos del filtro dan anticipación y follow-through proporcionales a la aceleración.
  - Usaron A = 3 en todos los ejemplos.
- **Juckett (damped springs).** Formas cerradas del resorte. Con ellas el resorte es una función pura de t.
- **t3ssel8r (second-order dynamics).** Fórmula: `y + k1·y' + k2·y'' = x + k3·x'`. Con r < 0 anticipa y con r > 1 se pasa.
- **Percepción de masa (Runeson, Gilden & Proffitt; Twardy & Bingham 2002).** Los juicios de masa siguen heurísticas. No hay una fórmula validada de duración a peso; lo que se nota es la incoherencia entre objetos.

## Lo que ninguna fuente fija

- Los porcentajes de squash y de pasada "correctos" para motion graphics: las bandas de arriba son propuesta.
- Cuánta anticipación prefiere el público.
- Una métrica de appeal o de staging validada.
- Los mínimos de hold de Williams (5 cuadros, 12 en un gag). Salen de un OCR degradado: confianza baja.
