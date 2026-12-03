# Los 12 principios, operativos

Para cada uno: qué es en términos que se pueden programar, cómo se hace con `vida.js`, cómo lo mide `principios medir`, y los errores típicos. Las procedencias de los números están en [numeros.md](numeros.md).

Lasseter (SIGGRAPH 1987) separa dos grupos, y la separación sirve para trabajar:
- **Dramaturgia** (se decide mirando la idea): timing, anticipación, staging, follow-through, overlap, exageración, acción secundaria, appeal.
- **Geometría del cuadro** (se programa y se mide): squash & stretch, slow in/out, arcos, pose a pose.

Contenido:
1. Squash & stretch
2. Anticipación
3. Staging
4. Straight ahead y pose a pose
5. Follow-through y overlapping action
6. Slow in / slow out
7. Arcos
8. Acción secundaria
9. Timing
10. Exageración
11. Solid drawing (peso y volumen)
12. Appeal
13. Objetos sin cara: cómo se ven vivos

---

## 1. Squash & stretch

**Qué es.** El objeto se deforma conservando el volumen: si se estira en un eje, afina en el otro (en 2D, `sx · sy = 1`). El eje largo sigue a la dirección del movimiento; el aplastado aparece en el contacto.

**En código.**
- `V.estiramiento(V.vel(pos, t))` da el estiramiento por velocidad con saturación (Garcia 2008) y el ángulo; pasalo como `estira` en `V.aplicar`.
- `V.aplastar(t, tImpacto)` aplasta en el contacto y recupera con un resorte.
- Para algo rígido (un logo, una tarjeta) no hace falta deformar: Luxo Jr. hace squash plegándose sobre su bisagra. Un objeto con partes puede "aplastarse" acercándolas y "estirarse" separándolas.

**Se mide.** `Squash & stretch: conserva el área` (el área cambia más de 10 % mientras hay deformación) y `Saltos estroboscópicos` (el objeto avanza más que su propio tamaño en un cuadro y no se estira).

**Errores.** Escalar en un solo eje (se infla o se achica en vez de deformarse). Deformar en la dirección equivocada (el eje largo de costado al movimiento). Deformar texto que hay que leer. Deformar todo en una pieza seria: el squash es un registro, no un adorno.

**Regla de Lasseter que vale oro sin motion blur:** si entre dos cuadros las posiciones no se tocan, el ojo ve dos objetos (estroboscopía). Estiralo en la dirección del movimiento hasta que se toquen. Con el motion blur de `toma render` no hace falta.

## 2. Anticipación

**Qué es.** Un movimiento chico en contra antes del principal, que prepara al público. Hay un trade-off explícito en Lasseter: si el público está preparado, la acción puede ser muy rápida; si no, hay que alargar la anticipación o frenar la acción.

**En código.** `V.accion(t, t0, d, desde, hasta, { anticipa: 0.06, prep: 0.16 })`: la preparación ocurre antes de `t0`, así la acción principal sigue cayendo en el beat. También anticipa la forma: aplastarse antes de saltar (la pelota de `pruebas/vivo.html`). `V.caricatura(f)` agrega anticipación y pasada a cualquier movimiento ya hecho, proporcionales a su aceleración.

**Se mide.** `Anticipación` (info en motion): retrocede más de 2 % del recorrido durante 2+ cuadros. En registro `ui` es alerta: una interfaz que retrocede antes de responder se siente lenta.

**Errores.** Anticipar todo (se vuelve un tic). Anticipar movimientos lentos o chicos (no hace falta). Anticipar tan largo que se lee como otra acción. Correr el beat: la anticipación va antes del beat, no lo empuja.

## 3. Staging

**Qué es.** Una idea por vez, presentada de forma que no se pueda leer de otra manera. La regla de contraste es medible: en una escena quieta el ojo va a lo que se mueve; en una escena agitada, a lo que está quieto. En Luxo Jr. los dos personajes nunca hacen una acción importante a la vez.

**En código.** No hay función: es orden. Escalá las entradas en el tiempo, dejá quieto lo que no protagoniza, usá la cámara (`M.camara` en toma) para encuadrar.

**Se mide.** `Staging: una idea por vez`: fracción de cuadros con 3+ objetos moviéndose fuerte a la vez (lo que se mueve rígido junto cuenta como uno).

**Errores.** Todo entra a la vez. Un fondo que se mueve tanto como el protagonista. Silueta confusa: si lo pintás de negro, ¿se entiende qué es y qué hace?

