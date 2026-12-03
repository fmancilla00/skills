"""Capa opcional de juicio semántico con TypeSafe (Jev) para audit_texto.py.

Las regex encuentran candidatos; Jev decide lo que una regex no puede (¿este contraste
rebate algo que nadie dijo?, ¿esta apertura sirve para cualquier tema?). Las decisiones
quedan en código: cada pregunta es un juicio atómico y los umbrales están acá abajo.

Costo: una sola request por auditoría, con todo el texto como estado (se cobra una vez)
y una pregunta por candidato. Jev cobra solo tokens de entrada (US$ 0,042 por millón
en jev-1.14), así que un texto de 1.000 palabras cuesta del orden de US$ 0,0002.

Requiere TYPESAFE_API_KEY. Opcional: TYPESAFE_MODEL (por defecto jev-latest).
Sin dependencias externas.
"""

import json
import os
import re
import urllib.error
import urllib.request

API_URL = "https://api.typesafe.ai/v1/systemone"
PRECIO_USD_POR_MTOK = 0.042  # jev-1.14, solo entrada; ver docs.typesafe.ai/go/models
SI, NO = 0.7, 0.3            # umbrales de partida para un Noul; entre ambos: sin decidir
MAX_CANDIDATOS = 40          # tope de preguntas por candidato, para acotar el costo
MAX_PARRAFOS = 15
MAX_PALABRAS_ESTADO = 6000   # textos más largos: solo se mandan los fragmentos

# ---------------------------------------------------------------------------
# Preguntas. Todo lo que se audita o se ajusta está en este bloque.
# Las preguntas van en inglés y el estado en español: Jev no documenta cobertura
# por idioma, así que conviene medir ambas variantes con casos reales.
# ---------------------------------------------------------------------------

def q_contraste(item):
    return {
        "type": "noul",
        "instructions": f"Does the sentence `{item}.oracion` deny an idea only so it can replace it with "
                        f"another, when nobody in `{item}.parrafo` actually held the denied idea?",
        "criteria": {
            "true": "The denied idea is a straw man set up for the contrast, as in "
                    "'esto no es solo una herramienta, es una nueva forma de trabajar'.",
            "false": "Both parts give the reader new information, or the denied idea was really "
                     "raised earlier in the paragraph by someone.",
        },
    }


def q_pasiva(item):
    return {
        "type": "noul",
        "instructions": f"In `{item}.oracion`, does the sentence hide who did the action when the reader "
                        f"would need to know it?",
        "criteria": {
            "true": "A person or team did the action and the sentence leaves them out, as in "
                    "'se implementaron mejoras' in a product update.",
            "false": "Who did it is obvious, irrelevant, or a standard impersonal phrasing, as in "
                     "'se midió la temperatura' in a methods section.",
        },
    }


def q_vale(item):
    return {
        "type": "noul",
        "instructions": f"In `{item}.oracion`, is the word 'vale' used as an interjection meaning 'OK' or 'agreed'?",
        "criteria": {
            "true": "'Vale' stands alone as agreement, as in '¿Vamos a las cinco? Vale.'",
            "false": "'Vale' is the verb valer or part of a phrase like 'vale la pena' or 'vale 200 pesos'.",
        },
    }


Q_APERTURA = {
    "type": "noul",
    "instructions": "Could the sentence `apertura` open an article about almost any topic without changes?",
    "criteria": {
        "true": "It is a generic opener such as 'En un mundo cada vez más conectado, la tecnología avanza'.",
        "false": "It mentions the specific subject, a fact, a person or a situation from this text.",
    },
}

Q_CIERRE = {
    "type": "noul",
    "instructions": "Does the paragraph `cierre` only restate earlier points or draw a moral, without adding "
                    "a new fact or telling the reader what to do?",
    "criteria": {
        "true": "It summarizes or moralizes, as in 'En definitiva, la clave está en adaptarse al cambio'.",
        "false": "It adds a fact, an example, a result, or a concrete next step.",
    },
}


