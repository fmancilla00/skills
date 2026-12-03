#!/usr/bin/env python3
"""Auditor determinista de AI slop para textos en español rioplatense.

Marca candidatos, no condena: cada alerta se revisa en contexto.
Sin dependencias externas (solo biblioteca estándar).

Uso:
    python3 audit_texto.py texto.md [--genero general|tecnico|correo|academico|ficcion]
                                    [--variante rioplatense|neutra] [--json] [--strict]
    cat texto.md | python3 audit_texto.py -
"""

import argparse
import json
import os
import re
import statistics
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

LETRA = "A-Za-zÁÉÍÓÚÜÑáéíóúüñ"
PALABRA_RE = re.compile(rf"[{LETRA}]+(?:['’-][{LETRA}]+)*|\d+(?:[.,]\d+)*")

# Umbrales por género. inflesz: (mín, máx); mente: máx por 100 palabras;
# formato: si se alertan títulos/viñetas; pasiva: si se reporta.
GENEROS = {
    "general":   {"inflesz": (55, 75), "cv": 0.55, "mente": 0.8, "formato": "estricto", "pasiva": True,  "rayas": 6},
    "tecnico":   {"inflesz": (40, 75), "cv": 0.50, "mente": 1.0, "formato": "tecnico",  "pasiva": True,  "rayas": 6},
    "correo":    {"inflesz": (55, 80), "cv": 0.50, "mente": 0.8, "formato": "nulo",     "pasiva": True,  "rayas": 4},
    "academico": {"inflesz": (35, 65), "cv": 0.50, "mente": 1.2, "formato": "tecnico",  "pasiva": False, "rayas": 6},
    "ficcion":   {"inflesz": (55, 85), "cv": 0.60, "mente": 0.8, "formato": "estricto", "pasiva": False, "rayas": None},
}

CARRASPEOS = [
    r"en (?:el|este) (?:vertiginoso|cambiante|dinámico|competitivo|fascinante|complejo) (?:mundo|panorama|escenario)",
    r"en la (?:era|actualidad) (?:digital|de la información|de la inteligencia artificial|actual)",
    r"hoy (?:en día|más que nunca)",
    r"en un mundo (?:cada vez|donde|en el que|en constante)",
    r"cabe (?:destacar|mencionar|señalar|resaltar|recordar)",
    r"es (?:importante|fundamental|crucial|clave|esencial|vital) (?:destacar|mencionar|señalar|tener en cuenta|recordar|entender|subrayar|resaltar)",
    r"vale la pena (?:destacar|mencionar|señalar|resaltar)",
    r"en resumen",
    r"en definitiva",
    r"en conclusión",
    r"para concluir",
    r"en última instancia",
    r"sin lugar a dudas?",
    r"no cabe duda",
    r"a fin de cuentas",
    r"al final del día",
    r"el futuro es (?:prometedor|brillante|ahora)",
    r"(?:se vienen|nos esperan|se avecinan) tiempos",
    r"el cielo es el límite",
    r"(?:y )?(?:esto|eso) importa",
    r"lo que (?:realmente|verdaderamente) importa",
    r"la clave (?:está|reside|radica) en",
    r"juega(?:n)? un (?:papel|rol) (?:fundamental|clave|crucial|esencial|vital|importante)",
    r"espero que (?:este|el presente) (?:mensaje|correo|mail) te encuentre bien",
    r"¡?(?:claro|por supuesto)! (?:acá|aquí) (?:tenés|tienes)",
]