## 4. Straight ahead y pose a pose

**Qué es.** Pose a pose: se definen los extremos y después cómo se va de uno a otro. Straight ahead: se avanza cuadro a cuadro (fuego, agua, caos). En código, "pose a pose" son claves con curvas; "straight ahead" es una simulación.

**En código.** Pose a pose: `M.claves` (toma) o `V.accion`. Straight ahead: simulación de paso fijo hecha una vez al cargar (`V.seguidor` ya lo hace) y muestreada en `seek`.

**Errores.** Simular algo que tiene que caer exacto en un beat (la simulación no sabe del beat). Animar con claves algo que tiene que verse caótico (sale demasiado ordenado).

## 5. Follow-through y overlapping action

**Qué es.** Nada se detiene de golpe. Las partes sueltas siguen moviéndose después de que el cuerpo para, y se asientan **en proporción a su peso**. Las partes no arrancan ni paran en el mismo cuadro: los pies de Wally B. salen con 1–2 cuadros de diferencia; los brazos de Luxo Jr. se cierran 2 cuadros después de que la base toca el piso. Una acción no termina del todo antes de que empiece la siguiente.

**En código.**
- `V.seguir(f, t, 0.05)`: la parte liviana repite al líder con retraso.
- `V.seguidor(objetivo, { f, zeta, r })`: un resorte de segundo orden que persigue al líder. Menos frecuencia = más pesado y más arrastre.
- `V.accion(..., { pasada: 0.06 })`: llega pasándose un 6 % y vuelve. `V.pasadaAlLlegar` (Ebberts) agrega la pasada desde la velocidad de llegada.

**Se mide.** `Overlap: las partes no arrancan y paran en el mismo cuadro` (3+ objetos distintos con el mismo inicio y fin), `Follow-through: pasadas dentro de rango`, `Rebote en todo`, `Llegadas: nada se clava en seco`.

**Errores.** Todo para en el mismo cuadro (sin overlap). Rebote en todo (el follow-through es un acento). Pasada en opacidad o color (no tiene masa: ζ = 1). Que lo liviano se asiente antes que lo pesado.

## 6. Slow in / slow out

**Qué es.** Más cuadros cerca de las poses extremas y pocos en el medio: el objeto acelera al salir y desacelera al llegar. Matemáticamente, continuidad de segundo y tercer orden (Lasseter). Es el único principio con un experimento controlado: Dragicevic et al. 2011 midió menos error de seguimiento con slow in/out (0,28) que con velocidad constante (0,49).

**En código.** Curvas por rol: `M.curva.entrada` / `V.desacelera` para lo que llega, `M.curva.salida` / `V.acelera` para lo que se va, `V.minJerk` para un viaje entre dos poses. Lineal solo para rotaciones continuas, contadores o progreso.

**Se mide.** `Slow in / slow out: nada a velocidad constante` (CV de la rapidez interior < 0,12), `Spacing sin quiebres` (la rapidez salta más de 45 % de la máxima en un cuadro: dos claves encadenadas con curvas que no empalman). En el gráfico de espaciado: puntos equidistantes = lineal; puntos que se juntan en las puntas = slow in/out.

**Errores.** Una sola curva para todo. Ease-in en una entrada (arranca lento justo cuando hay que mirar). Encadenar claves que frenan a cero en el medio de un gesto continuo.

## 7. Arcos

**Qué es.** Lo orgánico viaja en arco; lo mecánico, recto. Lasseter: si el mismo spline controla camino y tiempo, cuanto más rápida la acción, más plano el arco. Hay que separar el camino del timing. Aun en un movimiento recto, el objeto rota un poco.

**En código.** `V.arco(a, b, comba)` o `V.camino([p0, c1, c2, p1])` devuelven una función del progreso por longitud de arco; aplicale la curva de tiempo que quieras: `camino(V.minJerk(p))`. Una rotación leve en una traslación da vida a un objeto rígido.

**Se mide.** `Arcos: lo grande no viaja todo en línea recta` (alerta si 3+ movimientos grandes son todos rectos; info si algunos). Los reacomodos de layout y los objetos mecánicos van rectos con derecho: si es eso, decilo.

**Errores.** Arcos en todo (una tarjeta de UI que se reordena en parábola se ve borracha). Arco hecho animando x e y con curvas distintas sin pensar el camino (sale una S rara).

## 8. Acción secundaria

**Qué es.** Una acción que refuerza la principal sin competir con ella. Si compite o domina, está mal elegida o mal escenificada. Va antes o después de la principal: en el medio pasa desapercibida.

