# QA de render para motion graphics

Checklist de verificación sobre el video renderizado. El escaneo de código (`audit_motion.py scan`) no ve el resultado: esto sí. Requiere `ffmpeg` y `ffprobe`.

## 1. Hoja de contacto

Un frame por segundo en una grilla, para ver de un vistazo composición, paleta y consistencia entre planos:

```bash
ffmpeg -i render.mp4 -vf "fps=1,scale=480:-1,tile=6x4" -frames:v 1 contacto.png
```

Revisá: ¿hay un protagonista claro en cada frame? ¿La paleta es la del DESIGN.md? ¿Cambia la temperatura de color entre planos?

## 2. Frames de corte y de aterrizaje

Extraé los frames alrededor de cada corte y de cada título que aterriza (ajustá los tiempos):

```bash
ffmpeg -ss 00:00:04.9 -i render.mp4 -frames:v 6 corte_%02d.png
```

Revisá: pose de referencia en el primer y último frame de cada elemento ilustrado, contactos (¿se tocan donde deben?), pivotes (¿la rotación sale de la articulación?), texto legible, sin recortes fuera de zona segura.

## 3. Revisión a 0,5x

```bash
ffmpeg -i render.mp4 -filter:v "setpts=2.0*PTS" -an lento.mp4
```

A media velocidad se ve lo que a velocidad real se intuye: parpadeos, morphing, manos y ojos (en video generativo), estroboscopia en movimientos rápidos sin blur, títulos que siguen moviéndose cuando deberían estar quietos.

## 4. Quietud después de aterrizar

Para verificar que un título está realmente quieto durante el hold, compará dos frames del hold:

```bash
ffmpeg -ss 00:00:03.0 -i render.mp4 -frames:v 1 a.png
ffmpeg -ss 00:00:03.8 -i render.mp4 -frames:v 1 b.png
ffmpeg -i a.png -i b.png -filter_complex "blend=all_mode=difference,format=gray" -frames:v 1 diff.png
```

`diff.png` tiene que ser negro en la zona del título.

## 5. Prueba sin sonido

Mirá la pieza muteada de principio a fin. ¿Se entiende la idea? ¿El texto aguanta solo? Si no, el problema es de guion, no de mezcla.

## 6. Sincronía y ritmo

- Generá la grilla esperada: `python3 scripts/audit_motion.py beats --bpm <BPM> --fps <fps> --n <golpes>`.
- Verificá en el editor o con frames extraídos que cada impacto visual cae en su frame y que el SFX pica un frame después.
- Que no se repita el mismo SFX en cortes consecutivos.

## 7. Loudness

```bash
ffmpeg -i render.mp4 -af ebur128=peak=true -f null - 2>&1 | tail -n 12
```

Objetivo (salvo DESIGN.md): integrado −14 LUFS (redes), true peak ≤ −1 dBTP. Para normalizar:

```bash
ffmpeg -i render.mp4 -af loudnorm=I=-14:TP=-1:LRA=11 -c:v copy final.mp4
```

## 8. Celular

Mirá el render en un celular real o en un viewport de 390 px de ancho. Revisá tamaño de texto, contraste y que nada importante quede bajo la UI de la red (zonas seguras del DESIGN.md).

## 9. Juez visual (opcional, TypeSafe)

Con los frames del paso 2 achicados a 640 px de ancho:

```bash
ffmpeg -ss 00:00:04.9 -i render.mp4 -frames:v 1 -vf scale=640:-1 frames/corte_01.png
python3 scripts/audit_motion.py juez frames/*.png
```

Requiere `TYPESAFE_API_KEY` y que el usuario haya aceptado enviar los frames a `api.typesafe.ai`. Complementa la revisión humana; no la reemplaza.

## 10. Segunda pasada en frío

Una última vista completa, a velocidad real, con una sola pregunta: "¿qué transición sigue pareciendo de plantilla?". Si encontrás una, reemplazala por un corte con intención, una pausa o un movimiento motivado, y volvé a renderizar solo ese tramo.