FOLLETO = [
    "crucial", "cruciales", "robusto", "robusta", "robustos", "robustas", "holístico", "holística",
    "disruptivo", "disruptiva", "transformador", "transformadora", "revolucionario", "revolucionaria",
    "fascinante", "apasionante", "vibrante", "vibrantes", "tapiz", "crisol", "sinergia", "sinergias",
    "potenciar", "potencia", "potenciando", "empoderar", "empoderamiento", "apalancar", "profundizar",
    "profundizaremos", "navegar", "navegando", "desbloquear", "desbloquea", "pilar", "catalizador",
    "meticuloso", "meticulosa", "intrincado", "intrincada", "multifacético", "multifacética",
    "paradigma", "innovador", "innovadora", "vanguardia", "sinnúmero", "inigualable",
]
FOLLETO_FRASES = [
    r"piedra angular", r"sin precedentes", r"de primer nivel", r"experiencia (?:fluida|sin fisuras|única)",
    r"(?:llevar|lleva|llevá|llevan)(?:lo|la|los|las)? al (?:siguiente|próximo) nivel",
    r"(?:un|marcar un|marca un) antes y un después", r"dejar (?:una )?huella", r"marcar la diferencia",
    r"en constante evolución", r"es un testimonio de", r"panorama (?:actual|digital|empresarial|tecnológico)",
    r"ecosistema (?:digital|empresarial|tecnológico)",
]
SUAVIZADORES = [
    "honestamente", "sinceramente", "genuinamente", "genuino", "genuina", "realmente",
    "verdaderamente", "francamente", "básicamente", "literalmente",
]
CALCOS = [
    (r"hac(?:e|er|en|ía)\w* sentido", "tener sentido"),
    (r"aplic(?:ar|ó|é|ás|a|an|aron)\w* (?:para|a) (?:un|una|el|la) (?:puesto|trabajo|beca|visa|empleo|posición)", "postularse"),
    (r"en base a", "según / a partir de"),
    (r"a nivel (?:de )?(?:usuario|empresa|equipo|país|código|negocio)", "en / para"),
    (r"remov(?:er|é|és|emos|ió|ido|iendo)", "sacar / quitar"),
    (r"jug(?:ar|ó|a|an|ando) un rol", "cumplir un papel"),
    (r"tom(?:ar|ó|a|an|ará) lugar", "ocurrir"),
    (r"dar(?:le)? seguimiento", "seguir / hacer el seguimiento"),
]
FALSOS_CONTRASTES = [
    r"\bno (?:es|son|era|fue|será)(?: solo| sólo| solamente| simplemente| únicamente| meramente)? (?:un|una|el|la|lo)?\b[^.;:!?\n]{1,70}?[,;:—–]\s*(?:sino|es|son|era|fue|se trata)\b",
    r"\bno se trata (?:solo |sólo |solamente |simplemente )?de\b[^.\n]{1,80}?\bsino\b",
    r"\bes (?:mucho )?más que (?:un|una|solo|sólo)\b",
    r"\bno es simplemente\b",
    r"\bno (?:solo|sólo|solamente)\b[^.\n]{1,80}?\bsino (?:también|que además)\b",
]
FALSA_AGENCIA = [
    r"el mercado (?:premia|castiga|exige|pide)",
    r"los datos (?:hablan|dicen|no mienten|cuentan)",
    r"la historia (?:nos enseña|demuestra|nos dice)",
    r"la tecnología (?:nos permite|llegó para quedarse)",
]
PASIVA = [
    r"\bse (?:ha|han|había|habían|habrá|habrán) \w+(?:ado|ido|to|cho)\b",
    r"\bse (?:implement|desarroll|realiz|llev|lanz|tom|logr|mejor|optimiz|detect|identific|analiz|cre|aplic|ejecut|establec|defin|diseñ)\w*(?:ó|aron|ieron)\b",
]
TUTEO = [
    "tú", "tienes", "puedes", "quieres", "sabes", "eres", "haces", "dices", "vienes", "sientes",
    "piensas", "necesitas", "buscas", "encuentras", "entiendes", "conoces", "crees", "debes",
    "vives", "sigues", "pides", "prefieres", "recuerdas", "empiezas", "vuelves", "cuentas",
    "pruebas", "hazlo", "haz", "ten", "tenlo", "ponlo", "ponte", "dime", "fíjate", "mírala", "míralo",
    "cuéntame", "escríbeme", "descárgalo", "descárgala", "pruébalo", "pruébala", "contáctanos",
    "escríbenos", "llámanos", "únete", "suscríbete", "regístrate", "olvídate", "imagínate", "acuérdate",
]
VOSOTROS = ["vosotros", "vosotras", "os", "habéis", "tenéis", "sois", "podéis", "queréis", "sabéis", "estáis", "vuestro", "vuestra", "vuestros", "vuestras"]
LEXICO_AJENO = {
    "ordenador": "computadora", "ordenadores": "computadoras", "computador": "computadora",
    "móvil": "celular", "móviles": "celulares", "coche": "auto", "coches": "autos", "carro": "auto",
    "conducir": "manejar", "aparcar": "estacionar", "parquear": "estacionar", "zumo": "jugo",
    "patata": "papa", "patatas": "papas", "fresa": "frutilla", "fresas": "frutillas",
    "melocotón": "durazno", "gafas": "anteojos", "apartamento": "departamento", "guay": "genial",
    "mola": "está buenísimo", "chido": "genial", "ahorita": "ahora", "platicar": "charlar",
    "chamba": "trabajo/laburo", "curro": "trabajo/laburo", "coger": "agarrar/tomar (¡ojo!)",
    "cogí": "agarré", "coge": "agarra", "enfadarse": "enojarse", "enfadado": "enojado",
    "recámara": "cuarto", "autobús": "colectivo", "vale": "dale (si es asentimiento)",
}
MENTE_NO_ADVERBIO = {
    "mente", "demente", "clemente", "inclemente", "vehemente", "simiente", "comente", "lamente",
    "fomente", "aumente", "alimente", "implemente", "experimente", "complemente", "incremente",
    "documente", "atormente", "fermente", "segmente", "reglamente", "argumente", "cimente",
    "comenten", "lamenten", "aumenten", "implementen", "experimenten", "incrementen",
}
GERUNDIO_NO = {"cuando", "mando", "comando", "comandos", "bando", "contrabando", "blando", "nefando",
               "fernando", "orlando", "rolando", "armando", "rosando", "remiendo", "estruendo", "atuendo",
               "dividendo", "sendo", "allende", "rinde", "duende", "molienda", "hacienda", "vivienda"}
