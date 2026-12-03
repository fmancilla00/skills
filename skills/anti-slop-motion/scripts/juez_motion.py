"""Capa opcional de juicio visual con TypeSafe (Jev) sobre frames renderizados.

El escaneo estático mira el código; esto mira el resultado: ¿hay un protagonista claro?,
¿hay texto deformado, cortado o sobre una cara?, ¿cayó en violeta y vidrio esmerilado?
Jev da juicios atómicos por frame; el código decide qué es alerta.

Costo: una sola request con todos los frames en el estado (se leen y se cobran una vez)
y seis preguntas por frame. Jev cobra solo tokens de entrada; el uso real se imprime.
Las imágenes en TypeSafe están en etapa "dreamer-ready": sirven para prototipar y la
precisión puede cambiar entre versiones. Tomalo como segunda opinión, no como veredicto.

Requiere TYPESAFE_API_KEY. Opcional: TYPESAFE_MODEL (por defecto jev-latest; imágenes
desde jev-1.13). Sin dependencias externas.
"""

import base64
import json
import os
import urllib.error
import urllib.request
import uuid

API_URL = "https://api.typesafe.ai/v1/systemone"
PRECIO_USD_POR_MTOK = 0.042
SI, NO = 0.7, 0.3
MAX_FRAMES = 12
MAX_BYTES_FRAME = 1_500_000  # extraé frames chicos: ffmpeg ... -vf scale=640:-1

# ---------------------------------------------------------------------------
# Preguntas. Todo lo que se audita o se ajusta está en este bloque.
# Cada una recibe la ruta del frame en el estado, por ejemplo `frames.f3`.
# ---------------------------------------------------------------------------

PREGUNTAS = {
    "protagonista": lambda f: {
        "type": "noul",
        "instructions": f"Is there one element in `{f}` that clearly draws the eye before anything else?",
        "criteria": {
            "true": "A single title, product, person or shape dominates by size, contrast or position.",
            "false": "Several elements compete with similar size and contrast, or nothing stands out.",
        },
    },
    "texto_deformado": lambda f: {
        "type": "noul",
        "instructions": f"Does any text in `{f}` have warped, melted, merged or misspelled letters?",
        "criteria": {
            "true": "At least one word looks like generated pseudo-text or has broken letterforms.",
            "false": "All text is cleanly set, or there is no text in the frame.",
        },
    },
    "texto_cortado": lambda f: {
        "type": "noul",
        "instructions": f"Is any text or logo in `{f}` cut off by the edge of the frame?",
        "criteria": {
            "true": "Part of a word or logo is outside the frame.",
            "false": "Every word and logo is fully inside the frame, or there is none.",
        },
    },
    "texto_sobre_cara": lambda f: {
        "type": "noul",
        "instructions": f"Does text in `{f}` cover part of a person's face?",
        "criteria": {
            "true": "Letters overlap the eyes, nose or mouth of a person.",
            "false": "No text touches a face, or there is no person in the frame.",
        },
    },
    "fondo_violeta": lambda f: {
        "type": "noul",
        "instructions": f"Is the background of `{f}` mainly a purple, violet or indigo gradient?",
        "criteria": {
            "true": "Most of the background is a gradient in purple, violet or indigo tones.",
            "false": "The background is another color, a photo, or a flat neutral.",
        },
    },
    "vidrio_neon": lambda f: {
        "type": "noul",
        "instructions": f"Does `{f}` show translucent frosted-glass cards with glowing edges?",
        "criteria": {
            "true": "There are semi-transparent blurred panels with a neon or glowing outline.",
            "false": "Panels, if any, are opaque or flat, without glow.",
        },
    },
}

# Tabla de decisión: (qué cuenta como problema, cuántos frames con problema disparan alerta).
# "si_alto": el problema es que la respuesta sea sí. "no_bajo": el problema es que sea no.
REGLAS = {
    "protagonista":     ("no_bajo", 0.34, "Frames sin protagonista claro", "Un protagonista por beat: subí escala o contraste del principal, bajá el resto."),
    "texto_deformado":  ("si_alto", 0.0, "Texto deformado", "Componé la tipografía en vector encima; nunca la generes con un modelo de video."),
    "texto_cortado":    ("si_alto", 0.0, "Texto o logo cortado por el borde", "Respetá márgenes y zonas seguras del DESIGN.md."),
    "texto_sobre_cara": ("si_alto", 0.0, "Texto sobre caras", "Mové el texto a una zona limpia del plano."),
    "fondo_violeta":    ("si_alto", 0.49, "Fondo con degradado violeta", "Ignoralo si es color de marca en el DESIGN.md."),
    "vidrio_neon":      ("si_alto", 0.49, "Vidrio esmerilado con brillo", "Ignoralo si el DESIGN.md lo eligió."),
}