**En código.** `V.secundaria(t, tPrincipalLlega)`: entra cuando la principal se apoya, con menos amplitud. Ejemplos: la etiqueta que se acomoda cuando la tarjeta ya llegó; el brillo que pasa después del golpe; la sombra que acompaña.

**Se mide.** Indirectamente por `Staging` (si la secundaria se mueve tan fuerte como la principal, compite) y `Overlap`.

**Errores.** Secundaria tan grande como la principal. Secundaria en el mismo instante que la principal.

## 9. Timing

**Qué es.** La cantidad de cuadros de una acción dice qué significa. Lasseter: el peso depende del espaciado, no de las poses. La tabla de giro de cabeza (Whitaker & Halas, citada por Lasseter) va de "golpeado por una fuerza tremenda" (0 intercalados) a "estira un músculo dolorido" (10). Ver [numeros.md](numeros.md).

**En código.** `V.duracion('orden')`, `V.duracion('considerar')`… y `V.duracionPorDistancia(px)` para que lo lejano tarde más.

**Se mide.** `Lectura del timing` (qué comunica cada duración), `Timing: no todo con la misma curva y duración`, `Duración según distancia`, `Salidas más cortas que entradas`; en UI, `duraciones ≤ 400 ms`.

**Errores.** Todo dura 0,6 s. Salidas tan largas como entradas. Recorridos de 80 y de 700 px en el mismo tiempo.

## 10. Exageración

**Qué es.** Ir a la esencia de la acción y empujarla, de forma pareja en toda la pieza: un solo elemento exagerado en una escena realista sobresale (Lasseter).

**En código.** `V.caricatura(f, { k })` (Wang et al. 2006): empuja anticipación y pasada en proporción a la aceleración. k 0,3 ≈ 5 % del recorrido; k 1 ≈ 18 %, ya es caricatura. Más amplitud en las poses clave, no en todo el recorrido.

**Se mide.** No hay métrica de "cuánto es bastante". Lo que sí se mide es la coherencia: `Rebote en todo`, pasadas fuera de rango, `Squash & stretch` que no conserva el área.

**Errores.** Exagerar un elemento y el resto no. Exagerar lo que no importa.

## 11. Solid drawing (peso y volumen)

**Qué es.** En dibujo, formas con volumen y peso creíbles. En motion graphics se traduce a dos cosas medibles: el volumen se conserva al deformar, y todo lo de una escena responde a la misma física (la misma gravedad, la misma rigidez para objetos parecidos).

**En código.** `V.caida(t, { g, e })` con el mismo `g` para todo lo que cae en la escena; resortes con la misma `frec` para objetos del mismo "material".

**Se mide.** `Squash & stretch: conserva el área`. La percepción de masa a partir del movimiento es heurística (no hay fórmula de duración → peso); lo que sí se nota es la incoherencia entre objetos.

## 12. Appeal

**Qué es.** Que dé ganas de mirarlo: formas claras, siluetas legibles, nada de simetría de espejo ("gemelos": las dos manos haciendo lo mismo). En motion: variedad de ritmos y tamaños, nada idéntico.

**Se mide.** No tiene métrica publicada. Se juzga mirando: la hoja de contacto (`toma stills`), el gráfico de espaciado y un render. Las señales que el medidor sí da: stagger de paso fijo y duraciones idénticas (gemelos en el tiempo).

---

## 13. Objetos sin cara: cómo se ven vivos

Luxo Jr. es el ejemplo canónico: una lámpara sin cara que piensa. Lo que hace que un logo, una tarjeta o un botón parezcan tener intención:

1. **La acción tiene causa.** Algo se mueve porque otra cosa lo empuja, lo llama o choca (causa y efecto; la reacción llega 1–3 cuadros después).
2. **Mira antes de actuar.** Una pausa con una leve orientación hacia el destino (un giro de 2–4°, un estirón) antes de ir: la anticipación como pensamiento.
3. **El peso se ve en el espaciado.** Pesado: arranca lento, llega firme, poco rebote. Liviano: arranca rápido, se pasa y oscila.
4. **Partes que llegan desfasadas.** Si el objeto tiene partes (ícono + texto, tarjeta + etiqueta), que no lleguen juntas.
5. **Quietud con intención.** Cuando llega, se queda quieto: un título que respira en loop no está vivo, está ansioso. El "moving hold" (una deriva mínima) es para personajes, no para títulos.