CONECTORES_TITULO = {"de", "del", "la", "las", "el", "los", "y", "o", "en", "a", "con", "por", "para",
                     "un", "una", "que", "al", "sin", "e", "u", "ni", "su", "sus", "vs"}
EMOJI_RE = re.compile("[\U0001F300-\U0001FAFF\U00002700-\U000027BF\U0001F000-\U0001F2FF☀-⛿⭐✅]")
FUERTES = set("aeoáéó")
VOCALES = set("aeiouáéíóúü")


def silabas(palabra):
    w = re.sub(rf"[^{LETRA}]", "", palabra.lower())
    if not w:
        return 0
    if w.isdigit():
        return max(1, len(w))
    w = re.sub(r"(?<=[qg])u(?=[eiéí])", "", w)
    w = re.sub(r"y$", "i", w)
    w = re.sub(r"y(?=[^aeiouáéíóú]|$)", "i", w)
    n = 0
    for grupo in re.findall(r"[aeiouáéíóúü]+", w):
        n += 1
        for a, b in zip(grupo, grupo[1:]):
            if (a in FUERTES and b in FUERTES) or a in "íú" or b in "íú":
                n += 1
    return max(n, 1)


def limpiar_markdown(texto):
    """Devuelve (texto_prosa, lineas_originales) sin código, URLs ni citas en bloque."""
    texto = re.sub(r"```.*?```", "\n", texto, flags=re.S)
    texto = re.sub(r"`[^`\n]+`", "código", texto)
    texto = re.sub(r"https?://\S+", "", texto)
    texto = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", texto)
    texto = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", texto)
    return texto


def oraciones_de(texto):
    """Oraciones de prosa (excluye títulos). Las viñetas cuentan como oraciones."""
    resultado = []
    for linea in texto.splitlines():
        l = linea.strip()
        if not l or l.startswith("#") or l.startswith("|") or l.startswith(">"):
            continue
        l = re.sub(r"^([-*+]|\d+[.)])\s+", "", l)
        l = re.sub(r"[*_]{1,3}", "", l)
        for o in re.split(r"(?<=[.!?…])\s+(?=[¿¡\"«(A-ZÁÉÍÓÚÑ0-9])", l):
            if PALABRA_RE.search(o):
                resultado.append(o.strip())
    return resultado


