---
name: principios-animacion
description: Aplica los 12 principios de animación de Disney y Pixar (squash & stretch, anticipación, staging, follow-through y overlap, slow in/out, arcos, acción secundaria, timing, exageración, peso, appeal) a animaciones web en HTML, CSS, JS, GSAP o Web Animations, y los mide cuadro a cuadro sobre la animación real. Trae vida.js, con los principios como funciones puras del tiempo, y un medidor que detecta movimiento lineal, cosas que se clavan en seco, todo moviéndose a la vez, rebote en todo, escala desde cero o falta de arcos, y genera un gráfico de espaciado para mirar. Usala siempre que alguien quiera animar algo o dar vida a un objeto, un logo, una tarjeta, un ícono o un personaje; cuando pida easing, springs, rebotes, transiciones, microinteracciones o tipografía cinética; o cuando diga que una animación se ve robótica, trabada, rígida, sin peso, sin vida, genérica, "como de plantilla" o "hecha con IA", aunque no nombre los principios.
license: MIT
metadata:
  version: "0.1.0"
  idioma: es-AR
---

# principios-animacion

Los 12 principios no se aplican recitándolos: se aplican decidiendo cuáles importan en esta pieza, programándolos como funciones del tiempo y midiendo si el resultado se mueve como se pensó. Esta skill trae las dos herramientas para eso, y las referencias con los números y su procedencia.

| Herramienta | Para qué |
|---|---|
| `kit/vida.js` | los principios como funciones puras de t: anticipación, pasada, arcos, squash con área constante, overlap, caída, filtro de caricatura. API en [references/vida-api.md](references/vida-api.md) |
| `scripts/principios.mjs medir` | muestrea la animación cuadro a cuadro y mide cada principio; deja `.principios/espaciado.png` y `.principios/medicion.json` |
| [references/principios.md](references/principios.md) | los 12, operativos: qué son, cómo se programan, cómo se miden, errores típicos, cómo dar vida a un objeto sin cara |
| [references/numeros.md](references/numeros.md) | duraciones por intención, registros UI y motion, ζ y pasada, curvas de plataforma, estudios, y qué es canon, plataforma, estudio o propuesta |

```bash
node <carpeta de esta skill>/scripts/principios.mjs kit <proyecto>        # copia vida.js
node <carpeta de esta skill>/scripts/principios.mjs medir <archivo|carpeta|url> [--registro motion|ui]
```

El medidor necesita Playwright en el proyecto (`npm i -D playwright && npx playwright install chromium`; en un proyecto de toma ya está). Controla el reloj con `window.__toma.seek(t)`, `window.__seek(t)` + `window.__duracion`, GSAP (`globalTimeline`) o Web Animations (que cubre las animaciones y transiciones de CSS). Si la animación es un `requestAnimationFrame` que acumula estado, no se puede muestrear: reescribila como función de t, que es lo que hace falta para que sea reproducible de todos modos.

## Cómo trabajar

1. **Registro.** ¿Es interfaz (`ui`: responde a un input, se repite mil veces, tiene que ser corta y sin teatro) o pieza (`motion`: promo, logo, intro, video, donde el movimiento es el contenido)? Cambian los rangos: ver la tabla de registros en [numeros.md](references/numeros.md).
2. **Intención antes que curvas.** Para cada movimiento importante, escribí en una línea qué tiene que comunicar ("la tarjeta llega firme", "el ícono duda y después salta"). De ahí salen la duración (`V.duracion('orden')`), el peso (cuánto arrastre y pasada) y si hace falta anticipación.
3. **Elegí los principios que trabajan en esta pieza**, no los 12. Para objetos y UI suelen ser: slow in/out, timing, overlap, staging y follow-through. Squash, arcos y anticipación entran cuando hay masa, contacto o un gesto que leer. Exageración y appeal se deciden mirando.
4. **Programalo como función de t** con `vida.js` (o con lo que use el proyecto). Marcá con `data-anim="nombre"` lo que querés medir.
5. **Medí.** `principios medir`. Leé cada alerta con su dato.
6. **Mirá el gráfico de espaciado** (`.principios/espaciado.png`): leé la imagen. Puntos equidistantes = lineal; juntos en las puntas = slow in/out; la curva de rapidez muestra la pasada y lo que frena en seco.
7. **Corregí y volvé a medir** hasta que no queden alertas que no puedas justificar. Si una alerta es intencional (un choque en seco a propósito, un reacomodo de layout recto), decilo con el dato en vez de esquivar la medición.

## Gotchas

- **Lo que más delata una animación genérica es la uniformidad, no la falta de un principio:** todo dura 0,6 s, todo con la misma curva, todo entra a la vez, todo rebota. El medidor lo marca como `Timing`, `Overlap`, `Staging` y `Rebote en todo`. Variar por intención arregla más que agregar efectos.
- **La pasada es un acento.** Un rebote en cada elemento cancela el énfasis. Ponela en lo protagonista de cada beat, y nunca en opacidad ni color (no tienen masa: ζ = 1).
- **El stagger no hace que se entienda mejor** (Chevalier 2014). Usalo para mostrar orden o jerarquía; un stagger de paso fijo en todo es plantilla.
- **La anticipación no va en UI.** Una interfaz que retrocede antes de responder se siente lenta. En una pieza, va antes del beat: `V.accion` la pone antes de `t0` para que el golpe siga cayendo en el tiempo.
- **Los arcos no van en todo.** Lo orgánico viaja en arco; un reacomodo de layout, un cursor o un objeto mecánico van rectos.
- **El squash conserva el área.** Escalar un solo eje no es squash, es inflar. Y no se deforma texto que hay que leer.
- **Un título que llegó se queda quieto.** El "moving hold" (deriva mínima) es para personajes. En un título, respirar en loop es ansiedad, no vida.
- **El canon casi no da porcentajes.** Los rangos de pasada, squash y anticipación de esta skill son, en su mayoría, propuesta. [numeros.md](references/numeros.md) dice cuáles: si tu ojo dice otra cosa, gana tu ojo, y decí por qué.

## Con toma

Si estás armando un video con la skill `toma`, esta skill trabaja adentro de su proyecto: `toma init` copia `vida.js` cuando encuentra esta skill instalada, y `toma check` suma el resultado de `principios medir` (registro `motion`). El medidor usa `window.__toma.seek`, así que mide exactamente lo que se va a renderizar.

## Antes de entregar

Copiá esta lista y completala:

```
- [ ] Registro elegido (ui / motion) y por qué
- [ ] Intención escrita para cada movimiento importante
- [ ] principios medir: sin alertas, o cada alerta restante justificada con su dato
- [ ] Miré .principios/espaciado.png y coincide con la intención
- [ ] Nada a velocidad constante salvo rotaciones continuas, contadores o progreso
- [ ] Pasadas solo en lo protagonista; opacidad y color sin rebote
- [ ] Las partes de un mismo objeto no llegan en el mismo cuadro
```
