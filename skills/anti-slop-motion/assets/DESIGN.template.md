# DESIGN.md · <nombre de la pieza>

> Contrato visual y cinético. Se fija antes del primer frame y se respeta hasta el render final.
> Reemplazá todo lo que está entre < >. Borrá las líneas que no apliquen; no las dejes con valores genéricos.

## Brief

- Qué es: <producto / idea en una oración>
- Para quién y dónde se ve: <ej. Instagram Reels, celular, sin sonido el 80% del tiempo>
- Duración: <ej. 15 s>
- Formato: <1920×1080 16:9 | 1080×1920 9:16 | 1080×1080 1:1> · <30 | 60> fps
- Una sola idea que tiene que quedar: <…>

## Paleta

| Rol | Hex | Uso |
|---|---|---|
| Fondo | <#…> | |
| Texto principal | <#…> | contraste ≥ 4,5:1 sobre el fondo |
| Acento | <#…> | máximo 10% de la superficie |
| Apoyo | <#…> | |

Degradados: <ninguno | de #… a #…, ángulo, dónde>

## Tipografía

- Títulos: <familia, peso, tracking>
- Texto: <familia, peso>
- Tamaño mínimo en pantalla: <ej. 48 px a 1080p vertical>
- Por qué estas y no las de siempre: <una línea>

## Forma

- Radios: <0 | 8 px | …>
- Grilla y márgenes: <columnas, márgenes>
- Zona segura: <ej. 9:16 → 250 px libres arriba y 340 px abajo para la UI de la red>
- Íconos / ilustración: <estilo, trazo, set propio o no>

## Movimiento

| Rol | Curva | Duración | Notas |
|---|---|---|---|
| Entrada protagonista | <expo.out> | <700 ms> | |
| Entrada apoyo | <power4.out> | <500 ms> | stagger <80 ms>, solape 40% |
| Salida | <power3.in> | <~50% de la entrada> | |
| UI / microinteracción | <cubic-bezier(0.05,0.7,0.1,1)> | < 300 ms | |
| Resorte (si hay) | damping ratio <0.8> | | solo posición/escala |

- Hold después de aterrizar un título: <1,2 s>
- Cámara: <fija | push-in motivado en el beat X>
- Motion blur: <sí, en desplazamientos de más de N px por frame>
- Cortes: <dónde hay corte seco y por qué>

## Audio

- Música: <tema / BPM>
- Grilla: golpe i → frame round(i × fps × 60 / BPM) + offset <n>
- SFX: pico 1 frame después del impacto visual, 3–6 dB sobre la base, 2–3 tomas que rotan
- Loudness final: <−14 LUFS integrado para redes | −16 | −23 broadcast>, true peak ≤ −1 dBTP

## Nunca

- <ej. Nada de degradado violeta ni brillo neón>
- <ej. Ningún título queda flotando o latiendo después de entrar>
- <ej. Ningún texto ni logo generado por un modelo de video>
- <…>