def contexto(texto, inicio, fin, margen=40):
    a = max(0, inicio - margen)
    b = min(len(texto), fin + margen)
    frag = texto[a:b].replace("\n", " ")
    return ("…" if a > 0 else "") + frag + ("…" if b < len(texto) else "")


def linea_de(texto, pos):
    return texto.count("\n", 0, pos) + 1


def buscar(texto, patrones, flags=re.I):
    hallazgos = []
    for p in patrones:
        patron = p if p.startswith(("\\b", "¿")) else rf"(?<!\w)(?:{p})(?!\w)"
        for m in re.finditer(patron, texto, flags):
            hallazgos.append({"linea": linea_de(texto, m.start()), "pos": m.start(), "match": m.group(0),
                              "contexto": contexto(texto, m.start(), m.end())})
    hallazgos.sort(key=lambda h: h["linea"])
    return hallazgos


def buscar_palabras(texto, palabras, sugerencias=None):
    conjunto = {p.lower() for p in palabras}
    hallazgos = []
    for m in PALABRA_RE.finditer(texto):
        w = m.group(0).lower()
        if w in conjunto:
            h = {"linea": linea_de(texto, m.start()), "pos": m.start(), "match": m.group(0),
                 "contexto": contexto(texto, m.start(), m.end())}
            if sugerencias:
                h["sugerencia"] = sugerencias.get(w)
            hallazgos.append(h)
    return hallazgos


