---
name: anti-slop-texto
description: Escribe, edita y audita textos en español rioplatense (Argentina, con voseo) para sacarles el "AI slop" — carraspeos de arranque, falsos contrastes "no es X, es Y", gerundios de consecuencia, grasa en -mente, léxico de folleto, calcos del inglés, Title Case, negritas y viñetas de relleno, ritmo monótono y mezcla de tú con vos. Usala siempre que haya que redactar o revisar prosa en español para personas (posts, mails, newsletters, copys, notas, documentación, guiones, informes, bios) y también cuando alguien diga que un texto "suena a ChatGPT", "suena a IA", "está muy armado", "es genérico", o pida "humanizalo", "pasalo a argentino", "sacale el relleno", "hacelo más natural", aunque no diga "slop".
license: MIT
metadata:
  version: "1.0.0"
  idioma: es-AR
---

# Anti-slop para texto en español rioplatense

El slop no es una lista de palabras: es el texto que tiende al centro de la distribución. Sin datos concretos, con fórmulas seguras, el mismo ritmo en cada oración y un español "neutro" que no es de ningún lado. Las palabras delatoras cambian con cada modelo; los hábitos retóricos y rítmicos sobreviven. Por eso esta skill trabaja en tres compuertas y no se queda en reemplazar sinónimos.

El objetivo es prosa que una persona argentina escribiría sabiendo de qué habla. No es engañar detectores ni dejar un texto estéril ("slop limpio"). **Un falso positivo que aplana una buena oración es peor que una señal que sobrevive.**

## Compuerta 1 · Calibración (antes de escribir una línea)

Fijá estas cuatro cosas. Si el pedido no las dice, usá los valores por defecto y no preguntes salvo que cambie mucho el resultado.

1. **Variante**: español rioplatense con voseo (vos tenés, podés, mirá). Plural siempre *ustedes*, nunca *vosotros*. Detalles en [references/rioplatense.md](references/rioplatense.md).
2. **Registro y género**: informal, de marca, técnico, académico, correo, ficción. El género define qué reglas se aflojan (ver "Excepciones por género" en [references/reglas.md](references/reglas.md)).
3. **Ancla de voz**: si hay textos del autor (2 o 3 párrafos reales), leelos y copiá su largo de oración, su puntuación, su grado de humor y cómo arranca. La muestra manda sobre estas reglas.
4. **Datos bloqueados**: anotá los nombres propios, cifras, fechas, citas y ejemplos concretos del material fuente. Tienen que llegar intactos al texto final. Si te falta un dato, dejá un `[COMPLETAR: qué falta]` en lugar de inventarlo o diluirlo en una abstracción.

## Compuerta 2 · Escritura con reglas

Leé [references/reglas.md](references/reglas.md) antes de escribir o editar. Resumen de lo que más pesa:

- Cortá la primera oración si sirviera para cualquier tema. Terminá en el último hecho concreto, sin moraleja ni "en definitiva".
- Nada de contrastes contra un hombre de paja ("no es solo X, es Y"). Decí Y y mostralo.
- Gerundio al final de la oración ("…, logrando así…") → punto y oración nueva con sujeto y verbo conjugado.
- Adjetivo comodín (crucial, robusto, fundamental) → la cifra, el plazo o la consecuencia que lo justifica.
- Sujeto real: quién hizo qué. Nada de "se implementaron mejoras" ni "el mercado premia".
- Ritmo: mezclá oraciones de 4 a 7 palabras con otras largas. Que no todas midan 20.
- Formato: el que pide el canal. Un mail no lleva títulos ni negritas. Subtítulos con mayúscula solo al principio.

Cuando edites un texto ajeno, tocá lo que está mal y nada más. Si una oración ya funciona, dejala aunque contenga una palabra de la lista.

## Compuerta 3 · Auditoría externa (no te califiques a vos mismo)

