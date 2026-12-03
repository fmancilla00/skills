#!/usr/bin/env python3
"""Auditor estático de slop en código de motion graphics, y calculadora de grilla de ritmo.

Marca candidatos, no condena: si algo está decidido en el DESIGN.md, ignoralo.
Sin dependencias externas (solo biblioteca estándar).

Uso:
    python3 audit_motion.py scan <rutas...> [--json] [--strict]
    python3 audit_motion.py beats --bpm 120 --fps 30 [--n 16] [--offset 0] [--json]
    python3 audit_motion.py juez frames/*.png [--payload] [--json] [--strict]   (TypeSafe, opcional)
"""

import argparse
import colorsys
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

EXTENSIONES = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".css", ".scss", ".html", ".vue", ".svelte", ".astro", ".svg"}
IGNORAR_DIRS = {"node_modules", ".git", "dist", "build", "out", ".next", ".cache", "coverage", "public/vendor"}

# Curvas "default" que, repetidas en todo, delatan slop cinético.
EASING_DEFAULT = {"power2.out", "power1.out", "ease-in-out", "easeinout", "ease", "easeout", "ease-out", "power2.inout", "easing.ease", "easing.inout(easing.ease)"}
FUENTES_DEFAULT = ["Inter", "Geist", "Space Grotesk", "Instrument Serif", "Poppins"]

EASE_PATRONES = [
    r"""\bease\s*:\s*["'`]([\w.()]+)["'`]""",                       # GSAP / Motion
    r"""\beasing\s*:\s*["'`]([\w.()-]+)["'`]""",                     # WAAPI / anime
    r"""\beasing\s*:\s*(Easing\.[\w.]+(?:\([^)]*\))?)""",            # Remotion
    r"""(cubic-bezier\([^)]*\))""",                                  # CSS
    r"""\b(?:transition|animation)(?:-timing-function)?\s*:[^;]*?\b(ease-in-out|ease-out|ease-in|linear|ease)\b""",
    r"""\bease\s*:\s*(\[[^\]]+\])""",                                 # Motion bezier array
]
DURACION_PATRONES = [
    r"""\bduration\s*:\s*([\d.]+)""",
    r"""\b(?:transition|animation)\s*:[^;]*?([\d.]+m?s)\b""",
    r"""\bdurationInFrames\s*:\s*(\d+)""",
]


def leer_archivos(rutas):
    for ruta in rutas:
        if os.path.isfile(ruta):
            yield ruta
            continue
        for raiz, dirs, archivos in os.walk(ruta):
            dirs[:] = [d for d in dirs if d not in IGNORAR_DIRS and not d.startswith(".")]
            for a in archivos:
                if os.path.splitext(a)[1].lower() in EXTENSIONES and not a.endswith(".min.js"):
                    yield os.path.join(raiz, a)


def linea_de(texto, pos):
    return texto.count("\n", 0, pos) + 1