def auditar(texto_original, genero="general", variante="rioplatense"):
    cfg = GENEROS[genero]
    texto = limpiar_markdown(texto_original)
    palabras = PALABRA_RE.findall(texto)
    n_pal = len(palabras) or 1
    oraciones = oraciones_de(texto)
    largos = [len(PALABRA_RE.findall(o)) for o in oraciones]
    chequeos = []

    def chequeo(clave, titulo, estado, valor=None, detalle=None, hallazgos=None, consejo=None):
        chequeos.append({"clave": clave, "titulo": titulo, "estado": estado, "valor": valor,
                         "detalle": detalle, "hallazgos": hallazgos or [], "consejo": consejo})

    # Ritmo: coeficiente de variación del largo oracional.
    if len(largos) >= 6:
        media = statistics.mean(largos)
        cv = statistics.pstdev(largos) / media if media else 0
        estado = "ok" if cv >= cfg["cv"] else "alerta"
        chequeo("ritmo", "Variación del largo de oración (CV)", estado, round(cv, 2),
                f"objetivo ≥ {cfg['cv']}; media {media:.1f} palabras, rango {min(largos)}–{max(largos)}",
                consejo="Alterná oraciones cortas (4–7 palabras) con períodos largos.")
        largas = sum(1 for l in largos if 18 <= l <= 25)
        if len(largos) >= 8 and largas / len(largos) > 0.5:
            chequeo("monotonia", "Oraciones en la franja 18–25 palabras", "alerta",
                    f"{largas}/{len(largos)}", "más de la mitad mide lo mismo: ritmo de plantilla")
    else:
        chequeo("ritmo", "Variación del largo de oración (CV)", "info", None,
                f"muestra chica ({len(largos)} oraciones); no se evalúa el ritmo")

    # Legibilidad INFLESZ (Szigriszt-Pazos).
    if oraciones:
        n_sil = sum(silabas(p) for p in palabras)
        ifsz = 206.835 - 62.3 * (n_sil / n_pal) - (n_pal / len(oraciones))
        lo, hi = cfg["inflesz"]
        estado = "ok" if lo <= ifsz <= hi else ("alerta" if len(palabras) >= 60 else "info")
        chequeo("inflesz", "Legibilidad INFLESZ", estado, round(ifsz, 1), f"objetivo {lo}–{hi}",
                consejo="Debajo del rango: cortá subordinadas y cambiá sustantivos abstractos por verbos. "
                        "Arriba: frases demasiado simples.")

    # Adverbios en -mente.
    mente = [m for m in PALABRA_RE.finditer(texto)
             if m.group(0).lower().endswith("mente") and len(m.group(0)) > 6
             and m.group(0).lower() not in MENTE_NO_ADVERBIO]
    dens = len(mente) * 100 / n_pal
    chequeo("mente", "Adverbios en -mente", "ok" if dens <= cfg["mente"] else "alerta",
            f"{len(mente)} ({dens:.2f}/100 palabras)", f"máximo {cfg['mente']}/100",
            [{"linea": linea_de(texto, m.start()), "match": m.group(0),
              "contexto": contexto(texto, m.start(), m.end())} for m in mente] if dens > cfg["mente"] else [],
            "Buscá un verbo más preciso o sacá el adverbio.")

    # Gerundio de consecuencia: gerundio tras coma.
    ger = []
    for m in re.finditer(rf",\s+([{LETRA}]+?(?:ando|iendo|yendo)(?:se|le|les|lo|la|los|las|nos)?|[{LETRA}]+(?:ándo|iéndo|yéndo)[{LETRA}]+)\b",
                         texto, re.I):
        if m.group(1).lower() in GERUNDIO_NO:
            continue
        ger.append({"linea": linea_de(texto, m.start()), "match": m.group(1),
                    "contexto": contexto(texto, m.start(), m.end())})
    chequeo("gerundio", "Gerundios de consecuencia (…, logrando así)", "alerta" if ger else "ok",
            len(ger), hallazgos=ger,
            consejo="Cortá con punto y armá una oración con sujeto y verbo conjugado.")

    def lista(clave, titulo, hallazgos, consejo, umbral=1):
        chequeo(clave, titulo, "alerta" if len(hallazgos) >= umbral else "ok", len(hallazgos),
                hallazgos=hallazgos, consejo=consejo)

    lista("contraste", "Falsos contrastes (no es X, es Y)", buscar(texto, FALSOS_CONTRASTES),
          "Decí Y directamente y sostenelo con un hecho. 'No solo… sino también' vale si las dos partes son nuevas.")
    lista("carraspeo", "Carraspeos, anuncios de importancia y cierres-moraleja", buscar(texto, CARRASPEOS),
          "Borrá el anuncio y dejá el dato; terminá en el último hecho concreto.")
    folleto = buscar_palabras(texto, FOLLETO) + buscar(texto, FOLLETO_FRASES)
    folleto.sort(key=lambda h: h["linea"])
    lista("folleto", "Léxico de folleto", folleto,
          "No lo cambies por un sinónimo: poné la cifra, el plazo o la consecuencia que prometía.")
    lista("suavizador", "Suavizadores (honestamente, realmente…)", buscar_palabras(texto, SUAVIZADORES),
          "Sacalo y fijate si la oración pierde algo. Casi nunca.", umbral=2)
    calcos = []
    for patron, sug in CALCOS:
        for h in buscar(texto, [patron]):
            h["sugerencia"] = sug
            calcos.append(h)
    lista("calco", "Calcos del inglés", calcos, "Usá la forma castellana sugerida.")
    lista("agencia", "Falsa agencia (el mercado premia, los datos hablan)", buscar(texto, FALSA_AGENCIA),
          "Poné de sujeto a quien hizo la acción.")
    if cfg["pasiva"]:
        pas = buscar(texto, PASIVA)
        chequeo("pasiva", "Pasiva refleja sin agente", "alerta" if len(pas) >= 3 else ("info" if pas else "ok"),
                len(pas), hallazgos=pas, consejo="¿Quién lo hizo? Ponelo de sujeto.")

    # Preguntas-remate: "¿El resultado? Un 40%…"
    remates = buscar(texto, [r"¿[^?\n]{2,35}\?\s+(?=[A-ZÁÉÍÓÚÑ0-9])"], flags=0)
    chequeo("remate", "Preguntas-remate (¿El resultado? …)", "alerta" if len(remates) >= 2 else ("info" if remates else "ok"),
            len(remates), hallazgos=remates, consejo="Escribí la afirmación sin el suspenso.")

    # Arranques repetidos en oraciones consecutivas.
    primeras = [(PALABRA_RE.findall(o) or [""])[0].lower() for o in oraciones]
    rachas = []
    for i in range(len(primeras) - 2):
        if primeras[i] and primeras[i] == primeras[i + 1] == primeras[i + 2]:
            rachas.append({"linea": None, "match": primeras[i], "contexto": oraciones[i][:80]})
    chequeo("arranques", "Tres oraciones seguidas que empiezan igual", "alerta" if rachas else "ok",
            len(rachas), hallazgos=rachas)

    # Variante dialectal.
    if variante == "rioplatense":
        tuteo = buscar_palabras(texto, TUTEO)
        vosotros = buscar_palabras(texto, VOSOTROS)
        vosotros += buscar(texto, [rf"\b[{LETRA}]+(?:áis|éis)\b"], flags=0)
        lista("tuteo", "Tuteo colado en texto voseante", tuteo,
              "Pasalo a voseo (tenés, podés, mirá, fijate). Ver references/rioplatense.md.")
        lista("vosotros", "Vosotros / formas peninsulares de plural", vosotros, "Usá ustedes + 3.ª del plural.")
        lex = buscar_palabras(texto, LEXICO_AJENO, LEXICO_AJENO)
        lista("lexico", "Léxico de otras variantes", lex, "Usá la palabra argentina sugerida (si 'vale' es adjetivo/verbo, ignoralo).")

    # Formato.
    lineas = texto_original.splitlines()
    negritas = len(re.findall(r"\*\*[^*\n]+\*\*|__[^_\n]+__", texto_original))
    vinetas = sum(1 for l in lineas if re.match(r"^\s*([-*+]|\d+[.)])\s", l))
    vin_negrita = [{"linea": i + 1, "match": l.strip()[:60], "contexto": l.strip()[:100]}
                   for i, l in enumerate(lineas) if re.match(r"^\s*([-*+]|\d+[.)])\s+\*\*[^*]+\*\*\s*:?", l)]
    titulos = [(i + 1, l) for i, l in enumerate(lineas) if re.match(r"^#{1,6}\s", l)]
    emojis = len(EMOJI_RE.findall(texto_original))
    por_mil = 1000 / n_pal

    if cfg["formato"] == "nulo":
        problemas = negritas + len(titulos)
        chequeo("formato", "Formato en correo/mensaje (títulos, negritas)", "alerta" if problemas else "ok",
                f"{len(titulos)} títulos, {negritas} negritas, {vinetas} viñetas",
                consejo="Un mail va en párrafos, sin títulos ni negritas.")
    else:
        lim_neg = 3 if cfg["formato"] == "estricto" else 8
        dens_neg = negritas * por_mil
        chequeo("negritas", "Negritas cada 1.000 palabras", "alerta" if dens_neg > lim_neg else "ok",
                round(dens_neg, 1), f"máximo {lim_neg}", consejo="Negrita solo para lo que se busca escaneando.")
        if cfg["formato"] == "estricto":
            dens_vin = vinetas * por_mil
            chequeo("vinetas", "Viñetas cada 1.000 palabras", "alerta" if dens_vin > 15 else "ok",
                    round(dens_vin, 1), "máximo 15 en prosa", consejo="Si es prosa, escribilo como prosa.")
    lista("vineta_negrita", "Viñetas con cabecera en negrita y dos puntos", vin_negrita,
          "Firma visual del slop. Prosa, o ítems cortos sin cabecera.", umbral=2)

    title_case = []
    for nl, l in titulos:
        ws = [w for w in PALABRA_RE.findall(re.sub(r"^#+\s*", "", l))]
        resto = [w for w in ws[1:] if w.lower() not in CONECTORES_TITULO and not w.isdigit()]
        mayus = [w for w in resto if w[0].isupper() and not w.isupper()]
        if len(mayus) >= 2 and len(mayus) >= 0.6 * len(resto):
            title_case.append({"linea": nl, "match": l.strip(), "contexto": l.strip()})
    lista("title_case", "Title Case en títulos", title_case,
          "En español: mayúscula solo en la primera palabra y en nombres propios.")
    chequeo("emojis", "Emojis", "alerta" if emojis and genero != "correo" and emojis * por_mil > 5 else ("info" if emojis else "ok"),
            emojis, consejo="Solo si el canal o la marca los usan de verdad.")

    if cfg["rayas"] is not None:
        rayas = texto.count("—")
        dens_r = rayas * por_mil
        chequeo("rayas", "Rayas (—) cada 1.000 palabras", "alerta" if dens_r > cfg["rayas"] else "ok",
                round(dens_r, 1), f"máximo {cfg['rayas']}", consejo="Muchas rayas suelen tapar ideas que pedían un punto.")

    alertas = sum(1 for c in chequeos if c["estado"] == "alerta")
    return {"genero": genero, "variante": variante, "palabras": len(palabras),
            "oraciones": len(oraciones), "alertas": alertas, "chequeos": chequeos}


