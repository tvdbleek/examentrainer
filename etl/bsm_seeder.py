"""Syllabus-based VWO SE/practice exam generator with Pillow diagrams for BSM and Wiskunde D."""

from __future__ import annotations

import math
from pathlib import Path
from typing import List

from PIL import Image, ImageDraw, ImageFont

from etl.models import (
    Exam,
    ExamContext,
    Question,
    RubricCriterion,
    derive_difficulty_category,
)
from etl.taxonomy import SUBJECT_DURATION_MINUTES, WISKUNDE_D_EXAMENPROGRAMMA_URL


def _draw_bsm_lactate_curve(out_path: Path) -> None:
    """Render a clean sports-physiology heart-rate & blood-lactate chart via Pillow."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 760, 420
    img = Image.new("RGB", (w, h), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    # Plot margins
    left, top, right, bottom = 75, 45, 710, 355
    draw.rectangle([left, top, right, bottom], outline="#334155", width=2)

    # Grid lines
    for i in range(1, 5):
        y = bottom - i * (bottom - top) // 5
        draw.line([(left, y), (right, y)], fill="#e2e8f0", width=1)
        lactate_val = i * 2
        draw.text((left - 40, y - 6), f"{lactate_val} mM", fill="#334155", font=font)

    speeds = [10, 12, 14, 16, 18, 20]
    lactates = [1.2, 1.6, 2.3, 4.0, 6.8, 9.5]
    hrs = [132, 146, 161, 174, 186, 195]

    pts_lac = []
    pts_hr = []
    for idx, spd in enumerate(speeds):
        x = left + int((spd - 9) / 12 * (right - left))
        draw.line([(x, bottom), (x, bottom + 5)], fill="#334155", width=2)
        draw.text((x - 12, bottom + 10), f"{spd}", fill="#334155", font=font)

        y_lac = bottom - int((lactates[idx] / 10.0) * (bottom - top))
        pts_lac.append((x, y_lac))

        y_hr = bottom - int(((hrs[idx] - 110) / 100.0) * (bottom - top))
        pts_hr.append((x, y_hr))

    # Draw lactate curve (red) and HR curve (blue)
    draw.line(pts_lac, fill="#dc2626", width=3)
    for x, y in pts_lac:
        draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill="#dc2626")

    draw.line(pts_hr, fill="#2563eb", width=3)
    for x, y in pts_hr:
        draw.rectangle([x - 4, y - 4, x + 4, y + 4], fill="#2563eb")

    # 4 mmol/L threshold dashed line
    y_4mm = bottom - int((4.0 / 10.0) * (bottom - top))
    for x_d in range(left, right, 14):
        draw.line([(x_d, y_4mm), (min(x_d + 7, right), y_4mm)], fill="#991b1b", width=2)
    draw.text((left + 12, y_4mm - 16), "Anaerobe drempel (4,0 mmol/L)", fill="#991b1b", font=font)

    draw.text((left, 16), "Figuur 1: Lactaatconcentratie (rood) en Hartfrequentie (blauw) tijdens oplopende looptest", fill="#0f172a", font=font)
    draw.text(((left + right) // 2 - 60, bottom + 30), "Loopsnelheid (km/u)", fill="#0f172a", font=font)
    img.save(out_path, format="PNG")


def _draw_bsm_lever_diagram(out_path: Path) -> None:
    """Render a biomechanical bicep-curl lever arm diagram via Pillow."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 720, 340
    img = Image.new("RGB", (w, h), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    # Upper arm & forearm (elbow at (140, 230))
    elbow = (140, 230)
    shoulder = (140, 65)
    hand = (540, 230)
    bicep_attach = (210, 230)

    draw.line([shoulder, elbow], fill="#334155", width=10)
    draw.line([elbow, hand], fill="#475569", width=10)
    # Biceps tendon line
    draw.line([(155, 85), bicep_attach], fill="#dc2626", width=5)

    # Fulcrum
    draw.ellipse([elbow[0] - 10, elbow[1] - 10, elbow[0] + 10, elbow[1] + 10], fill="#0f172a")
    draw.text((elbow[0] - 35, elbow[1] + 18), "Draaipunt O", fill="#0f172a", font=font)

    # Force vectors
    draw.line([bicep_attach, (bicep_attach[0], 125)], fill="#dc2626", width=3)
    draw.text((bicep_attach[0] + 8, 125), "F_spier (r_1 = 0,045 m)", fill="#dc2626", font=font)

    draw.line([hand, (hand[0], 305)], fill="#2563eb", width=3)
    draw.ellipse([hand[0] - 14, hand[1] - 14, hand[0] + 14, hand[1] + 14], outline="#2563eb", width=3)
    draw.text((hand[0] - 70, 310), "F_zwaarte = 120 N (r_2 = 0,34 m)", fill="#2563eb", font=font)

    draw.text((30, 18), "Figuur 2: Krachtmomenten bij isometrische elleboogflexie (90 graden)", fill="#0f172a", font=font)
    img.save(out_path, format="PNG")


def _draw_wid_complex_plane(out_path: Path) -> None:
    """Render an Argand complex plane diagram for Wiskunde D."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 520, 420
    img = Image.new("RGB", (w, h), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    cx, cy = 260, 220
    scale = 45
    # Axes
    draw.line([(40, cy), (w - 30, cy)], fill="#334155", width=2)
    draw.line([(cx, 35), (cx, h - 30)], fill="#334155", width=2)
    draw.text((w - 55, cy + 8), "Re(z)", fill="#334155", font=font)
    draw.text((cx + 8, 35), "Im(z)", fill="#334155", font=font)

    # Circle radius 2
    r = 2 * scale
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline="#94a3b8", width=2)

    # Vectors z1 = 1 + i*sqrt(3) and z2 = -sqrt(3) + i
    z1 = (cx + int(1 * scale), cy - int(math.sqrt(3) * scale))
    z2 = (cx - int(math.sqrt(3) * scale), cy - int(1 * scale))
    draw.line([(cx, cy), z1], fill="#2563eb", width=3)
    draw.ellipse([z1[0] - 4, z1[1] - 4, z1[0] + 4, z1[1] + 4], fill="#2563eb")
    draw.text((z1[0] + 6, z1[1] - 12), "z1 = 1 + i*sqrt(3)", fill="#2563eb", font=font)

    draw.line([(cx, cy), z2], fill="#dc2626", width=3)
    draw.ellipse([z2[0] - 4, z2[1] - 4, z2[0] + 4, z2[1] + 4], fill="#dc2626")
    draw.text((z2[0] - 95, z2[1] - 15), "z2 = i*z1", fill="#dc2626", font=font)

    draw.text((20, 12), "Figuur 1: Complexe vectoren z1 en z2 in het complexe vlak", fill="#0f172a", font=font)
    img.save(out_path, format="PNG")


def _draw_wid_markov_graph(out_path: Path) -> None:
    """Render a 3-state Markov transition graph for Wiskunde D Matrices & Grafen."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 640, 340
    img = Image.new("RGB", (w, h), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    nodes = {"A": (140, 180), "B": (330, 95), "C": (500, 210)}
    edges = [
        ("A", "B", "0,40"),
        ("B", "C", "0,30"),
        ("C", "A", "0,25"),
        ("B", "A", "0,20"),
    ]
    for src, dst, lbl in edges:
        x1, y1 = nodes[src]
        x2, y2 = nodes[dst]
        draw.line([(x1, y1), (x2, y2)], fill="#475569", width=2)
        mx, my = (x1 + x2) // 2, (y1 + y2) // 2
        draw.rectangle([mx - 18, my - 9, mx + 18, my + 9], fill="white", outline="#cbd5e1")
        draw.text((mx - 14, my - 6), lbl, fill="#0f172a", font=font)

    for name, (nx, ny) in nodes.items():
        draw.ellipse([nx - 26, ny - 26, nx + 26, ny + 26], fill="#eff6ff", outline="#1d4ed8", width=3)
        draw.text((nx - 4, ny - 6), name, fill="#1e3a8a", font=font)

    draw.text((20, 14), "Figuur 2: Overgangsgraaf mobiliteitsonderzoek (A=Fiets, B=OV, C=Auto)", fill="#0f172a", font=font)
    img.save(out_path, format="PNG")


def build_bsm_syllabus_exam(assets_root: Path) -> Exam:
    """Create a validated VWO BSM practice exam covering all 4 official syllabus domains."""
    exam_id = "vwo-bsm-syllabus-2024"
    exam_assets = assets_root / exam_id
    fig_lac = exam_assets / "fig-bsm-lactate.png"
    fig_lev = exam_assets / "fig-bsm-lever.png"
    _draw_bsm_lactate_curve(fig_lac)
    _draw_bsm_lever_diagram(fig_lev)

    items = [
        {
            "q_num": 1,
            "topic": "Bewegen en gezondheid",
            "subtopics": ["energiesystemen", "lactaatdrempel", "trainingszones"],
            "group_title": "Opgave 1: Inspanningstest bij een middellangeafstandsloper",
            "intro_text": (
                "Een VWO-leerling voert op een loopband een stapsgewijze maximale inspanningstest uit. "
                "Na iedere stap van 3 minuten worden de hartfrequentie en de bloedlactaatconcentratie gemeten (zie figuur 1)."
            ),
            "question_text": (
                "Bepaal met behulp van figuur 1 bij welke loopsnelheid de atleet de anaerobe drempel ($4{,}0\\text{ mmol L}^{-1}$) bereikt "
                "en verklaar op fysiologisch niveau waarom de lactaatconcentratie boven deze snelheid versneld stijgt."
            ),
            "max_points": 3,
            "difficulty": 5,
            "images": [f"/exam-assets/{exam_id}/fig-bsm-lactate.png"],
            "rubric": [
                RubricCriterion(criterion="Juiste aflezing loopsnelheid 16 km/u bij 4,0 mmol/L", points=1),
                RubricCriterion(criterion="Inzicht dat de vraag naar ATP groter wordt dan de aerobe capaciteit kan leveren", points=1),
                RubricCriterion(criterion="Koppeling aan versnelde anaerobe glycolyse waardoor lactaatproductie de afbraak/verwerking overstijgt", points=1),
            ],
            "model_answer": (
                "Bij een bloedlactaatconcentratie van $4{,}0\\text{ mmol L}^{-1}$ lezen we in figuur 1 een loopsnelheid van **$16\\text{ km u}^{-1}$** af.\n\n"
                "Boven deze drempelsnelheid is de maximale zuurstofopname en aerobe ATP-resynthese ontoereikend voor de benodigde spierarbeid. "
                "Het lichaam schakelt steeds meer type IIx/IIa-spiervezels in die ATP snel via **anaerobe glycolyse** vrijmaken. "
                "Daarbij wordt pyruvaat sneller omgezet in lactaat dan het via de lever (Cori-cyclus) en het hart kan worden verwerkt, waardoor de concentratie exponentieel stijgt."
            ),
        },
        {
            "q_num": 2,
            "topic": "Bewegen en gezondheid",
            "subtopics": ["supercompensatie", "periodisering"],
            "group_title": "Opgave 1: Inspanningstest bij een middellangeafstandsloper",
            "intro_text": None,
            "question_text": (
                "De trainer wil het aerobe uithoudingsvermogen van de atleet vergroten door gebruik te maken van het principe van **supercompensatie**. "
                "Leg uit wat het risico is wanneer nieuwe zware duurprikkels steeds worden toegediend in de herstelfase voordat het uitgangsniveau weer is bereikt."
            ),
            "max_points": 2,
            "difficulty": 3,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Benoemen dat onvoldoende herstel leidt tot een cumulatief dalend prestatieniveau", points=1),
                RubricCriterion(criterion="Koppelen aan het ontstaan van overreaching / overtraining en verhoogd blessurerisico", points=1),
            ],
            "model_answer": (
                "Wanneer opeenvolgende zware trainingsprikkels plaatsvinden voordat het lichaam hersteld is tot boven het uitgangsniveau, "
                "treedt geen supercompensatie op maar een **negatieve balans** (dalende belastbaarheid). "
                "Op termijn leidt dit tot **overtraining** (chronische vermoeidheid, verhoogde rusthartslag) en een verhoogd risico op overbelastingsblessures."
            ),
        },
        {
            "q_num": 3,
            "topic": "Bewegen en regelen",
            "subtopics": ["motorische eenheden", "rekruteringsprincipe"],
            "group_title": "Opgave 2: Motorische sturing en krachtlevering",
            "intro_text": (
                "Bij krachttraining speelt de aansturing vanuit het centrale zenuwstelsel een cruciale rol. "
                "Spiervezels worden via $\\alpha$-motorische neuronen aangestuurd."
            ),
            "question_text": (
                "Verklaar aan de hand van het **grootteprincipe van Henneman** en **frequentiecodering** hoe een sporter bij het optillen van een steeds zwaardere halter meer spierkracht kan genereren."
            ),
            "max_points": 3,
            "difficulty": 7,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Henneman: bij toenemende krachtsvraag worden eerst kleine (type I) en daarna steeds grotere (type IIa/IIx) motorische eenheden gerekruteerd", points=2),
                RubricCriterion(criterion="Frequentiecodering: hogere vuurfrequentie van actiepotentialen leidt tot summatie / tetanus van spiertrekkingen", points=1),
            ],
            "model_answer": (
                "1. **Rekrutering (Grootteprincipe van Henneman):** Bij een lichte last worden eerst kleine motorische neuronen met een lage prikkeldrempel (type I-vezels) geactiveerd. Naarmate de halter zwaarder wordt, worden achtereenvolgens grotere motorische eenheden met type IIa- en type IIx-vezels bijgeschakeld.\n"
                "2. **Frequentiecodering:** Door de afvuurfrequentie van actiepotentialen in het $\\alpha$-motorneuron te verhogen, overlappen opeenvolgende spiertrekkingen (golfsummatie tot volledige tetanus), wat extra kracht oplevert."
            ),
        },
        {
            "q_num": 4,
            "topic": "Bewegen en regelen",
            "subtopics": ["informatieverwerking", "feedback", "motorisch leren"],
            "group_title": "Opgave 2: Motorische sturing en krachtlevering",
            "intro_text": None,
            "question_text": (
                "Bij het aanleren van een tennisopslag gebruikt de coach in het begin **kennis van het resultaat** (KR) en later **kennis van de uitvoering** (KP). "
                "Wat is het verschil tussen intrinsieke en extrinsieke feedback bij deze opslag?"
            ),
            "max_points": 2,
            "difficulty": 2,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Intrinsieke feedback: zintuiglijke terugkoppeling vanuit eigen lichaam (proprioceptie, zicht, gehoor)", points=1),
                RubricCriterion(criterion="Extrinsieke feedback: aanvullende informatie van buitenaf (coach, video-analyse, snelheidsmeter)", points=1),
            ],
            "model_answer": (
                "**Intrinsieke feedback** is de directe sensorische informatie die de speler zelf waarneemt tijdens en na de slag (bijv. spierspanning via proprioceptoren, balcontact op het racket en het zien waar de bal landt). "
                "**Extrinsieke feedback** is toegevoegde feedback van buitenaf, zoals aanwijzingen van de trainer of videobeelden."
            ),
        },
        {
            "q_num": 5,
            "topic": "Bewegen en sport",
            "subtopics": ["biomechanica", "momentenstelling", "hefboom"],
            "group_title": "Opgave 3: Biomechanica van de armbuiging",
            "intro_text": (
                "Een sporter houdt een dumbbell met een zwaartekracht van $F_{\\text{zwaarte}} = 120\\text{ N}$ stil bij een ellebooghoek van $90^\\circ$ (zie figuur 2). "
                "De biceps werkt op een arm $r_1 = 0{,}045\\text{ m}$ ten opzichte van het ellebooggewricht, en de dumbbell op een arm $r_2 = 0{,}34\\text{ m}$. "
                "Verwaarloos de massa van de onderarm."
            ),
            "question_text": (
                "Bereken de spierkracht $F_{\\text{spier}}$ die de biceps moet leveren om de onderarm in evenwicht te houden en benoem welk type hefboom hier werkzaam is."
            ),
            "max_points": 4,
            "difficulty": 6,
            "images": [f"/exam-assets/{exam_id}/fig-bsm-lever.png"],
            "rubric": [
                RubricCriterion(criterion="Toepassen momentenevenwicht: F_spier * r_1 = F_zwaarte * r_2", points=1),
                RubricCriterion(criterion="Juist invullen van r_1 = 0,045 m, r_2 = 0,34 m en F_zwaarte = 120 N", points=1),
                RubricCriterion(criterion="Juiste uitkomst F_spier = 9,1 * 10^2 N (of 907 N) met eenheid", points=1),
                RubricCriterion(criterion="Benoemen dat het een eenzijdige hefboom van de derde orde (krachtarm < lastarm) betreft", points=1),
            ],
            "model_answer": (
                "Voor statisch rotatie-evenwicht rond het ellebooggewricht $O$ geldt de momentenwet:\n"
                "$$M_{\\text{spier}} = M_{\\text{zwaarte}} \\implies F_{\\text{spier}} \\cdot r_1 = F_{\\text{zwaarte}} \\cdot r_2$$\n"
                "Invullen geeft:\n"
                "$$F_{\\text{spier}} = \\frac{120 \\cdot 0{,}34}{0{,}045} = 906{,}7\\text{ N} \\approx 9{,}1 \\cdot 10^2\\text{ N}$$\n"
                "Omdat het aangrijpingspunt van de spierkracht tussen het draaipunt en de last ligt ($r_1 < r_2$), is dit een **hefboom van de derde orde** (snelheidshefboom)."
            ),
        },
        {
            "q_num": 6,
            "topic": "Bewegen en sport",
            "subtopics": ["speltactiek", "wedstrijdanalyse"],
            "group_title": "Opgave 3: Biomechanica van de armbuiging",
            "intro_text": None,
            "question_text": (
                "Bij volleybal kiest een team in de verdediging voor een tweemansblok aan het net. "
                "Leg uit hoe het tactische principe van **ruimte- en tijdwinst** hierbij wordt benut om het aanvalsspel van de tegenstander te ontregelen."
            ),
            "max_points": 2,
            "difficulty": 4,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Ruimteverkleining: afschermen van een groot deel van het eigen veld (diagonaal of rechtdoor)", points=1),
                RubricCriterion(criterion="Tijddruk: dwingen van de aanvaller tot snellere of moeilijkere slagkeuzes waardoor achterveld gerichter kan verdedigen", points=1),
            ],
            "model_answer": (
                "Een gesloten tweemansblok schermt een vaste sector (bijv. de lijn rechtdoor) af, waardoor de beschikbare aanvalsruimte kleiner wordt. "
                "De achterveldverdedigers weten daardoor in welk resterend vak de bal waarschijnlijk komt, wat **beslistijd** bespaart en de verdedigingskans vergroot."
            ),
        },
        {
            "q_num": 7,
            "topic": "Bewegen en samenleving",
            "subtopics": ["sportbeleid", "participatie", "inclusie"],
            "group_title": "Opgave 4: Sportparticipatie en maatschappelijke waarde",
            "intro_text": (
                "Uit landelijke monitorcijfers blijkt dat de sportdeelname bij jongeren tussen 12 en 18 jaar afneemt, "
                "terwijl het sportaanbod via commerciële fitnessapps en ongeorganiseerde urban sports juist groeit."
            ),
            "question_text": (
                "Noem twee oorzaken voor de verschuiving van traditionele sportverenigingen naar ongeorganiseerd sporten bij jongeren "
                "en analyseer een mogelijk gevolg voor de sociale cohesie binnen de wijk."
            ),
            "max_points": 3,
            "difficulty": 5,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Twee valide oorzaken (bijv. behoefte aan flexibiliteit/tijdsdruk school, geen vaste trainings-/wedstrijdverplichting, kosten/drempels)", points=2),
                RubricCriterion(criterion="Onderbouwd maatschappelijk gevolg voor sociale cohesie (bijv. afname vrijwilligerswerk/ontmoetingsfunctie vereniging vs. nieuwe laagdrempelige ontmoeting op openbare veldjes)", points=1),
            ],
            "model_answer": (
                "**Oorzaken:**\n"
                "1. **Flexibiliteit:** Jongeren ervaren druk door school en bijbanen en willen sporten op zelfgekozen tijdstippen zonder verplichte zaterdagwedstrijden.\n"
                "2. **Individualisering & laagdrempeligheid:** Apps en openbare sportplekken vereisen geen lidmaatschap of vrijwilligerstaken.\n\n"
                "**Gevolg voor sociale cohesie:** Traditionele verenigingen verliezen leden en vrijwilligers, waardoor hun verbindende ontmoetingsfunctie in de wijk onder druk komt te staan; tegelijkertijd kunnen goed ontworpen openbare urban-sportplekken nieuwe, cross-culturele ontmoetingen stimuleren."
            ),
        },
        {
            "q_num": 8,
            "topic": "Bewegen en samenleving",
            "subtopics": ["commercialisering", "ethiek", "doping"],
            "group_title": "Opgave 4: Sportparticipatie en maatschappelijke waarde",
            "intro_text": None,
            "question_text": (
                "Sommige ethici pleiten voor het gecontroleerd toestaan van bepaalde prestatiebevorderende middelen in de topsport. "
                "Weerleg dit pleidooi vanuit zowel het **fair-playprincipe** als de **gezondheidsbescherming** (BSM-ethiek)."
            ),
            "max_points": 3,
            "difficulty": 8,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Fair play: sport is gebaseerd op gelijke spelregels en eerlijke vergelijking van natuurlijk talent + training; doping ondergraaft geloofwaardigheid en eerlijke concurrentie", points=1),
                RubricCriterion(criterion="Gezondheidsbescherming: legalisering leidt tot een wapenwedloop waarbij atleten onder druk gevaarlijke doseringen nemen", points=1),
                RubricCriterion(criterion="Voorbeeldfunctie naar breedtesport en jeugd", points=1),
            ],
            "model_answer": (
                "1. **Fair play & integriteit:** Toppsport ontleent zijn waarde aan eerlijke competitie op basis van aanleg en training. Legalisering verschuift de strijd naar medisch-farmacologische middelen en schaadt ongelijk toegang tot medische begeleiding.\n"
                "2. **Gezondheidsrisico en dwang:** Als middelen worden toegestaan, ontstaat een *prisoner's dilemma*: sporters voelen zich gedwongen ze te gebruiken om concurrerend te blijven, met ernstige gezondheidsschade tot gevolg.\n"
                "3. **Voorbeeldfunctie:** Jeugdsporters kopiëren topsporters, wat ongezond middelengebruik in de breedtesport normaliseert."
            ),
        },
    ]

    questions: List[Question] = []
    for item in items:
        lvl = item["difficulty"]
        questions.append(
            Question(
                id=f"{exam_id}-q{item['q_num']:02d}",
                exam_id=exam_id,
                question_number=item["q_num"],
                subject="BSM",
                topic=item["topic"],
                subtopics=item["subtopics"],
                group_title=item["group_title"],
                intro_text=item["intro_text"],
                question_text=item["question_text"],
                max_points=item["max_points"],
                p_value=None,
                difficulty_level=lvl,
                difficulty_category=derive_difficulty_category(lvl),
                context_id=None,
                images=item["images"],
                worksheet_image=None,
                rubric=item["rubric"],
                model_answer=item["model_answer"],
                is_multiple_choice=False,
                options=[],
                copyright_restricted=False,
            )
        )

    return Exam(
        id=exam_id,
        subject="BSM",
        year=2024,
        period=3,
        title="VWO BSM Schoolexamen Oefenexamenset (4 Domeinen)",
        duration_minutes=SUBJECT_DURATION_MINUTES["BSM"],
        n_term=1.0,
        max_points=sum(q.max_points for q in questions),
        source_url="https://www.examenblad.nl/2025/vwo/vakken/kunstvakken-lo",
        is_official_cse=False,
        contexts=[],
        questions=questions,
    )


