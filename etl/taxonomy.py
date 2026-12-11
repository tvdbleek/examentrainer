"""Official VWO subject taxonomy, durations, and deterministic classification keywords."""

from __future__ import annotations

from typing import Dict, List, Literal

Subject = Literal[
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde B",
    "Wiskunde D",
    "Biologie",
    "Nederlands",
    "Engels",
    "BSM",
]

DifficultyCategory = Literal["makkelijk", "gemiddeld", "moeilijk"]

SUBJECTS: List[Subject] = [
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde B",
    "Wiskunde D",
    "Biologie",
    "Nederlands",
    "Engels",
    "BSM",
]

SUBJECT_TOPICS: Dict[Subject, List[str]] = {
    "Natuurkunde": [
        "Mechanica",
        "Elektriciteit & Magnetisme",
        "Straling & Materie",
        "Trillingen & Golven",
        "Astrofysica",
        "Quantumwereld & Relativiteit",
    ],
    "Scheikunde": [
        "Zuren & Basen",
        "Redox & Elektrochemie",
        "Koolstofchemie",
        "Reactiesnelheid & Evenwicht",
        "Analytische Chemie",
        "Groene Chemie & Materialen",
    ],
    "Wiskunde B": [
        "Functies & Grafieken",
        "Differentiaalrekening",
        "Integraalrekening",
        "Goniometrie",
        "Meetkunde met Coördinaten",
        "Vectoren",
    ],
    "Wiskunde D": [
        "Kansrekening & Statistiek",
        "Complexe Getallen",
        "Dynamische Modellen",
        "Matrices & Grafen",
        "Ruimtemeetkunde",
    ],
    "Biologie": [
        "Celbiologie & Stofwisseling",
        "Genetica & Evolutie",
        "Ecologie & Duurzaamheid",
        "Regeling & Waarneming (Zenuwstelsel/Hormonen)",
        "Afweer & Gezondheid",
        "Voortplanting",
    ],
    "Nederlands": [
        "Tekstbegrip & Structuur",
        "Argumentatieleer",
        "Samenvatten",
        "Stijl & Toon",
    ],
    "Engels": [
        "Hoofdgedachte & Conclusies",
        "Detailvragen & Citeervragen",
        "Toon, Houding & Doel",
        "Tekstverbanden & Gatenteksten",
    ],
    "BSM": [
        "Bewegen en regelen",
        "Bewegen en gezondheid",
        "Bewegen en samenleving",
        "Bewegen en sport",
    ],
}

SUBJECT_DURATION_MINUTES: Dict[Subject, int] = {
    "Natuurkunde": 180,
    "Scheikunde": 180,
    "Wiskunde B": 180,
    "Wiskunde D": 180,
    "Biologie": 180,
    "Nederlands": 180,
    "Engels": 150,
    "BSM": 120,
}

SUBJECT_MINUTES_PER_POINT: Dict[Subject, float] = {
    "Natuurkunde": 2.4,
    "Scheikunde": 2.4,
    "Wiskunde B": 2.3,
    "Wiskunde D": 2.4,
    "Biologie": 2.3,
    "Nederlands": 3.5,
    "Engels": 3.2,
    "BSM": 2.4,
}

