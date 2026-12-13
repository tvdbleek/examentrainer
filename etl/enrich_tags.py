"""
Enriches all VWO exam JSON files in data/exams/*.json with rich, human-readable
action/task tags ("wat je moet doen") and clean subject-specific concept tags
derived from the question text, intro, group title, linked ExamContext,
worksheet presence, and CvTE rubric.
"""

from __future__ import annotations

import glob
import json
import re
from pathlib import Path
from typing import Any

# Action / task rules: (tag_label, compiled_regex, inspect_rubric_too)
ACTION_RULES: list[tuple[str, re.Pattern[str], bool]] = [
    (
        "Lijnen tekenen",
        re.compile(
            r"\b("
            r"teken\w*\b.{0,45}\b(lijn\w*|raaklijn\w*|lichtstra\w*|straal|stralen|hulplijn\w*|vector\w*|pijl\w*|kracht\w*|symmetrielijn|verbindingslijn|as|assen|hoogtelijn|bissectrice|middelloodlijn|kromme|grafiek)"
            r"|construeer\w*\b.{0,45}\b(lijn\w*|raaklijn\w*|lichtstra\w*|vector\w*|pijl\w*|kracht\w*|beeldpunt|resultante|snijpunt|cirkel)"
            r"|raaklijn\w*\b.{0,30}\b(teken\w*|construeer\w*|getekend)"
            r"|lichtstra\w*\b.{0,30}\b(teken\w*|construeer\w*|verder)"
            r"|teken\s+(de\s+|een\s+)?(lijn|lijnen|raaklijn|krachtpijl|vectoren|lichtstraal|lichtstralen|veldlijnen|hoogtelijn)"
            r"|geef\s+met\s+(een\s+)?(lijn|lijnen|pijl|pijlen)\s+aan"
            r")",
            re.IGNORECASE | re.DOTALL,
        ),
        True,
    ),
    (
        "Grafiek tekenen",
        re.compile(
            r"\b("
            r"(teken|schets|maak|voltooi|vul\w*)\w*\b.{0,35}\b(grafiek\w*|diagram\w*|kromme|curve|histogram|boxplot|staafdiagram|lijndiagram|puntdiagram)"
            r"|(grafiek\w*|diagram\w*)\b.{0,25}\b(teken\w*|schets\w*|getekend|aanvullen)"
            r")",
            re.IGNORECASE | re.DOTALL,
        ),
        True,
    ),
    (
        "Vectoren & Krachten tekenen",
        re.compile(
            r"\b("
            r"(teken|construeer|ontbind|stel\s+samen)\w*\b.{0,40}\b(vector\w*|kracht\w*|resultante|pijl\w*|snelheidsvector)"
            r"|(krachtpijl\w*|krachtenparallellogram|vectorconstructie)"
            r")",
            re.IGNORECASE | re.DOTALL,
        ),
        True,
    ),
    (
        "Structuurformule tekenen",
        re.compile(
            r"\b("
            r"(teken|geef)\w*\b.{0,35}\b(structuurformule\w*|lewisstructuur|lewisformule|mesomere|stereoisomeer|polymeerfragment|repeterende\s+eenheid|spiegelbeeld)"
            r"|structuurformule\w*\b.{0,25}\b(teken\w*|getekend|geven)"
            r")",
            re.IGNORECASE | re.DOTALL,
        ),
        False,
    ),
    (
        "Tekenen & Construeren",
        re.compile(
            r"\b("
            r"teken(en|t)?\b.{0,35}\b(in\s+de\s+figuur|op\s+de\s+uitwerkbijlage|in\s+het\s+assenstelsel|het\s+verloop|de\s+grafiek|een\s+lijn|de\s+lijn|de\s+vector|de\s+kracht|de\s+schakeling|een\s+schema|het\s+schema|de\s+structuur|het\s+gebied|de\s+cirkel|een\s+schets)"
            r"|construeer\w*\b|constructie\b|schets\s+(de|het|een)\b|arceer\w*\b|kleur\s+in\b"
            r")",
            re.IGNORECASE | re.DOTALL,
        ),
        True,
    ),
    (
        "Grafiek aflezen",
        re.compile(
            r"\b("
            r"(aflezen|lees\s+af|bepaal\w*\s+met\s+behulp\s+van\s+de\s+grafiek|met\s+behulp\s+van\s+het\s+diagram|oppervlakte\s+onder\s+de\s+grafiek|helling\s+van\s+de\s+(grafiek|raaklijn)|steepness|\(v,\s*t\)-diagram|\(s,\s*t\)-diagram|\(i,\s*u\)-karakteristiek|\(u,\s*i\)-karakteristiek|in\s+figuur\s+\d+\s+is\s+(de\s+grafiek|het\s+diagram))"
            r")",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Tabel invullen",
        re.compile(
            r"\b(vul\s+(de\s+)?tabel|tabel\s+(aanvullen|invullen)|omcirkel\b|kruis\s+aan|zet\s+een\s+kruisje)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Reactievergelijking",
        re.compile(
            r"\b(reactievergelijking\w*|halfreactie\w*|totaalreactie|kloppend\s+maken|vergelijking\s+van\s+de\s+reactie)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Berekenen",
        re.compile(
            r"\b(bereken\w*|reken\s+uit|hoeveel\s+(gram|mol|liter|meter|joule|watt|volt|ampère|procent|keer|seconden|minuten|uur|euro)|bepaal\s+de\s+(waarde|grootte|massa|snelheid|tijd|afstand|kracht|energie|spanning|stroomsterkte|concentratie|ph|oppervlakte|inhoud|hoek|kans))\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Algebraïsch / Exact",
        re.compile(
            r"\b(algebraïsch|algebraisch|exact(e)?\s+(bereken|bepaal|oplos|waarde|oppervlakte|lengte|coördinaten)|zonder\s+gebruik\s+van\s+de\s+grafische\s+rekenmachine)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Bewijzen & Afleiden",
        re.compile(
            r"\b(bewijs\w*|leid\s+af|afleiden|toon\s+(met\s+een\s+berekening\s+|algebraïsch\s+)?aan\s+dat|laat\s+zien\s+dat|laat\s+met\s+een\s+berekening\s+zien)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Verklaren & Uitleggen",
        re.compile(
            r"\b(verklaar\w*|leg\s+(uit|deze)|beredeneer\w*|licht\s+(je\s+antwoord\s+)?toe|geef\s+een\s+verklaring|waarom\s+(is|zijn|wordt|worden|kan|kunnen|moet|stijgt|daalt|neemt))\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Binas / Gegevens opzoeken",
        re.compile(r"\b(binas|gegevensboekje|science\s*data|tabel\s+\d+[a-z]?)\b", re.IGNORECASE),
        False,
    ),
    (
        "Citeervraag",
        re.compile(
            r"\b(citeer\w*|quote\b|eerste\s+twee\s+woorden|laatste\s+twee\s+woorden|welke\s+zin\s+uit\s+alinea)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Samenvatten",
        re.compile(r"\b(samenvatt\w*|vat\s+.{0,20}samen|kernzin)\b", re.IGNORECASE),
        False,
    ),
    (
        "Argumentatie & Redeneren",
        re.compile(
            r"\b(argument\w*|drogreden\w*|standpunt\w*|tegenargument|redenering|conclusie|bewering)\b",
            re.IGNORECASE,
        ),
        False,
    ),
    (
        "Tekstverband & Structuur",
        re.compile(
            r"\b(tekstverband\w*|signaalwoord\w*|functie\s+van\s+alinea|gatentekst|welk\s+woord\s+past\s+op\s+plaats|which\s+of\s+the\s+following\s+fits\s+the\s+gap)\b",
            re.IGNORECASE,
        ),
        False,
    ),
]

# Clean domain concept tags across subjects
CONCEPT_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("Raaklijn & Helling", re.compile(r"\b(raaklijn\w*|helling\w*|afgeleide|differentieer\w*|richtingscoëfficiënt)\b", re.IGNORECASE)),
    ("Integraal & Oppervlakte", re.compile(r"\b(integraal\w*|primitieve|oppervlakte\s+van\s+(het\s+)?vlakdeel|omwentelingslichaam)\b", re.IGNORECASE)),
    ("Goniometrie & Cirkels", re.compile(r"\b(sinus|cosinus|tangens|goniometr\w*|eenheidscirkel|radialen|cirkelvergelijking)\b", re.IGNORECASE)),
    ("Krachten & Beweging", re.compile(r"\b(zwaartekracht|wrijvingskracht|spankracht|normaalkracht|lorentzkracht|middelpuntzoekende|versnelling|newton|impuls|arbeid|kinetische\s+energie)\b", re.IGNORECASE)),
    ("Elektrische Schakeling", re.compile(r"\b(schakeling|weerstand|stroomsterkte|spanning|schakelschema|serie|parallel|vermogen|ohm|kirchhoff|condensator|inductie|transformator)\b", re.IGNORECASE)),
    ("Optica & Golven", re.compile(r"\b(lichtstra\w*|lens|breking|spiegel|interferentie|buiging|trilling\w*|golflengte|frequentie|doppler|geluidsgolf|staande\s+golf)\b", re.IGNORECASE)),
    ("Straling & Kernfysica", re.compile(r"\b(radioact\w*|halveringstijd|verval\w*|isotoop|isotopen|foton\w*|röntgen|straling|kernreactie|activiteit|becquerel|sievert)\b", re.IGNORECASE)),
    ("Astrofysica & Quantum", re.compile(r"\b(sterren|planeten|planck|de\s+broglie|quantum|kwantum|tunneling|energietoestand|hubble|roodverschuiving|wien|stefan-boltzmann)\b", re.IGNORECASE)),
    ("Zuur-base & pH", re.compile(r"\b(ph\b|zuur|base|titratie|buffer|indicator|kz\b|kb\b|proton|neutralisatie)\b", re.IGNORECASE)),
    ("Redox & Elektrochemie", re.compile(r"\b(redox|oxidator|reductor|elektrolyse|elektrochemische\s+cel|brandstofcel|batterij|accu|standaardelektrodepotentiaal)\b", re.IGNORECASE)),
    ("Koolstofchemie & Polymeren", re.compile(r"\b(polymeer|polymerisatie|monomeer|ester|amide|eiwit|aminozuur|koolhydraat|alkaan|alkeen|alcohol|carbonzuur|additie|condensatie)\b", re.IGNORECASE)),
    ("Evenwicht & Reactiesnelheid", re.compile(r"\b(evenwicht\w*|katalysator|activeringsenergie|reactiesnelheid|botsende\s+deeltjes|molariteit|rendement|atoomeconomie)\b", re.IGNORECASE)),
    ("DNA & Genetica", re.compile(r"\b(dna|rna|mrna|trna|mutatie|allel\w*|genotype|fenotype|meiose|mitose|chromosoom|stamboom|overerving|evolutie|natuurlijke\s+selectie)\b", re.IGNORECASE)),
    ("Cel & Stofwisseling", re.compile(r"\b(enzym\w*|fotosynthese|dissimilatie|assimilatie|atp\b|mitochondri\w*|membraan|osmose|diffusie|celademhaling)\b", re.IGNORECASE)),
    ("Zenuwstelsel & Hormonen", re.compile(r"\b(neuron|synaps|impuls|actiepotentiaal|hormoon|insuline|adrenaline|hypofyse|homeostase|reflex|zintuig)\b", re.IGNORECASE)),
    ("Afweer & Gezondheid", re.compile(r"\b(antistof|antigeen|b-cel|t-cel|macrofaag|vaccin\w*|immuun\w*|afweer|virus|bacterie|pathogeen)\b", re.IGNORECASE)),
    ("Ecologie & Kringlopen", re.compile(r"\b(ecosysteem|voedselweb|voedselketen|stikstof\w*|koolstofkringloop|biodiversiteit|populatie|successie|draagkracht|symbiose)\b", re.IGNORECASE)),
    ("Kansrekening & Statistiek", re.compile(r"\b(kans\w*|binomiaal|normale\s+verdeling|standaardafwijking|hypothese|toetsing|correlatie|regressie|verwachtingswaarde)\b", re.IGNORECASE)),
    ("Complexe Getallen & Matrices", re.compile(r"\b(complex\w*\s+getal|imaginair|euler|matrix|matrices|overgangsmatrix|markov|graaf|grafen|differentievergelijking)\b", re.IGNORECASE)),
    ("Ruimtemeetkunde & Vectoren", re.compile(r"\b(vector\w*|inproduct|normaalvector|vlakvergelijking|parametervoorstelling|kruisende\s+lijnen|afstand\s+tot\s+vlak|kubus|piramide|cilinder|bol)\b", re.IGNORECASE)),
    ("Trainingsleer & Fysiologie", re.compile(r"\b(supercompensatie|energiesysteem|atp-cp|vo2max|hartminuutvolume|slagvolume|lactaat|anaeroob|aeroob|biomechanica)\b", re.IGNORECASE)),
    ("Motorisch Leren & Sportbeleid", re.compile(r"\b(open-loop|closed-loop|impliciet\s+leren|expliciet\s+leren|tgfu|leerfase|wada|doping|trickle-down|sportparticipatie)\b", re.IGNORECASE)),
]


def build_tags_for_question(
    q: dict[str, Any],
    context_map: dict[str, dict[str, Any]],
) -> list[str]:
    ctx = context_map.get(q.get("context_id") or "") if q.get("context_id") else None

    question_and_context = "\n".join(
        part
        for part in [
            q.get("group_title") or "",
            q.get("intro_text") or "",
            q.get("question_text") or "",
            (ctx.get("title") or "") if ctx else "",
            (ctx.get("content") or "")[:1500] if ctx else "",
        ]
        if part
    )

    rubric_text = "\n".join(
        [
            q.get("model_answer") or "",
            *(
                (r.get("criterion") or "")
                for r in (q.get("rubric") or [])
                if isinstance(r, dict)
            ),
        ]
    )

    full_with_rubric = f"{question_and_context}\n{rubric_text}"

    action_tags: list[str] = []
    concept_tags: list[str] = []

    if q.get("worksheet_image") or re.search(r"\buitwerkbijlage\b", question_and_context, re.IGNORECASE):
        action_tags.append("Uitwerkbijlage")

    if q.get("is_multiple_choice"):
        action_tags.append("Meerkeuzevraag")

    for label, pattern, use_rubric in ACTION_RULES:
        haystack = full_with_rubric if use_rubric else question_and_context
        if pattern.search(haystack):
            if label not in action_tags:
                action_tags.append(label)

    # Ensure specific drawing tags also carry the parent "Tekenen & Construeren" tag
    if any(
        t in action_tags
        for t in ("Lijnen tekenen", "Grafiek tekenen", "Vectoren & Krachten tekenen", "Structuurformule tekenen")
    ) and "Tekenen & Construeren" not in action_tags:
        action_tags.append("Tekenen & Construeren")

    for label, pattern in CONCEPT_RULES:
        if pattern.search(question_and_context):
            if label not in concept_tags:
                concept_tags.append(label)

    # Combine: action tags first (up to 5), then concept tags (up to 4)
    combined: list[str] = []
    for tag in action_tags[:5] + concept_tags[:4]:
        if tag not in combined:
            combined.append(tag)

    # Keep up to 2 clean existing subtopics if we still have very few tags
    if len(combined) < 2:
        for old in q.get("subtopics") or []:
            if isinstance(old, str) and len(old.strip()) >= 4:
                cleaned = old.strip()
                cleaned_cap = cleaned[0].upper() + cleaned[1:]
                if cleaned_cap not in combined:
                    combined.append(cleaned_cap)
                if len(combined) >= 3:
                    break

    return combined


def enrich_all_exams(exams_dir: Path) -> dict[str, int]:
    files = sorted(glob.glob(str(exams_dir / "*.json")))
    stats: dict[str, int] = {
        "exams": len(files),
        "questions": 0,
        "with_tags": 0,
        "lijnen_tekenen": 0,
        "tekenen_construeren": 0,
        "uitwerkbijlage": 0,
        "berekenen": 0,
        "verklaren": 0,
    }

    for file_path in files:
        p = Path(file_path)
        data = json.loads(p.read_text(encoding="utf-8"))
        context_map = {
            c["id"]: c
            for c in (data.get("contexts") or [])
            if isinstance(c, dict) and "id" in c
        }

        for q in data.get("questions") or []:
            stats["questions"] += 1
            tags = build_tags_for_question(q, context_map)
            q["subtopics"] = tags
            if tags:
                stats["with_tags"] += 1
            if "Lijnen tekenen" in tags:
                stats["lijnen_tekenen"] += 1
            if "Tekenen & Construeren" in tags:
                stats["tekenen_construeren"] += 1
            if "Uitwerkbijlage" in tags:
                stats["uitwerkbijlage"] += 1
            if "Berekenen" in tags:
                stats["berekenen"] += 1
            if "Verklaren & Uitleggen" in tags:
                stats["verklaren"] += 1

        p.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    return stats


if __name__ == "__main__":
    repo_root = Path(__file__).resolve().parent.parent
    result = enrich_all_exams(repo_root / "data" / "exams")
    print(json.dumps(result, indent=2))