# ---------------------------------------------------------------------------


def construir(rutas):
    if len(rutas) > MAX_FRAMES:
        raise ValueError(f"máximo {MAX_FRAMES} frames por request; elegí los de corte y aterrizaje")
    estado, assets, preguntas, nombres = {"frames": {}}, {}, {}, {}
    for i, ruta in enumerate(rutas, 1):
        ext = os.path.splitext(ruta)[1].lower().lstrip(".")
        if ext not in ("png", "jpg", "jpeg"):
            raise ValueError(f"{ruta}: solo PNG o JPEG")
        with open(ruta, "rb") as fh:
            datos = fh.read()
        if len(datos) > MAX_BYTES_FRAME:
            raise ValueError(f"{ruta}: {len(datos) // 1024} KB; achicalo (ffmpeg -i in.png -vf scale=640:-1 out.png)")
        ref = f"frame-{uuid.uuid4()}"
        assets[ref] = {"type": "image", "format": "jpg" if ext == "jpeg" else ext,
                       "data_base64": base64.b64encode(datos).decode("ascii")}
        clave = f"f{i}"
        estado["frames"][clave] = ref
        nombres[clave] = ruta
        for q, fabrica in PREGUNTAS.items():
            preguntas[f"{q}__{clave}"] = fabrica(f"frames.{clave}")
    modelo = os.environ.get("TYPESAFE_MODEL", "jev-latest")
    return {"model": modelo, "state": estado, "questions": preguntas, "assets": assets}, nombres


def resumen_payload(payload):
    """El payload sin el base64, para mostrarlo o loguearlo."""
    copia = dict(payload)
    copia["assets"] = {k: {**v, "data_base64": f"<{len(v['data_base64'])} chars>"} for k, v in payload["assets"].items()}
    return copia


def enviar(payload, timeout=120):
    clave = os.environ.get("TYPESAFE_API_KEY")
    if not clave:
        raise RuntimeError("falta TYPESAFE_API_KEY")
    req = urllib.request.Request(
        API_URL, data=json.dumps(payload).encode("utf-8"), method="POST",
        headers={"Authorization": f"Bearer {clave}", "Content-Type": "application/json",
                 "TypeSafe-Danger-Zone-Images": "true"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:400]}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"sin conexión con la API: {e.reason}") from None


def evaluar(respuesta, nombres):
    answers = respuesta["answers"]
    chequeos = []
    for q, (modo, umbral, titulo, consejo) in REGLAS.items():
        problemas, dudosos = [], []
        for clave, ruta in nombres.items():
            p = answers[f"{q}__{clave}"]["noul"]
            problema = p >= SI if modo == "si_alto" else p <= NO
            if problema:
                problemas.append({"archivo": ruta, "linea": "-", "match": f"p={p:.2f}", "nota": None})
            elif NO < p < SI:
                dudosos.append({"archivo": ruta, "linea": "-", "match": f"p={p:.2f} (sin decidir)", "nota": None})
        frac = len(problemas) / len(nombres)
        estado = "alerta" if problemas and frac > umbral else ("info" if problemas or dudosos else "ok")
        chequeos.append({"clave": f"juez_{q}", "titulo": f"{titulo} (juez)", "estado": estado,
                         "valor": f"{len(problemas)}/{len(nombres)} frames", "detalle": None,
                         "hallazgos": problemas + dudosos, "consejo": consejo})
    tokens = respuesta.get("usage", {}).get("input_tokens", 0)
    return {"archivos": len(nombres), "alertas": sum(1 for c in chequeos if c["estado"] == "alerta"),
            "chequeos": chequeos,
            "juez": {"modelo": respuesta.get("model"), "preguntas": len(answers), "tokens_entrada": tokens,
                     "costo_usd": round(tokens * PRECIO_USD_POR_MTOK / 1e6, 6)}}