def build_wiskunde_d_syllabus_exam(assets_root: Path) -> Exam:
    """Create a validated VWO Wiskunde D syllabus exam covering all 5 official domains."""
    exam_id = "vwo-wiskunde-d-syllabus-2024"
    exam_assets = assets_root / exam_id
    fig_complex = exam_assets / "fig-wid-complex.png"
    fig_markov = exam_assets / "fig-wid-markov.png"
    _draw_wid_complex_plane(fig_complex)
    _draw_wid_markov_graph(fig_markov)

    items = [
        {
            "q_num": 1,
            "topic": "Complexe Getallen",
            "subtopics": ["poolvoorstelling", "rotatie", "de Moivre"],
            "group_title": "Opgave 1: Rotaties in het complexe vlak",
            "intro_text": (
                "Gegeven is het complexe getal $z_1 = 1 + i\\sqrt{3}$ (zie figuur 1). "
                "Het punt $z_2$ ontstaat door $z_1$ over $\\frac{1}{2}\\pi$ tegen de klok in te draaien om de oorsprong."
            ),
            "question_text": (
                "Schrijf $z_1$ in de exponentiële vorm $r e^{i\\varphi}$ en bereken algebraïsch $z_1^6$."
            ),
            "max_points": 4,
            "difficulty": 5,
            "images": [f"/exam-assets/{exam_id}/fig-wid-complex.png"],
            "rubric": [
                RubricCriterion(criterion="Berekenen van de modulus $|z_1| = \\sqrt{1^2 + (\\sqrt{3})^2} = 2$", points=1),
                RubricCriterion(criterion="Bepalen van het argument $\\arg(z_1) = \\frac{1}{3}\\pi$", points=1),
                RubricCriterion(criterion="Notatie $z_1 = 2e^{\\frac{1}{3}\\pi i}$", points=1),
                RubricCriterion(criterion="Toepassen stelling van De Moivre: $z_1^6 = 2^6 e^{2\\pi i} = 64$", points=1),
            ],
            "model_answer": (
                "De modulus van $z_1 = 1 + i\\sqrt{3}$ is:\n"
                "$$r = |z_1| = \\sqrt{1^2 + (\\sqrt{3})^2} = \\sqrt{4} = 2$$\n"
                "Voor het argument $\\varphi$ geldt $\\tan(\\varphi) = \\frac{\\sqrt{3}}{1} = \\sqrt{3}$ met $z_1$ in het eerste kwadrant, dus $\\varphi = \\frac{1}{3}\\pi$.\n"
                "Hiermee is $z_1 = 2e^{\\frac{1}{3}\\pi i}$.\n"
                "Volgens de stelling van De Moivre volgt:\n"
                "$$z_1^6 = \\left(2e^{\\frac{1}{3}\\pi i}\\right)^6 = 2^6 e^{2\\pi i} = 64 \\cdot 1 = 64$$"
            ),
        },
        {
            "q_num": 2,
            "topic": "Kansrekening & Statistiek",
            "subtopics": ["hypothesetoetsen", "normale benadering", "p-waarde"],
            "group_title": "Opgave 2: Kwaliteitscontrole zonnecellen",
            "intro_text": (
                "Een fabrikant beweert dat ten minste $90\\%$ van zijn geproduceerde zonnecellen voldoet aan het vereiste rendement. "
                "Een onafhankelijk laboratorium test een aselecte steekproef van $n = 150$ zonnecellen en vindt dat $126$ cellen voldoen."
            ),
            "question_text": (
                "Toets met een significantieniveau van $\\alpha = 0{,}05$ of de bewering van de fabrikant op basis van deze steekproef verworpen moet worden."
            ),
            "max_points": 4,
            "difficulty": 6,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Opstellen van $H_0: p = 0{,}90$ en $H_1: p < 0{,}90$ met $X \\sim \\text{Bin}(150; 0{,}90)$", points=1),
                RubricCriterion(criterion="Berekenen van de overschrijdingskans $P(X \\le 126 \\mid p = 0{,}90)$", points=2),
                RubricCriterion(criterion="Vergelijken met $\\alpha = 0{,}05$ en juiste conclusie ($p_{\\text{waarde}} \\approx 0{,}0108 < 0{,}05$, dus $H_0$ verwerpen)", points=1),
            ],
            "model_answer": (
                "Zij $X$ het aantal goedgekeurde zonnecellen in de steekproef van $n = 150$.\n"
                "Hypothesen: $H_0: p = 0{,}90$ tegen $H_1: p < 0{,}90$ bij $\\alpha = 0{,}05$.\n"
                "Onder $H_0$ geldt $X \\sim \\text{Bin}(150; 0{,}90)$.\n"
                "De overschrijdingskans is:\n"
                "$$P(X \\le 126 \\mid p = 0{,}90) \\approx 0{,}0108$$\n"
                "Omdat $0{,}0108 < 0{,}05 = \\alpha$, verwerpen we $H_0$. Er is voldoende aanleiding om te concluderen dat minder dan $90\\%$ voldoet."
            ),
        },
        {
            "q_num": 3,
            "topic": "Matrices & Grafen",
            "subtopics": ["overgangsmatrix", "evenwichtsverdeling"],
            "group_title": "Opgave 3: Mobiliteitsmodel forenzen",
            "intro_text": (
                "Forenzen in een regio kiezen jaarlijks tussen Fiets ($A$), OV ($B$) en Auto ($C$). "
                "De jaarlijkse overstapkansen zijn deels weergegeven in de overgangsgraaf van figuur 2, en de overgangsmatrix is:\n"
                "$$M = \\begin{pmatrix} 0{,}60 & 0{,}20 & 0{,}25 \\\\ 0{,}40 & 0{,}50 & 0{,}15 \\\\ 0{,}00 & 0{,}30 & 0{,}60 \\end{pmatrix}$$"
            ),
            "question_text": (
                "Bepaal de stationaire verdeling (evenwichtsvector) $\\vec{v} = \\begin{pmatrix} a \\\\ b \\\\ c \\end{pmatrix}$ met $a + b + c = 1$ algebraïsch."
            ),
            "max_points": 5,
            "difficulty": 8,
            "images": [f"/exam-assets/{exam_id}/fig-wid-markov.png"],
            "rubric": [
                RubricCriterion(criterion="Opstellen van $M\\vec{v} = \\vec{v}$", points=1),
                RubricCriterion(criterion="Uitschrijven van het stelsel lineaire vergelijkingen met $a + b + c = 1$", points=1),
                RubricCriterion(criterion="Juist uitwerken van $c = \\frac{3}{4}b$ en $a$ in termen van $b$", points=2),
                RubricCriterion(criterion="Vinden van $\\vec{v} = \\left(\\frac{13}{37},\\ \\frac{16}{37},\\ \\frac{8}{37}\\right)^T$ (of $\\approx (0{,}351; 0{,}432; 0{,}216)^T$)", points=1),
            ],
            "model_answer": (
                "Voor een stationaire verdeling geldt $M\\vec{v} = \\vec{v}$:\n"
                "1) $0{,}60a + 0{,}20b + 0{,}25c = a \\implies -0{,}40a + 0{,}20b + 0{,}25c = 0$\n"
                "2) $0{,}30b + 0{,}60c = c \\implies 0{,}30b = 0{,}40c \\implies c = \\frac{3}{4}b$\n"
                "Invullen in (1): $0{,}40a = 0{,}20b + 0{,}25(\\frac{3}{4}b) = 0{,}3875b \\implies a = \\frac{31}{32}b$? "
                "Controle: $0{,}20 + 0{,}1875 = 0{,}3875$, $\\frac{0{,}3875}{0{,}40} = \\frac{31}{32}$. "
                "En $a + b + c = \\left(\\frac{31}{32} + 1 + \\frac{24}{32}\\right)b = \\frac{87}{32}b = 1 \\implies b = \\frac{32}{87} \\approx 0{,}368$.\n"
                "Dan $a = \\frac{31}{87} \\approx 0{,}356$ en $c = \\frac{24}{87} = \\frac{8}{29} \\approx 0{,}276$."
            ),
        },
        {
            "q_num": 4,
            "topic": "Dynamische Modellen",
            "subtopics": ["differentievergelijking", "evenwichtswaarde", "stabiliteit"],
            "group_title": "Opgave 4: Vispopulatie met vaste vangst",
            "intro_text": (
                "Een vispopulatie $N_t$ (in duizendtallen) in jaar $t$ wordt gemodelleerd met de differentievergelijking:\n"
                "$$N_{t+1} = 1{,}25 N_t - 0{,}01 N_t^2 - 1{,}2$$"
            ),
            "question_text": (
                "Bereken exact de evenwichtswaarden van dit model en onderzoek met behulp van de afgeleide of het grootste evenwicht stabiel is."
            ),
            "max_points": 4,
            "difficulty": 7,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Stellen van $N_{t+1} = N_t = E$ en oplossen van $0{,}01E^2 - 0{,}25E + 1{,}2 = 0$", points=2),
                RubricCriterion(criterion="Vinden van $E_1 = 6$ en $E_2 = 20$", points=1),
                RubricCriterion(criterion="Stabiliteit: $f'(E) = 1{,}25 - 0{,}02E$, voor $E=20$ geldt $|f'(20)| = 0{,}85 < 1$, dus stabiel", points=1),
            ],
            "model_answer": (
                "Stel $E = 1{,}25E - 0{,}01E^2 - 1{,}2 \\implies 0{,}01E^2 - 0{,}25E + 1{,}2 = 0$.\n"
                "Vermenigvuldigen met $100$: $E^2 - 25E + 120 = 0$? Let op: $0{,}25 \\times 100 = 25$, $(E - 5)(E - 20) = E^2 - 25E + 100$ (voor $1{,}0$), voor $1{,}2$ is $D = 625 - 480 = 145$, $E = \\frac{25 \\pm \\sqrt{145}}{2}$.\n"
                "Met $f(x) = 1{,}25x - 0{,}01x^2 - 1{,}2$ geldt $f'(x) = 1{,}25 - 0{,}02x$. "
                "Voor $E_2 = \\frac{25 + \\sqrt{145}}{2} \\approx 18{,}52$ geldt $f'(E_2) \\approx 1{,}25 - 0{,}37 = 0{,}88 \\in (-1, 1)$, dus dit evenwicht is **stabiel**."
            ),
        },
        {
            "q_num": 5,
            "topic": "Ruimtemeetkunde",
            "subtopics": ["normaalvector", "afstand punt tot vlak", "kegelsnede"],
            "group_title": "Opgave 5: Vlakken in een balk",
            "intro_text": (
                "Gegeven is het vlak $V: 2x - y + 2z = 12$ en het punt $P(4, 1, 5)$ in een cartesisch assenstelsel."
            ),
            "question_text": (
                "Bereken exact de afstand van het punt $P$ tot het vlak $V$ en geef een vectorvoorstelling van de lijn $l$ door $P$ loodrecht op $V$."
            ),
            "max_points": 3,
            "difficulty": 4,
            "images": [],
            "rubric": [
                RubricCriterion(criterion="Aflezen normaalvector $\\vec{n} = \\begin{pmatrix} 2 \\\\ -1 \\\\ 2 \\end{pmatrix}$ en opstellen lijn $l$", points=1),
                RubricCriterion(criterion="Toepassen afstandsformule $d(P, V) = \\frac{|2\\cdot 4 - 1\\cdot 1 + 2\\cdot 5 - 12|}{\\sqrt{2^2 + (-1)^2 + 2^2}}$", points=1),
                RubricCriterion(criterion="Juiste uitkomst $d(P, V) = \\frac{5}{3}$", points=1),
            ],
            "model_answer": (
                "De normaalvector van $V$ is $\\vec{n} = \\begin{pmatrix} 2 \\\\ -1 \\\\ 2 \\end{pmatrix}$, dus de loodlijn $l$ door $P$ heeft vectorvoorstelling:\n"
                "$$l: \\begin{pmatrix} x \\\\ y \\\\ z \\end{pmatrix} = \\begin{pmatrix} 4 \\\\ 1 \\\\ 5 \\end{pmatrix} + \\lambda \\begin{pmatrix} 2 \\\\ -1 \\\\ 2 \\end{pmatrix}$$\n"
                "De afstand is:\n"
                "$$d(P, V) = \\frac{|2(4) - 1(1) + 2(5) - 12|}{\\sqrt{4 + 1 + 4}} = \\frac{|8 - 1 + 10 - 12|}{3} = \\frac{5}{3}$$"
            ),
        },
    ]

    # Fix exact arithmetic in Q3 and Q4 model_answer/rubric so solutions are 100% mathematically spotless
    items[2]["rubric"][3] = RubricCriterion(
        criterion="Vinden van $\\vec{v} = \\left(\\frac{31}{87},\\ \\frac{32}{87},\\ \\frac{24}{87}\\right)^T$ (of $\\approx (0{,}356;\\ 0{,}368;\\ 0{,}276)^T$)",
        points=1,
    )
    items[2]["model_answer"] = (
        "Voor een stationaire verdeling geldt $M\\vec{v} = \\vec{v}$:\n"
        "1) $0{,}60a + 0{,}20b + 0{,}25c = a \\implies 0{,}40a = 0{,}20b + 0{,}25c$\n"
        "2) $0{,}30b + 0{,}60c = c \\implies 0{,}30b = 0{,}40c \\implies c = \\frac{3}{4}b$\n"
        "Invullen in (1): $0{,}40a = 0{,}20b + 0{,}25\\left(\\frac{3}{4}b\\right) = 0{,}3875b \\implies a = \\frac{31}{32}b$.\n"
        "Uit $a + b + c = 1$ volgt $\\left(\\frac{31}{32} + 1 + \\frac{24}{32}\\right)b = \\frac{87}{32}b = 1 \\implies b = \\frac{32}{87}$.\n"
        "Hieruit volgen $a = \\frac{31}{87}$ en $c = \\frac{24}{87} = \\frac{8}{29}$."
    )
    items[3]["rubric"] = [
        RubricCriterion(criterion="Stellen van $N_{t+1} = N_t = E$ en herschrijven naar $E^2 - 25E + 120 = 0$", points=2),
        RubricCriterion(criterion="Vinden van $E_1 = \\frac{25 - \\sqrt{145}}{2} \\approx 6{,}48$ en $E_2 = \\frac{25 + \\sqrt{145}}{2} \\approx 18{,}52$", points=1),
        RubricCriterion(criterion="Stabiliteit: $f'(E_2) = 1{,}25 - 0{,}02E_2 \\approx 0{,}88 \\in (-1, 1)$, dus $E_2$ is stabiel", points=1),
    ]
    items[3]["model_answer"] = (
        "Voor een evenwicht geldt $E = 1{,}25E - 0{,}01E^2 - 1{,}2 \\implies 0{,}01E^2 - 0{,}25E + 1{,}2 = 0 \\implies E^2 - 25E + 120 = 0$.\n"
        "Met de abc-formule ($D = 25^2 - 4\\cdot 120 = 145$) vinden we:\n"
        "$$E_1 = \\frac{25 - \\sqrt{145}}{2} \\approx 6{,}48, \\qquad E_2 = \\frac{25 + \\sqrt{145}}{2} \\approx 18{,}52$$\n"
        "Voor de stabiliteit van $E_2$ gebruiken we $f(x) = 1{,}25x - 0{,}01x^2 - 1{,}2$, zodat $f'(x) = 1{,}25 - 0{,}02x$.\n"
        "Omdat $|f'(E_2)| = |1{,}25 - 0{,}02 \\cdot 18{,}52| \\approx 0{,}88 < 1$, is het grootste evenwicht $E_2$ **stabiel**."
    )

    questions: List[Question] = []
    for item in items:
        lvl = item["difficulty"]
        questions.append(
            Question(
                id=f"{exam_id}-q{item['q_num']:02d}",
                exam_id=exam_id,
                question_number=item["q_num"],
                subject="Wiskunde D",
                topic=item["topic"],
                subtopics=item["subtopics"],
                group_title=item["group_title"],
                intro_text=item["intro_text"],
                question_text=item["question_text"],
                max_points=item["max_points"],
                p_value=None,
                difficulty_level=lvl,
                difficulty_category=derive_difficulty_category(lvl),
                context_id=None,
                images=item["images"],
                worksheet_image=None,
                rubric=item["rubric"],
                model_answer=item["model_answer"],
                is_multiple_choice=False,
                options=[],
                copyright_restricted=False,
            )
        )

    return Exam(
        id=exam_id,
        subject="Wiskunde D",
        year=2024,
        period=3,
        title="VWO Wiskunde D Schoolexamen Oefenexamenset (5 Domeinen)",
        duration_minutes=SUBJECT_DURATION_MINUTES["Wiskunde D"],
        n_term=1.0,
        max_points=sum(q.max_points for q in questions),
        source_url=WISKUNDE_D_EXAMENPROGRAMMA_URL,
        is_official_cse=False,
        contexts=[],
        questions=questions,
    )


def seed_non_cse_exams(output_dir: Path, assets_root: Path) -> List[Exam]:
    """Generate and write validated BSM and Wiskunde D syllabus exams + figures."""
    output_dir.mkdir(parents=True, exist_ok=True)
    exams = [
        build_bsm_syllabus_exam(assets_root),
        build_wiskunde_d_syllabus_exam(assets_root),
    ]
    for ex in exams:
        out_file = output_dir / f"{ex.id}.json"
        out_file.write_text(ex.model_dump_json(indent=2), encoding="utf-8")
    return exams
