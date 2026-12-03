# Skills anti-slop

[Agent Skills](https://agentskills.io) para sacarle el "AI slop" a lo que producen los agentes: textos en español rioplatense, reglas de motion graphics, los 12 principios de animación medidos cuadro a cuadro y una herramienta completa para hacer videos de motion de una sola toma.

Las dos skills anti-slop siguen la misma arquitectura de tres compuertas:

1. **Calibración previa**: fijar voz y variante (texto) o un `DESIGN.md` (motion) antes de producir.
2. **Reglas estructurales por dominio**: ritmo, sintaxis y contratos numéricos, no listas de palabras prohibidas.
3. **Verificación externa determinista**: scripts en Python que miden en lugar de dejar que el modelo se califique solo.

| Skill | Para qué |
|---|---|
| [`anti-slop-texto`](skills/anti-slop-texto) | Escribir, editar y auditar prosa en español rioplatense (voseo). Detecta carraspeos, falsos contrastes, gerundios de consecuencia, grasa en -mente, léxico de folleto, calcos, tuteo colado, formato de relleno y ritmo monótono. |
| [`toma`](skills/toma) | Videos cortos de motion como una sola toma continua en HTML. CLI para armar el proyecto (`toma init`), medir referencias (`toma referencia`) y música (`toma musica`: tempo, compases, drop), capturar UI real, sortear looks fuera de los defaults, generar efectos (síntesis propia o grabaciones) y pasarlos por un bus de mezcla fijo a −14 LUFS (`toma sonido`), medir continuidad, quietud, títulos que flotan y legibilidad (`toma check`) y renderizar con motion blur real a 1080p o 4K60. |
| [`principios-animacion`](skills/principios-animacion) | Los 12 principios de animación de Disney y Pixar aplicados a animación web (HTML, CSS, GSAP, Web Animations). `vida.js` los trae como funciones puras del tiempo: anticipación, pasada, arcos, squash con área constante, overlap, caída, filtro de caricatura. `principios medir` muestrea la animación cuadro a cuadro, mide cada principio con umbrales de procedencia declarada (canon, plataforma, estudio o propuesta) y dibuja un gráfico de espaciado. Registros `ui` y `motion`. |
| [`anti-slop-motion`](skills/anti-slop-motion) | Animación en Remotion, GSAP/HyperFrames, Motion, CSS, SVG, Lottie y prompts de video generativo. Curvas por rol, resortes, staggers, quietud, pivotes y contacto, grilla de audio y QA de render. |

## Instalación

Con [skills.sh](https://skills.sh) (funciona con Claude Code, Cursor, Codex y otros agentes):

```bash
npx skills add fmancilla00/skills
```

Una sola:

```bash
npx skills add fmancilla00/skills --skill anti-slop-texto
```

`toma` necesita Node 18+; cada proyecto instala Playwright, pngjs y ffmpeg-static por npm. Para tenerlo como comando: `node ~/.claude/skills/toma/cli/toma.mjs instalar-comando` (ajustá la ruta a donde quedó instalada).

`principios-animacion` necesita Node 18+ y Playwright en el proyecto que mide (`npm i -D playwright && npx playwright install chromium`). Con `toma` instalada al lado, `toma init` incluye `vida.js` y `toma check` suma la medición de principios.

Manual en Claude Code: copiá la carpeta de la skill a `~/.claude/skills/` (global) o a `.claude/skills/` del proyecto.

## Uso de los auditores

Ambos scripts usan solo la biblioteca estándar de Python 3.8+.

```bash
python3 skills/anti-slop-texto/scripts/audit_texto.py borrador.md --genero general
python3 skills/anti-slop-motion/scripts/audit_motion.py scan src/
python3 skills/anti-slop-motion/scripts/audit_motion.py beats --bpm 120 --fps 30 --n 32
```

`--json` da salida estructurada y `--strict` devuelve código 1 si hay alertas, para usarlos en CI o en hooks.

### Juez semántico opcional con TypeSafe

Las regex encuentran candidatos, pero no pueden decidir si un contraste rebate algo que nadie dijo o si un frame tiene un protagonista claro. Para eso, los dos auditores pueden consultar a [Jev de TypeSafe](https://docs.typesafe.ai), un modelo que responde preguntas tipadas con probabilidades calibradas. Jev da los juicios y el código decide con umbrales fijos.

```bash
export TYPESAFE_API_KEY=...   # https://console.typesafe.ai/keys
python3 skills/anti-slop-texto/scripts/audit_texto.py borrador.md --juez
python3 skills/anti-slop-motion/scripts/audit_motion.py juez frames/*.png
```

- Una sola request por auditoría y solo se paga la entrada: un texto de 1.000 palabras cuesta alrededor de US$ 0,0002.
- El contenido se envía a `api.typesafe.ai`. Con `--juez-payload` (texto) o `--payload` (motion) ves exactamente qué se mandaría, sin enviarlo.
- Sin key, o si la API falla, los auditores siguen funcionando con sus reglas deterministas. El fallo se informa con código 2 y nunca se cuenta como un "no hay problema".
- Las preguntas y umbrales están en `scripts/juez_texto.py` y `scripts/juez_motion.py`.

## Estructura

```
skills/
├── toma/
│   ├── SKILL.md
│   ├── cli/          toma.mjs y lib/ (init, look, musica, referencia, capturar, sonido, check, render…)
│   ├── kit/          comp.html, motion.js, looks.json, DESIGN.md (lo que copia `toma init`)
│   └── references/   contrato.md
├── principios-animacion/
│   ├── SKILL.md
│   ├── kit/          vida.js
│   ├── references/   principios.md, numeros.md, vida-api.md
│   ├── scripts/      principios.mjs y lib/ (muestreo, metricas, grafico)
│   ├── pruebas/      piezas slop, viva y ui con sus alertas esperadas (`principios autoprueba`)
│   └── evals/        evals.json: prompts con y sin la skill y set de disparo
├── anti-slop-texto/
│   ├── SKILL.md
│   ├── references/   reglas.md, rioplatense.md
│   └── scripts/      audit_texto.py, juez_texto.py
└── anti-slop-motion/
    ├── SKILL.md
    ├── assets/       DESIGN.template.md
    ├── references/   reglas-motion.md, qa.md
    └── scripts/      audit_motion.py, juez_motion.py
```

## Licencia

MIT. Ver [LICENSE](LICENSE).