def imprimir(reporte):
    marca = {"ok": "  ok ", "alerta": "ALERTA", "info": " info "}
    print(f"Auditoría anti-slop · género {reporte['genero']} · variante {reporte['variante']}")
    print(f"{reporte['palabras']} palabras, {reporte['oraciones']} oraciones, {reporte['alertas']} alertas\n")
    for c in reporte["chequeos"]:
        valor = "" if c["valor"] is None else f": {c['valor']}"
        detalle = f"  ({c['detalle']})" if c["detalle"] else ""
        print(f"[{marca[c['estado']]}] {c['titulo']}{valor}{detalle}")
        if c["estado"] != "ok":
            for h in c["hallazgos"][:12]:
                donde = f"L{h['linea']}: " if h.get("linea") else ""
                sug = f"  → {h['sugerencia']}" if h.get("sugerencia") else ""
                juez = f"  [juez: {h['juez']['veredicto']}, p={h['juez']['p']}]" if h.get("juez") else ""
                print(f"         {donde}«{h['match']}»{sug}{juez}   {h['contexto']}")
            if len(c["hallazgos"]) > 12:
                print(f"         … y {len(c['hallazgos']) - 12} más")
            if c["consejo"] and c["estado"] == "alerta":
                print(f"         Arreglo: {c['consejo']}")
    if reporte.get("juez"):
        j = reporte["juez"]
        print(f"\nJuez TypeSafe: {j['modelo']}, {j['preguntas']} preguntas, {j['tokens_entrada']} tokens de entrada, "
              f"≈ US$ {j['costo_usd']:.6f}")
    elif reporte.get("juez_error"):
        print(f"\nJuez TypeSafe: ERROR, {reporte['juez_error']}. El reporte de arriba es solo determinista.")
    print("\nRecordá: son candidatos. Revisá cada uno en contexto y no aplanes oraciones que ya funcionan.")