TOPIC_KEYWORDS: Dict[Subject, Dict[str, List[str]]] = {
    "Natuurkunde": {
        "Mechanica": [
            "kracht", "snelheid", "versnelling", "arbeid", "energie", "kinetisch",
            "potentieel", "zwaartekracht", "wrijving", "impuls", "massa", "newton",
            "baan", "beweging", "v-t", "s-t", "vermogen", "rendement", "hefboom",
        ],
        "Elektriciteit & Magnetisme": [
            "spanning", "stroomsterkte", "weerstand", "schakeling", "magnetisch",
            "lorentzkracht", "inductie", "flux", "spoel", "condensator", "elektron",
            "veld", "ampère", "volt", "ohm", "watt", "transformator", "lading",
        ],
        "Straling & Materie": [
            "straling", "verval", "halveringstijd", "activiteit", "becquerel", "isotoop",
            "kern", "foton", "röntgen", "alfa", "bèta", "gamma", "dosis", "absorptie",
            "ioniserend", "kernsplitsing", "kernfusie", "massa-defect", "drachten",
        ],
        "Trillingen & Golven": [
            "trilling", "frequentie", "golflengte", "amplitude", "periode", "resonantie",
            "staand", "doppler", "geluid", "interferentie", "fase", "harmonisch", "veer",
            "slinger", "decibel", "lichtbreking", "tralie", "spectrum",
        ],
        "Astrofysica": [
            "ster", "planeet", "zon", "lichtkracht", "hertzsprung", "planck", "wien",
            "roodverschuiving", "hubble", "melkweg", "exoplaneet", "gravitatiewet",
            "kepler", "omlooptijd", "parsec", "lichtjaar", "temperatuur", "stralingscurve",
        ],
        "Quantumwereld & Relativiteit": [
            "quantum", "de broglie", "tunneling", "heisenberg", "foto-elektrisch",
            "uittree-energie", "energietoestand", "waterstof", "opgesloten", "put",
            "relativiteit", "lorentzfactor", "tijddilatatie", "lengtekrimp", "e=mc",
        ],
    },
    "Scheikunde": {
        "Zuren & Basen": [
            "zuur", "base", "ph", "poh", "buffer", "titratie", "equivalence", "kz", "kb",
            "pkz", "proton", "h3o+", "oh-", "indicator", "amfolyt", "sterk zuur", "zwak zuur",
        ],
        "Redox & Elektrochemie": [
            "redox", "oxidator", "reductor", "halfreactie", "elektrode", "elektrolyse",
            "brandstofcel", "batterij", "accu", "spanning", "elektronenoverdracht",
            "standaardelektrodepotentiaal", "binas 48", "anode", "kathode",
        ],
        "Koolstofchemie": [
            "alkaan", "alkeen", "ester", "carbonzuur", "alcohol", "amine", "amide",
            "polymeer", "additie", "condensatie", "structuurformule", "isomeer",
            "stereoisomeer", "asymmetrisch", "spiegelbeeld", "hydrolyse", "eiwit", "peptide",
        ],
        "Reactiesnelheid & Evenwicht": [
            "evenwicht", "reactiesnelheid", "katalysator", "activeringsenergie", "le chatelier",
            "botsing", "concentratiebreuk", "k", "endotherm", "exotherm", "reactiewarmte",
            "enthalpie", "energie-diagram", "overgangstoestand",
        ],
        "Analytische Chemie": [
            "chromatografie", "massaspectrum", "nmr", "ir-spectrum", "retentietijd",
            "piek", "m/z", "spectrometrie", "detectie", "kalibratielijn", "extinctie",
            "lambert-beer", "analyse", "bepaling",
        ],
        "Groene Chemie & Materialen": [
            "atoomeconomie", "e-factor", "rendement", "groene chemie", "duurzaam",
            "biobased", "recycling", "kunststof", "lewis", "blokschema", "recirculatie",
            "afval", "energieverbruik", "materiaal", "koolstofdioxide",
        ],
    },
    "Wiskunde B": {
        "Functies & Grafieken": [
            "functie", "grafiek", "asymptoot", "domein", "bereik", "snijpunt",
            "transformatie", "verschuiving", "vermenigvuldiging", "omgekeerd", "inverse",
            "logaritme", "exponentieel", "wortelfunctie", "gebroken", "parameter",
        ],
        "Differentiaalrekening": [
            "afgeleide", "raaklijn", "helling", "extremum", "maximum", "minimum",
            "buigpunt", "kettingregel", "productregel", "quotiëntregel", "differentieer",
            "stijgen", "dalen", "normaal", "snelheid van verandering",
        ],
        "Integraalrekening": [
            "integraal", "primitieve", "oppervlakte", "inhoud", "omwentelingslichaam",
            "dx", "bepaalde integraal", "booglengte", "substitutie",
        ],
        "Goniometrie": [
            "sin", "cos", "tan", "radiaal", "periode", "evenwichtsstand", "amplitude",
            "goniometrisch", "eenheidscirkel", "verdubbeling", "faseverschuiving",
        ],
        "Meetkunde met Coördinaten": [
            "cirkel", "middelpunt", "straal", "afstand", "loodlijn", "middelloodlijn",
            "lijnstuk", "raakcirkel", "parabool", "coördinaten", "hoek tussen",
        ],
        "Vectoren": [
            "vector", "inproduct", "plaatsvector", "richtingsvector", "parametervoorstelling",
            "baan", "snelheidsvector", "versnellingsvector", "loodrecht", "normaalvector",
        ],
    },
    "Wiskunde D": {
        "Kansrekening & Statistiek": [
            "kans", "binomiale", "normale verdeling", "standaardafwijking", "verwachtingswaarde",
            "hypothese", "toets", "significantie", "p-waarde", "steekproef", "voorwaardelijk",
            "bayes", "combinatie", "permutatie", "poisson",
        ],
        "Complexe Getallen": [
            "complex", "imaginair", "reeel", "modulus", "argument", "euler", "poolvoorstelling",
            "geconjugeerde", "eenheidswortel", "de moivre", "z =",
        ],
        "Dynamische Modellen": [
            "differentievergelijking", "differentiaalvergelijking", "groeimodel", "logistische",
            "evenwichtswaarde", "spinnenweb", "richtingsveld", "euler-methode", "recursie",
        ],
        "Matrices & Grafen": [
            "matrix", "matrices", "overgangsmatrix", "leslie", "graaf", "gerichte graaf",
            "verbindingsmatrix", "eigenwaarde", "eigenvector", "determinant", "inverse matrix",
        ],
        "Ruimtemeetkunde": [
            "kubus", "piramide", "kegel", "bol", "vlak", "snijlijn", "doorsnede",
            "ruimtevector", "normaalvector", "afstand punt tot vlak", "kegelsnede", "ellips",
        ],
    },
    "Biologie": {
        "Celbiologie & Stofwisseling": [
            "cel", "mitochondri", "chloroplast", "atp", "fotosynthese", "dissimilatie",
            "osmose", "diffusie", "membraan", "enzym", "eiwitsynthese", "ribosoom",
            "transcriptie", "translatie", "mrna", "mitose",
        ],
        "Genetica & Evolutie": [
            "gen", "allel", "dna", "mutatie", "stamboom", "kruising", "fenotype",
            "genotype", "hardy-weinberg", "natuurlijke selectie", "evolutie", "soortvorming",
            "chromosoom", "meiose", "dominant", "recessief",
        ],
        "Ecologie & Duurzaamheid": [
            "ecosysteem", "voedselweb", "producent", "consument", "reducent", "stikstof",
            "koolstofkringloop", "biodiversiteit", "populatie", "draagkracht", "successie",
            "klimaat", "eutrofiëring", "symbiose",
        ],
        "Regeling & Waarneming (Zenuwstelsel/Hormonen)": [
            "neuron", "synaps", "actiepotentiaal", "neurotransmitter", "reflex", "hersenen",
            "hormoon", "insuline", "glucagon", "hypofyse", "terugkoppeling", "homeostase",
            "zintuig", "oog", "oor", "spier", "ademhaling", "bloeddruk",
        ],
        "Afweer & Gezondheid": [
            "antigeen", "antistof", "t-cel", "b-cel", "macrofaag", "vaccin", "immuniteit",
            "virus", "bacterie", "infectie", "ontsteking", "allergie", "auto-immuun",
            "bloedgroep", "resus",
        ],
        "Voortplanting": [
            "spermacel", "eicel", "bevruchting", "meiose", "oestrogeen", "progesteron",
            "testosteron", "fsh", "lh", "menstruatie", "placenta", "embryo", "zwangerschap",
        ],
    },
    "Nederlands": {
        "Tekstbegrip & Structuur": [
            "alinea", "tekstverband", "hoofdgedachte", "kernzin", "inleiding", "slot",
            "structuur", "functie van alinea", "relatie tussen", "tussenkopje", "betoog",
        ],
        "Argumentatieleer": [
            "argument", "standpunt", "drogreden", "vooronderstelling", "subargument",
            "tegenargument", "weerlegging", "nevenschikkend", "onderschikkend", "bewering",
            "empirisch", "normatief",
        ],
        "Samenvatten": [
            "samenvatting", "samenvatten", "woorden", "kernpunten", "deelonderwerp",
            "formuleer", "geef weer",
        ],
        "Stijl & Toon": [
            "toon", "stijl", "ironie", "beeldspraak", "metafoor", "stijlfiguur",
            "retorisch", "woordkeus", "publiek", "doel", "attitudeverandering",
        ],
    },
    "Engels": {
        "Hoofdgedachte & Conclusies": [
            "main point", "main idea", "conclude", "conclusion", "title", "best summarizes",
            "overall", "central claim", "what becomes clear",
        ],
        "Detailvragen & Citeervragen": [
            "citeer", "quote", "eerste woorden", "laatste woorden", "regel", "line",
            "paragraph", "alinea", "according to", "which of the following", "noem", "geef aan",
        ],
        "Toon, Houding & Doel": [
            "tone", "attitude", "purpose", "goal", "criticizes", "sceptical", "ironic",
            "enthusiastic", "metaphor", "stijl", "houding", "bedoeling",
        ],
        "Tekstverbanden & Gatenteksten": [
            "kies", "past op de open plaats", "gap", "linking word", "however", "moreover",
            "therefore", "consequently", "meanwhile", "function of paragraph", "verband",
        ],
    },
    "BSM": {
        "Bewegen en regelen": [
            "zenuwstelsel", "motorische eenheid", "spiervezel", "coördinatie", "feedback",
            "motorisch leren", "reactietijd", "evenwicht", "proprioceptie", "actiepotentiaal",
            "reflex", "bewegingssnelheid",
        ],
        "Bewegen en gezondheid": [
            "hartfrequentie", "slagvolume", "hartminuutvolume", "vo2max", "atp", "anaeroob",
            "aeroob", "lactaat", "melkzuur", "blessure", "overtraining", "supercompensatie",
            "trainingsleer", "uithoudingsvermogen", "bmi", "herstel",
        ],
        "Bewegen en samenleving": [
            "sportbeleid", "vereniging", "participatie", "commercialisering", "media",
            "doping", "inclusie", "normen en waarden", "fair play", "sponsoring", "maatschappij",
        ],
        "Bewegen en sport": [
            "biomechanica", "hefboom", "draaimoment", "impuls", "aerodynamica", "tactiek",
            "wedstrijdanalyse", "spelprincipe", "kracht-snelheid", "projectiel", "sprong",
        ],
    },
}

WISKUNDE_D_EXAMENPROGRAMMA_URL = (
    "https://www.examenblad.nl/2025/vwo/vakken/exacte-vakken/wiskunde-d-vwo"
)