def hex_a_hsl(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hue, light, sat = colorsys.rgb_to_hls(r, g, b)
    return hue * 360, sat, light


def es_violeta(hexcolor):
    try:
        hue, sat, light = hex_a_hsl(hexcolor)
    except ValueError:
        return False
    return 235 <= hue <= 300 and sat > 0.35 and 0.2 < light < 0.85


def buscar_design_md(rutas):
    vistos = set()
    for ruta in rutas:
        d = os.path.abspath(ruta if os.path.isdir(ruta) else os.path.dirname(ruta))
        while d not in vistos:
            vistos.add(d)
            for nombre in ("DESIGN.md", "design.md", "docs/DESIGN.md"):
                if os.path.isfile(os.path.join(d, nombre)):
                    return os.path.join(d, nombre)
            padre = os.path.dirname(d)
            if padre == d or os.path.isdir(os.path.join(d, ".git")):
                break
            d = padre
    return None


def scan(rutas):
    easings, duraciones = [], []
    hallazgos = {k: [] for k in ("bucle", "remotion_css", "remotion_random", "remotion_timer",
                                 "fade_slide", "fuentes", "violeta", "glass", "neon", "borde_acento", "linear")}

    def anotar(clave, archivo, texto, m, nota=None):
        hallazgos[clave].append({"archivo": os.path.relpath(archivo), "linea": linea_de(texto, m.start()),
                                 "match": m.group(0).strip()[:90], "nota": nota})

    archivos = list(leer_archivos(rutas))
    for archivo in archivos:
        try:
            with open(archivo, encoding="utf-8", errors="replace") as f:
                texto = f.read()
        except OSError:
            continue
        usa_remotion = bool(re.search(r"""from\s+["']remotion["']|from\s+["']@remotion/""", texto))

        for p in EASE_PATRONES:
            for m in re.finditer(p, texto):
                valor = m.group(1).strip().lower().replace(" ", "")
                easings.append((valor, archivo, linea_de(texto, m.start())))
                if valor in ("linear", "none", "easing.linear", '"linear"'):
                    anotar("linear", archivo, texto, m)
        for p in DURACION_PATRONES:
            for m in re.finditer(p, texto):
                valor = m.group(1)
                if valor.endswith("ms"):
                    valor = f"{float(valor[:-2]) / 1000:g}"
                elif valor.endswith("s"):
                    valor = valor[:-1]
                duraciones.append((valor, archivo, linea_de(texto, m.start())))

        for m in re.finditer(r"\brepeat\s*:\s*(?:-1|Infinity)\b|\byoyo\s*:\s*true\b|\binfinite\b|iterations\s*:\s*Infinity", texto):
            anotar("bucle", archivo, texto, m, "¿un título o protagonista que 'respira'? Debería quedar quieto")

        for m in re.finditer(r"\{[^{}]{0,160}?\bopacity\s*:\s*0\b[^{}]{0,160}?\b(?:y|translateY)\s*:\s*['\"]?\d{2,3}[^{}]{0,80}\}", texto):
            anotar("fade_slide", archivo, texto, m)
        for m in re.finditer(r"translateY\(\s*\d{2,3}px\s*\)[^}]{0,120}opacity\s*:\s*0|opacity\s*:\s*0[^}]{0,120}translateY\(\s*\d{2,3}px", texto):
            anotar("fade_slide", archivo, texto, m)

        if usa_remotion:
            for m in re.finditer(r"\btransition\s*:|@keyframes|\banimation\s*:", texto):
                anotar("remotion_css", archivo, texto, m, "en Remotion todo deriva de useCurrentFrame()")
            for m in re.finditer(r"Math\.random\(\)", texto):
                anotar("remotion_random", archivo, texto, m, "usá random('semilla') de remotion")
            for m in re.finditer(r"\b(?:setTimeout|setInterval|requestAnimationFrame)\s*\(", texto):
                anotar("remotion_timer", archivo, texto, m, "el render es por frame: nada de timers")

        for fuente in FUENTES_DEFAULT:
            for m in re.finditer(rf"""(?:font-family\s*:|fontFamily\s*:|family=|@fontsource/|next/font/google[^;]*?)[^;\n]*?\b{re.escape(fuente).replace(' ', '[ +_-]?')}\b""", texto, re.I):
                anotar("fuentes", archivo, texto, m, fuente)

        for m in re.finditer(r"\b(?:from|via|to|bg)-(?:indigo|violet|purple|fuchsia)-\d{2,3}\b", texto):
            anotar("violeta", archivo, texto, m)
        for m in re.finditer(r"(?:linear|radial|conic)-gradient\([^)]*\)", texto):
            colores = re.findall(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b", m.group(0))
            if any(es_violeta(c) for c in colores):
                anotar("violeta", archivo, texto, m)
        for m in re.finditer(r"backdrop-filter\s*:\s*blur|backdropFilter\s*:\s*['\"]blur|\bbackdrop-blur(?:-\w+)?\b", texto):
            anotar("glass", archivo, texto, m)
        for m in re.finditer(r"(?:box|text)-shadow\s*:\s*0\s+0\s+(?:[2-9]\d|\d{3})px|(?:boxShadow|textShadow)\s*:\s*['\"]0 0 (?:[2-9]\d|\d{3})px|\bshadow-(?:indigo|violet|purple|fuchsia|cyan)-\d{3}", texto):
            anotar("neon", archivo, texto, m)
        # Borde de acento en un solo lado (arriba o izquierda) sobre una caja con border-radius: firma de AI UI slop.
        for m in re.finditer(r"\{[^{}]{0,400}?\b(?:border-(?:top|left)|borderTop|borderLeft)\s*:\s*[^;}\n]+?[^{}]{0,400}?\b(?:border-radius|borderRadius)\s*:\s*(?!0(?:px|%|rem|em)?\b)[^;}\n]+?[^{}]{0,200}\}", texto):
            anotar("borde_acento", archivo, texto, m, "borde de acento en un solo lado con border-radius")
        for m in re.finditer(r"\{[^{}]{0,400}?\b(?:border-radius|borderRadius)\s*:\s*(?!0(?:px|%|rem|em)?\b)[^;}\n]+?[^{}]{0,400}?\b(?:border-(?:top|left)|borderTop|borderLeft)\s*:\s*[^;}\n]+?[^{}]{0,200}\}", texto):
            anotar("borde_acento", archivo, texto, m, "borde de acento en un solo lado con border-radius")
        for m in re.finditer(r"""class(?:Name)?\s*=\s*["'][^"']*(?:\bborder-[tl]-[248]\b[^"']*\brounded(?:-[\w\[\]]+)?\b|\brounded(?:-[\w\[\]]+)?\b[^"']*\bborder-[tl]-[248]\b)[^"']*["']""", texto):
            anotar("borde_acento", archivo, texto, m, "border-t/border-l con rounded (Tailwind)")

    chequeos = []

    def chequeo(clave, titulo, estado, valor=None, detalle=None, items=None, consejo=None):
        chequeos.append({"clave": clave, "titulo": titulo, "estado": estado, "valor": valor,
                         "detalle": detalle, "hallazgos": items or [], "consejo": consejo})

    design = buscar_design_md(rutas)
    chequeo("design", "DESIGN.md bloqueado antes de animar", "ok" if design else "alerta", design or "no encontrado",
            consejo="Creá uno desde assets/DESIGN.template.md antes de seguir animando.")

    # Monocultivo de easing.
    if len(easings) >= 5:
        conteo = Counter(e[0] for e in easings)
        top, n = conteo.most_common(1)[0]
        frac = n / len(easings)
        estado = "alerta" if frac > 0.6 else "ok"
        detalle = ", ".join(f"{k}×{v}" for k, v in conteo.most_common(6))
        chequeo("easing", "Variedad de curvas por rol", estado, f"'{top}' en {frac:.0%} de {len(easings)} usos", detalle,
                consejo="Una curva por rol: entrada expo.out/power4.out, salida power3.in, UI cubic-bezier(0.05,0.7,0.1,1).")
        defaults = sum(v for k, v in conteo.items() if k in EASING_DEFAULT)
        if defaults / len(easings) > 0.5:
            chequeo("easing_default", "Curvas por defecto (power2.out, ease-in-out)", "alerta",
                    f"{defaults}/{len(easings)}", consejo="Reemplazá por curvas con desaceleración larga en entradas.")
        if not any(re.search(r"\.in\b|ease-in\b|easing\.in\(|0\.55,\s*0\.055", e[0]) for e in easings):
            chequeo("salidas", "Salidas aceleradas (curvas .in)", "info", "ninguna",
                    "no hay curvas de aceleración: ¿las salidas usan la misma curva que las entradas?")
    else:
        chequeo("easing", "Variedad de curvas por rol", "info", f"{len(easings)} usos", "muestra chica para evaluar")

    # Duraciones uniformes.
    if len(duraciones) >= 5:
        conteo = Counter(d[0] for d in duraciones)
        top, n = conteo.most_common(1)[0]
        frac = n / len(duraciones)
        chequeo("duracion", "Variedad de duraciones", "alerta" if frac > 0.7 else "ok",
                f"'{top}' en {frac:.0%} de {len(duraciones)}", ", ".join(f"{k}×{v}" for k, v in conteo.most_common(6)),
                consejo="Salidas 40–50% más cortas que entradas; UI < 300 ms; protagonista más largo que apoyo.")

    def lista(clave, titulo, umbral, consejo, estado_bajo="ok"):
        items = hallazgos[clave]
        estado = "alerta" if len(items) >= umbral else (("info" if items else "ok") if estado_bajo == "info" else "ok")
        chequeo(clave, titulo, estado, len(items), items=items, consejo=consejo)

    lista("fade_slide", "Entradas genéricas fade + slide-up", 3,
          "Variá la dirección según la causa; probá escala desde 0,9, máscaras, carry desde el beat anterior.", "info")
    lista("bucle", "Bucles infinitos (repeat:-1, yoyo, infinite)", 1,
          "Solo en fondos ambientales de amplitud mínima. Los títulos aterrizan y quedan quietos.")
    lista("linear", "Easing linear", 2, "Solo para rotaciones continuas, progreso o contadores.", "info")
    lista("remotion_css", "CSS transitions/keyframes en Remotion", 1, "Usá interpolate()/spring() con useCurrentFrame().")
    lista("remotion_random", "Math.random() en Remotion", 1, "random('semilla') para que el render sea determinista.")
    lista("remotion_timer", "Timers en Remotion", 1, "Derivá todo del frame actual.")
    lista("fuentes", "Tipografías por defecto (Inter, Geist, Space Grotesk…)", 1,
          "Si el DESIGN.md las eligió, ignoralo. Si no, elegí una tipografía con motivo.")
    lista("violeta", "Degradados índigo/violeta", 1, "Si no es color de marca, salí del 'vibecode purple'.")
    lista("glass", "Glassmorphism (backdrop blur)", 2, "Vidrio esmerilado como default es firma de slop.", "info")
    lista("neon", "Brillos neón (sombras 0 0 Npx)", 2, "Sacá el glow salvo que sea parte del concepto.", "info")
    lista("borde_acento", "Borde de acento en un solo lado sobre caja redondeada", 1,
          "Una franja border-top/border-left sobre una tarjeta con border-radius es firma de AI UI slop: usá borde parejo en los 4 lados o quitá el radio.")

    alertas = sum(1 for c in chequeos if c["estado"] == "alerta")
    return {"archivos": len(archivos), "alertas": alertas, "chequeos": chequeos}


def beats(bpm, fps, n, offset):
    filas = []
    for i in range(n):
        f = round(i * fps * 60 / bpm) + offset
        filas.append({"golpe": i, "frame": f, "sfx_pico": f + 1, "segundos": round(f / fps, 3)})
    return {"bpm": bpm, "fps": fps, "frames_por_golpe": round(fps * 60 / bpm, 4), "golpes": filas}


def imprimir_scan(rep):
    marca = {"ok": "  ok ", "alerta": "ALERTA", "info": " info "}
    print(f"Auditoría anti-slop motion · {rep['archivos']} archivos · {rep['alertas']} alertas\n")
    for c in rep["chequeos"]:
        valor = "" if c["valor"] is None else f": {c['valor']}"
        detalle = f"  ({c['detalle']})" if c["detalle"] else ""
        print(f"[{marca[c['estado']]}] {c['titulo']}{valor}{detalle}")
        if c["estado"] != "ok":
            for h in c["hallazgos"][:10]:
                nota = f"  ← {h['nota']}" if h.get("nota") else ""
                donde = h["archivo"] + (f":{h['linea']}" if h.get("linea") not in (None, "-") else "")
                print(f"         {donde}  {h['match']}{nota}")
            if len(c["hallazgos"]) > 10:
                print(f"         … y {len(c['hallazgos']) - 10} más")
            if c["consejo"] and c["estado"] == "alerta":
                print(f"         Arreglo: {c['consejo']}")
    if rep.get("juez"):
        j = rep["juez"]
        print(f"\nJuez TypeSafe: {j['modelo']}, {j['preguntas']} preguntas, {j['tokens_entrada']} tokens de entrada, "
              f"≈ US$ {j['costo_usd']:.6f}. Imágenes en etapa dreamer-ready: segunda opinión, no veredicto.")
    else:
        print("\nEsto mira el código, no el render. Completá con references/qa.md.")


def main():
    ap = argparse.ArgumentParser(description="Auditor anti-slop para motion graphics.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan", help="escaneo estático de código de animación")
    s.add_argument("rutas", nargs="+")
    s.add_argument("--json", action="store_true")
    s.add_argument("--strict", action="store_true", help="código de salida 1 si hay alertas")
    b = sub.add_parser("beats", help="frames de cada golpe para una grilla BPM")
    b.add_argument("--bpm", type=float, required=True)
    b.add_argument("--fps", type=float, required=True)
    b.add_argument("--n", type=int, default=16)
    b.add_argument("--offset", type=int, default=0, help="frame del primer golpe")
    b.add_argument("--json", action="store_true")
    jz = sub.add_parser("juez", help="juicio visual de frames renderizados con TypeSafe (requiere TYPESAFE_API_KEY)")
    jz.add_argument("frames", nargs="+", help="PNG/JPEG chicos (≤ 12), por ejemplo los de corte y aterrizaje")
    jz.add_argument("--payload", action="store_true", help="imprimir el request (sin base64) y no enviarlo")
    jz.add_argument("--json", action="store_true")
    jz.add_argument("--strict", action="store_true", help="código de salida 1 si hay alertas")
    args = ap.parse_args()

    if args.cmd == "juez":
        import juez_motion
        try:
            payload, nombres = juez_motion.construir(args.frames)
            if args.payload:
                print(json.dumps(juez_motion.resumen_payload(payload), ensure_ascii=False, indent=2))
                return
            rep = juez_motion.evaluar(juez_motion.enviar(payload), nombres)
        except (RuntimeError, ValueError, KeyError, OSError) as e:
            # Un fallo del juez es un error, nunca un "no hay problemas".
            print(f"juez: ERROR, {e}", file=sys.stderr)
            sys.exit(2)
        if args.json:
            print(json.dumps(rep, ensure_ascii=False, indent=2))
        else:
            imprimir_scan(rep)
        if args.strict and rep["alertas"]:
            sys.exit(1)
        return

    if args.cmd == "beats":
        rep = beats(args.bpm, args.fps, args.n, args.offset)
        if args.json:
            print(json.dumps(rep, ensure_ascii=False, indent=2))
        else:
            print(f"{args.bpm:g} BPM a {args.fps:g} fps → {rep['frames_por_golpe']} frames por golpe (calculado desde el índice)\n")
            print("golpe  frame  sfx_pico  segundos")
            for r in rep["golpes"]:
                print(f"{r['golpe']:>5}  {r['frame']:>5}  {r['sfx_pico']:>8}  {r['segundos']:>8}")
        return

    rep = scan(args.rutas)
    if args.json:
        print(json.dumps(rep, ensure_ascii=False, indent=2))
    else:
        imprimir_scan(rep)
    if args.strict and rep["alertas"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