def main():
    ap = argparse.ArgumentParser(description="Auditor de AI slop para español rioplatense.")
    ap.add_argument("archivo", help="ruta al texto (Markdown o texto plano) o '-' para stdin")
    ap.add_argument("--genero", choices=sorted(GENEROS), default="general")
    ap.add_argument("--variante", choices=["rioplatense", "neutra"], default="rioplatense")
    ap.add_argument("--json", action="store_true", help="salida JSON")
    ap.add_argument("--strict", action="store_true", help="código de salida 1 si hay alertas")
    ap.add_argument("--juez", action="store_true",
                    help="sumar juicio semántico con TypeSafe (requiere TYPESAFE_API_KEY; una request por auditoría)")
    ap.add_argument("--juez-payload", action="store_true",
                    help="imprimir el request que se mandaría a TypeSafe, sin enviarlo")
    args = ap.parse_args()

    if args.archivo == "-":
        texto = sys.stdin.read()
    else:
        with open(args.archivo, encoding="utf-8") as f:
            texto = f.read()
    texto = unicodedata.normalize("NFC", texto)

    reporte = auditar(texto, args.genero, args.variante)
    if args.juez or args.juez_payload:
        import juez_texto
        payload, indice = juez_texto.construir(reporte, limpiar_markdown(texto))
        if args.juez_payload:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
            return
        try:
            juez_texto.aplicar(reporte, juez_texto.enviar(payload), indice)
        except (RuntimeError, KeyError, ValueError) as e:
            # Un fallo del juez es un error, nunca un "no": se informa y se deja el reporte determinista.
            reporte["juez_error"] = str(e)
            print(f"juez: {e}", file=sys.stderr)
    if args.json:
        print(json.dumps(reporte, ensure_ascii=False, indent=2))
    else:
        imprimir(reporte)
    if reporte.get("juez_error"):
        sys.exit(2)
    if args.strict and reporte["alertas"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