def q_concreto(item):
    return {
        "type": "noul",
        "instructions": f"Does the paragraph `{item}` contain a concrete detail a reader could check, "
                        f"such as a name, a number, a date, a place, or a specific example?",
        "criteria": {
            "true": "It has at least one checkable detail, as in 'en marzo tuvimos tres caídas'.",
            "false": "It only makes general claims, as in 'la calidad es fundamental para el éxito'.",
        },
    }


# Qué chequeo del auditor usa qué pregunta para juzgar sus hallazgos, y si la pregunta
# necesita el párrafo además de la oración (solo se manda cuando hace falta).
JUECES_POR_CHEQUEO = {"contraste": (q_contraste, True), "pasiva": (q_pasiva, False)}
JUECES_POR_PALABRA = {("lexico", "vale"): (q_vale, False)}

# ---------------------------------------------------------------------------


def _oracion(texto, pos):
    ini = max(texto.rfind(c, 0, pos) for c in ".!?\n") + 1
    fins = [i for i in (texto.find(c, pos) for c in ".!?\n") if i != -1]
    fin = min(fins) + 1 if fins else len(texto)
    return texto[ini:fin].strip()


def _plano(texto):
    texto = re.sub(r"^\s*([-*+]|\d+[.)])\s+", "", texto, flags=re.M)
    return re.sub(r"[*_]{1,3}", "", texto).strip()


def _parrafos(texto):
    bloques = [_plano(b) for b in re.split(r"\n\s*\n", texto)]
    return [b for b in bloques if b and not b.startswith(("#", "|", ">")) and len(b.split()) >= 15]


def _parrafo_de(texto, pos):
    ini = texto.rfind("\n\n", 0, pos)
    fin = texto.find("\n\n", pos)
    return texto[ini + 2 if ini != -1 else 0: fin if fin != -1 else len(texto)].strip()


def construir(reporte, texto):
    """Arma el request y un índice pregunta → (chequeo, hallazgo)."""
    estado, preguntas, indice = {"candidatos": {}}, {}, {}

    n = 0
    for c in reporte["chequeos"]:
        for h in c["hallazgos"]:
            if n >= MAX_CANDIDATOS or h.get("pos") is None:
                continue
            juez = JUECES_POR_CHEQUEO.get(c["clave"]) or JUECES_POR_PALABRA.get((c["clave"], h["match"].lower()))
            if not juez:
                continue
            fabrica, con_parrafo = juez
            n += 1
            clave = f"c{n}"
            item = {"oracion": _plano(_oracion(texto, h["pos"]))}
            if con_parrafo:
                item["parrafo"] = _plano(_parrafo_de(texto, h["pos"]))
            estado["candidatos"][clave] = item
            preguntas[clave] = fabrica(f"candidatos.{clave}")
            indice[clave] = (c["clave"], h)

    parrafos = _parrafos(texto)
    if parrafos:
        primera = _oracion(parrafos[0], 0)
        estado["apertura"] = primera
        preguntas["apertura"] = Q_APERTURA
        if len(parrafos) >= 3:
            estado["cierre"] = parrafos[-1]
            preguntas["cierre"] = Q_CIERRE
        estado["parrafos"] = {}
        for i, p in enumerate(parrafos[:MAX_PARRAFOS], 1):
            estado["parrafos"][f"p{i}"] = p
            preguntas[f"concreto_p{i}"] = q_concreto(f"parrafos.p{i}")

    if not estado["candidatos"]:
        del estado["candidatos"]
    if sum(len(p.split()) for p in parrafos) > MAX_PALABRAS_ESTADO:
        estado.pop("parrafos", None)
        preguntas = {k: v for k, v in preguntas.items() if not k.startswith("concreto_")}

    modelo = os.environ.get("TYPESAFE_MODEL", "jev-latest")
    return {"model": modelo, "state": estado, "questions": preguntas}, indice