Un modelo que se evalúa con una rúbrica se aprueba solo. La verificación la hace un script determinista:

```bash
python3 scripts/audit_texto.py texto.md --genero general
```

(La ruta del script es relativa a la carpeta de esta skill. Acepta archivo o `-` para leer de stdin; `--json` para salida estructurada; `--strict` para que falle con código 1 si hay alertas.)

Mide: variación de largo oracional (CV ≥ 0,55), legibilidad INFLESZ (55–75 en divulgación), densidad de -mente, gerundios de consecuencia, falsos contrastes, carraspeos, léxico de folleto, calcos, tuteo o vosotros colado, léxico de otras variantes, formato (negritas, viñetas, títulos, emojis, Title Case) y preguntas-remate.

Cómo usar el reporte:

1. Revisá cada alerta en contexto. El script marca candidatos, no condena: "no solo… sino también" puede estar bien, una pasiva puede ser la mejor opción.
2. Corregí lo que efectivamente suena a plantilla y volvé a correr el script.
3. **Segunda pasada en frío**: releé el texto entero como lector y preguntate "¿qué frase sigue sonando a plantilla?". Reemplazala por un dato, un ejemplo o un corte. Si no encontrás ninguna, terminaste.

No le muestres al usuario puntajes inventados ni una autoevaluación. Si corriste el script, podés mencionar las métricas reales.

### Juez semántico opcional (TypeSafe)

Hay casos que una regex no puede decidir: si un "no solo… sino" rebate algo que nadie dijo, si una pasiva esconde a alguien que importa, si la primera oración sirve para cualquier tema, si el cierre es moraleja, si un párrafo tiene algún dato verificable (la defensa contra el slop limpio). Para eso existe `--juez`, que le pregunta a Jev de [TypeSafe](https://typesafe.ai), un modelo externo que devuelve probabilidades calibradas:

```bash
python3 scripts/audit_texto.py texto.md --juez          # requiere TYPESAFE_API_KEY
python3 scripts/audit_texto.py texto.md --juez-payload  # muestra el request sin mandarlo
```

- **Es opcional.** Sin `TYPESAFE_API_KEY` no lo uses; la auditoría determinista alcanza.
- **El texto sale de la máquina** hacia `api.typesafe.ai`. Usalo solo si el usuario ya lo aceptó para este proyecto; si el texto tiene datos personales o privados, preguntá antes.
- **Costo casi nulo**: una sola request por auditoría, con el texto leído una vez y una pregunta por candidato. Un texto de 1.000 palabras ronda US$ 0,0002. El reporte imprime los tokens y el costo reales.
- **Decide el código, no Jev**: con p ≥ 0,7 el candidato se confirma; con p ≤ 0,3 se descarta; en el medio queda "sin decidir" y lo revisás vos. Las preguntas y umbrales están juntos en `scripts/juez_texto.py`.
- Si la API falla, el script lo informa como error (código 2) y deja el reporte determinista. Un fallo nunca cuenta como "no hay problema".

## Qué entregar

- Si pidieron escribir: el texto, en el formato del canal, sin preámbulo ("¡Claro! Acá tenés…") ni cierre ofreciendo más versiones.
- Si pidieron editar: el texto editado y, solo si suma, una lista corta de los cambios de fondo (no de cada coma).
- Si quedaron `[COMPLETAR: …]`, decilo en una línea.

## Ejemplo

Slop:
> En el vertiginoso mundo del software, el manejo de errores no es solo un detalle técnico, sino un pilar fundamental, garantizando así una experiencia robusta y fluida.

Editado:
> Tu app va a fallar en producción. La diferencia está en si pusiste un try/catch con reintento o si el usuario recibe un stack trace a las 2 de la mañana.

Qué cambió: se fue el carraspeo, el falso contraste, el gerundio de consecuencia y los tres adjetivos comodín; entró un sujeto (vos), un hecho concreto y una hora.