def enviar(payload, timeout=60):
    clave = os.environ.get("TYPESAFE_API_KEY")
    if not clave:
        raise RuntimeError("falta TYPESAFE_API_KEY")
    req = urllib.request.Request(
        API_URL, data=json.dumps(payload, ensure_ascii=False).encode("utf-8"), method="POST",
        headers={"Authorization": f"Bearer {clave}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:400]}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"sin conexión con la API: {e.reason}") from None


def veredicto(p):
    if p >= SI:
        return "si"
    if p <= NO:
        return "no"
    return "sin decidir"


def aplicar(reporte, respuesta, indice):
    """Tabla de decisión: el juicio de Jev confirma o descarta candidatos; el código decide."""
    respuestas = respuesta["answers"]

    # 1. Candidatos de las regex: 'si' confirma, 'no' descarta, 'sin decidir' queda para revisar.
    for clave, (chequeo, h) in indice.items():
        p = respuestas[clave]["noul"]
        h["juez"] = {"p": round(p, 2), "veredicto": veredicto(p)}
    for c in reporte["chequeos"]:
        juzgados = [h for h in c["hallazgos"] if "juez" in h]
        if not juzgados:
            continue
        vivos = [h for h in c["hallazgos"] if h.get("juez", {}).get("veredicto") != "no"]
        descartados = len(c["hallazgos"]) - len(vivos)
        c["hallazgos"] = vivos
        c["valor"] = len(vivos)
        if descartados:
            c["detalle"] = f"el juez descartó {descartados}"
        if c["estado"] == "alerta" and not vivos:
            c["estado"] = "ok"
        elif c["estado"] in ("ok", "info") and any(h["juez"]["veredicto"] == "si" for h in vivos):
            c["estado"] = "alerta"

    # 2. Chequeos nuevos que solo existen con juez.
    def nuevo(clave, titulo, estado, valor, detalle=None, consejo=None):
        reporte["chequeos"].append({"clave": clave, "titulo": titulo, "estado": estado, "valor": valor,
                                    "detalle": detalle, "hallazgos": [], "consejo": consejo, "juez": True})

    if "apertura" in respuestas:
        p = respuestas["apertura"]["noul"]
        v = veredicto(p)
        nuevo("apertura", "Apertura genérica (juez)", {"si": "alerta", "no": "ok"}.get(v, "info"), f"p={p:.2f}",
              consejo="Cortá la primera oración y arrancá por el hecho.")
    if "cierre" in respuestas:
        p = respuestas["cierre"]["noul"]
        v = veredicto(p)
        nuevo("cierre", "Cierre-moraleja (juez)", {"si": "alerta", "no": "ok"}.get(v, "info"), f"p={p:.2f}",
              consejo="Terminá en el último hecho concreto o en lo que tiene que hacer el lector.")
    concretos = [respuestas[k]["noul"] for k in respuestas if k.startswith("concreto_")]
    if concretos:
        abstractos = sum(1 for p in concretos if p <= NO)
        dudosos = sum(1 for p in concretos if NO < p < SI)
        frac = abstractos / len(concretos)
        nuevo("concrecion", "Párrafos sin ningún dato verificable (juez)",
              "alerta" if frac > 0.34 else ("info" if abstractos or dudosos else "ok"),
              f"{abstractos}/{len(concretos)}", f"{dudosos} sin decidir" if dudosos else None,
              "Sumá un nombre, una cifra, una fecha o un ejemplo. Es la defensa contra el slop limpio.")

    usage = respuesta.get("usage", {})
    tokens = usage.get("input_tokens", 0)
    reporte["juez"] = {"modelo": respuesta.get("model"), "preguntas": len(respuestas),
                       "tokens_entrada": tokens, "costo_usd": round(tokens * PRECIO_USD_POR_MTOK / 1e6, 6)}
    reporte["alertas"] = sum(1 for c in reporte["chequeos"] if c["estado"] == "alerta")
