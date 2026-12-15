"""Official VWO subject taxonomy, durations, and deterministic classification keywords."""

from __future__ import annotations

from typing import Dict, List, Literal

Subject = Literal[
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde A",
    "Wiskunde B",
    "Wiskunde C",
    "Wiskunde D",
    "Biologie",
    "Economie",
    "Bedrijfseconomie",
    "Geschiedenis",
    "Aardrijkskunde",
    "Maatschappijwetenschappen",
    "Filosofie",
    "Nederlands",
    "Engels",
    "Duits",
    "Frans",
    "BSM",
]

DifficultyCategory = Literal["makkelijk", "gemiddeld", "moeilijk"]

SUBJECTS: List[Subject] = [
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde A",
    "Wiskunde B",
    "Wiskunde C",
    "Wiskunde D",
    "Biologie",
    "Economie",
    "Bedrijfseconomie",
    "Geschiedenis",
    "Aardrijkskunde",
    "Maatschappijwetenschappen",
    "Filosofie",
    "Nederlands",
    "Engels",
    "Duits",
    "Frans",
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
    "Wiskunde A": [
        "Algebra & Functies",
        "Veranderingen & Differentiëren",
        "Kansrekening & Telproblemen",
        "Statistiek & Normale Verdeling",
        "Rijen & Groeimodellen",
    ],
    "Wiskunde B": [
        "Functies & Grafieken",
        "Differentiaalrekening",
        "Integraalrekening",
        "Goniometrie",
        "Meetkunde met Coördinaten",
        "Vectoren",
    ],
    "Wiskunde C": [
        "Logisch Redeneren",
        "Functies & Grafieken",
        "Kansrekening & Statistiek",
        "Vorm & Ruimte (Perspectief & Symmetrie)",
        "Rijen & Groeimodellen",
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
    "Economie": [
        "Marktwerking & Prijsvorming",
        "Speltheorie & Onderhandelen",
        "Risico, Informatie & Verzekeren",
        "Welvaart, Groei & Conjunctuur",
        "Geld, Banken & Inflatie",
        "Internationale Handel & Wisselkoersen",
    ],
    "Bedrijfseconomie": [
        "Organisatie & Rechtsvormen",
        "Financiering & Vermogensmarkt",
        "Investeringsselectie & Renterekening",
        "Kosten, Kostprijs & Break-even",
        "Financiële Verslaggeving (Balans & Liquiditeit)",
        "Marketing & Personeelsbeleid",
    ],
    "Geschiedenis": [
        "Oudheid & Middeleeuwen",
        "Vroegmoderne Tijd (Republiek & Verlichting)",
        "Moderne Tijd (19e Eeuw & Industrialisatie)",
        "Wereldoorlogen & Interbellum",
        "Koude Oorlog & Dekolonisatie",
        "Nederland & Europa na 1945",
    ],
    "Aardrijkskunde": [
        "Wereld (Globalisering & Ongelijkheid)",
        "Aarde (Klimaat & Landschap)",
        "Gebieden (Zuid-Amerika / Zuidoost-Azië)",
        "Leefomgeving (Waterbeheer & Stedelijke Gebieden)",
    ],
    "Maatschappijwetenschappen": [
        "Vorming & Socialisatie",
        "Verhouding & Sociale Ongelijkheid",
        "Binding & Sociale Cohesie",
        "Verandering & Globalisering",
        "Politiek, Macht & Democratie",
    ],
    "Filosofie": [
        "Kennisleer & Wetenschapsfilosofie",
        "Ethiek & Moraal",
        "Mensbeeld & Bewustzijn",
        "Politieke & Sociale Filosofie",
        "Techniek, Natuur & Taal",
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
    "Duits": [
        "Hoofdgedachte & Conclusies",
        "Detailvragen & Citeervragen",
        "Toon, Houding & Doel",
        "Tekstverbanden & Gatenteksten",
    ],
    "Frans": [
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
    "Wiskunde A": 180,
    "Wiskunde B": 180,
    "Wiskunde C": 180,
    "Wiskunde D": 180,
    "Biologie": 180,
    "Economie": 180,
    "Bedrijfseconomie": 180,
    "Geschiedenis": 180,
    "Aardrijkskunde": 180,
    "Maatschappijwetenschappen": 180,
    "Filosofie": 180,
    "Nederlands": 180,
    "Engels": 150,
    "Duits": 150,
    "Frans": 150,
    "BSM": 120,
}

SUBJECT_MINUTES_PER_POINT: Dict[Subject, float] = {
    "Natuurkunde": 2.4,
    "Scheikunde": 2.4,
    "Wiskunde A": 2.3,
    "Wiskunde B": 2.3,
    "Wiskunde C": 2.4,
    "Wiskunde D": 2.4,
    "Biologie": 2.3,
    "Economie": 2.6,
    "Bedrijfseconomie": 2.6,
    "Geschiedenis": 2.6,
    "Aardrijkskunde": 2.6,
    "Maatschappijwetenschappen": 2.7,
    "Filosofie": 2.8,
    "Nederlands": 3.5,
    "Engels": 3.2,
    "Duits": 3.2,
    "Frans": 3.2,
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
    "Wiskunde A": {
        "Algebra & Functies": [
            "formule", "functie", "grafiek", "logaritme", "exponentieel", "macht", "herleiden",
            "snijpunt", "evenredig", "asymptoot", "vergelijking", "omgekeerd", "lineair",
        ],
        "Veranderingen & Differentiëren": [
            "afgeleide", "helling", "raaklijn", "maximum", "minimum", "extremum", "stijgen",
            "dalen", "differentiequotiënt", "snelheid", "verandering", "buigpunt",
        ],
        "Kansrekening & Telproblemen": [
            "kans", "combinatie", "permutatie", "faculteit", "binomiaal", "vaasmodel",
            "zonder terugleggen", "met terugleggen", "verwachtingswaarde", "kansverdeling",
        ],
        "Statistiek & Normale Verdeling": [
            "normale verdeling", "standaardafwijking", "gemiddelde", "steekproef", "hypothese",
            "significantie", "p-waarde", "boxplot", "mediaan", "kwartiel", "betrouwbaarheidsinterval",
            "toets", "z-waarde", "correlatie", "regressie",
        ],
        "Rijen & Groeimodellen": [
            "rij", "recursief", "directe formule", "groeifactor", "somrij", "differentievergelijking",
            "grenswaarde", "periodiek", "groeipercentage", "halveringstijd", "verdubbelingstijd",
        ],
    },
    "Wiskunde C": {
        "Logisch Redeneren": [
            "bewering", "conclusie", "premisse", "geldig", "waarheidstabel", "negatie",
            "implicatie", "tegenvoorbeeld", "redenering", "syllogisme", "venndiagram", "logica",
        ],
        "Functies & Grafieken": [
            "formule", "grafiek", "lineair", "exponentieel", "logaritme", "groeifactor",
            "verandering", "snijpunt", "tabel", "helling", "asymptoot",
        ],
        "Kansrekening & Statistiek": [
            "kans", "gemiddelde", "standaardafwijking", "normale verdeling", "steekproef",
            "boxplot", "mediaan", "combinatie", "permutatie", "procent", "indexcijfer",
        ],
        "Vorm & Ruimte (Perspectief & Symmetrie)": [
            "perspectief", "verdwijnpunt", "horizon", "symmetrie", "draaisymmetrie", "spiegel",
            "gulden snede", "verhouding", "schaal", "projectie", "vlakvulling", "patroon",
        ],
        "Rijen & Groeimodellen": [
            "rij", "recursief", "groeifactor", "groeipercentage", "somrij", "fibonacci",
            "verdubbelingstijd", "halveringstijd", "grenswaarde",
        ],
    },
    "Economie": {
        "Marktwerking & Prijsvorming": [
            "vraag", "aanbod", "evenwichtsprijs", "elasticiteit", "consumentensurplus",
            "producentensurplus", "monopolie", "oligopolie", "volkomen concurrentie", "marginale",
            "externe effecten", "accijns", "subsidie", "maximumprijs", "minimumprijs",
        ],
        "Speltheorie & Onderhandelen": [
            "speltheorie", "gevangenendilemma", "dominante strategie", "nash", "pay-off",
            "opbrengstenmatrix", "meeliftgedrag", "kartel", "zelfbinding", "geloofwaardig",
        ],
        "Risico, Informatie & Verzekeren": [
            "verzekering", "premie", "eigen risico", "averechtse selectie", "moreel wangedrag",
            "informatieasymmetrie", "risicoavers", "solidariteit", "pensioen", "omslagstelsel",
            "kapitaaldekkingsstelsel",
        ],
        "Welvaart, Groei & Conjunctuur": [
            "bbp", "conjunctuur", "economische groei", "werkloosheid", "productiecapaciteit",
            "overheidsbegroting", "staatsschuld", "keynes", "belasting", "lorenzcurve", "gini",
            "inkomensverdeling", "welvaart", "bestedingen",
        ],
        "Geld, Banken & Inflatie": [
            "inflatie", "deflatie", "ecb", "rente", "geldhoeveelheid", "koopkracht", "cpi",
            "reëel", "nominaal", "verkeersvergelijking", "fisher", "centrale bank", "krediet",
        ],
        "Internationale Handel & Wisselkoersen": [
            "wisselkoers", "appreciatie", "depreciatie", "betalingsbalans", "lopende rekening",
            "comparatief voordeel", "import", "export", "invoerrecht", "protectie", "vrijhandel",
            "eurozone", "concurrentiepositie",
        ],
    },
    "Bedrijfseconomie": {
        "Organisatie & Rechtsvormen": [
            "eenmanszaak", "vof", "bv", "nv", "stichting", "vereniging", "aansprakelijkheid",
            "rechtsvorm", "aandeelhouder", "directie", "raad van commissarissen", "bestuur",
        ],
        "Financiering & Vermogensmarkt": [
            "eigen vermogen", "vreemd vermogen", "aandelen", "emissie", "agio", "obligatie",
            "hypotheek", "annuïteit", "lineaire lening", "leverancierskrediet", "rekening-courant",
            "dividend", "hefboomeffect", "solvabiliteit",
        ],
        "Investeringsselectie & Renterekening": [
            "contante waarde", "eindwaarde", "samengestelde interest", "netto contante waarde",
            "ncw", "terugverdientijd", "investering", "kasstroom", "restwaarde", "disconteringsvoet",
        ],
        "Kosten, Kostprijs & Break-even": [
            "kostprijs", "constante kosten", "variabele kosten", "break-even", "dekkingsbijdrage",
            "bezettingsresultaat", "efficiencyresultaat", "prijsresultaat", "afschrijving",
            "omzet", "brutowinst", "nettowinst", "btw",
        ],
        "Financiële Verslaggeving (Balans & Liquiditeit)": [
            "balans", "resultatenrekening", "liquiditeitsbegroting", "current ratio", "quick ratio",
            "werkkapitaal", "debiteuren", "crediteuren", "voorraad", "rentabiliteit", "rev", "rtv",
            "cashflow", "jaarrekening", "winst-en-verliesrekening",
        ],
        "Marketing & Personeelsbeleid": [
            "marketingmix", "productlevenscyclus", "marktaandeel", "doelgroep", "positionering",
            "promotie", "distributie", "personeel", "beloning", "arbeidsovereenkomst", "cao",
        ],
    },
    "Geschiedenis": {
        "Oudheid & Middeleeuwen": [
            "grieken", "romeinen", "polis", "democratie", "feodalisme", "horigen", "hofstelsel",
            "christendom", "islam", "kruistocht", "middeleeuwen", "gilde", "hanze", "karel de grote",
        ],
        "Vroegmoderne Tijd (Republiek & Verlichting)": [
            "republiek", "voc", "wic", "slavernij", "gouden eeuw", "tachtigjarige oorlog",
            "willem van oranje", "reformatie", "renaissance", "verlichting", "absolutisme",
            "franse revolutie", "regenten", "stadhouder", "lodewijk",
        ],
        "Moderne Tijd (19e Eeuw & Industrialisatie)": [
            "industriële revolutie", "liberalisme", "socialisme", "confessionalisme", "feminisme",
            "nationalisme", "imperialisme", "kolonialisme", "thorbecke", "grondwet", "kiesrecht",
            "sociale kwestie", "verzuiling", "afschaffing",
        ],
        "Wereldoorlogen & Interbellum": [
            "eerste wereldoorlog", "tweede wereldoorlog", "hitler", "nazi", "nationaalsocialisme",
            "weimar", "versailles", "beurskrach", "crisisjaren", "holocaust", "verzet",
            "bezetting", "communisme", "stalin", "fascisme", "interbellum",
        ],
        "Koude Oorlog & Dekolonisatie": [
            "koude oorlog", "ijzeren gordijn", "navo", "warschaupact", "berlijnse muur",
            "cubacrisis", "vietnam", "marshallplan", "dekolonisatie", "indonesië", "soekarno",
            "politionele acties", "sovjet-unie", "verenigde staten", "atoombom",
        ],
        "Nederland & Europa na 1945": [
            "europese unie", "eeg", "egks", "ontzuiling", "verzorgingsstaat", "gastarbeiders",
            "wederopbouw", "jaren zestig", "jeugdcultuur", "val van de muur", "globalisering",
            "multicultureel", "drees",
        ],
    },
    "Aardrijkskunde": {
        "Wereld (Globalisering & Ongelijkheid)": [
            "globalisering", "centrum", "periferie", "semiperiferie", "mne", "multinational",
            "migratie", "bbp", "hdi", "ongelijkheid", "vrijhandel", "internationale arbeidsverdeling",
            "cultuur", "verstedelijking", "megastad", "bevolkingsgroei", "demografische transitie",
        ],
        "Aarde (Klimaat & Landschap)": [
            "platentektoniek", "aardbeving", "vulkaan", "subductie", "erosie", "verwering",
            "sedimentatie", "klimaat", "luchtcirculatie", "passaat", "moesson", "zeestroom",
            "broeikaseffect", "klimaatverandering", "köppen", "neerslag", "temperatuur",
        ],
        "Gebieden (Zuid-Amerika / Zuidoost-Azië)": [
            "zuid-amerika", "brazilië", "amazone", "andes", "favela", "zuidoost-azië",
            "indonesië", "china", "india", "ontbossing", "plantage", "grondstoffen", "latijns-amerika",
        ],
        "Leefomgeving (Waterbeheer & Stedelijke Gebieden)": [
            "rivier", "dijk", "ruimte voor de rivier", "polder", "kust", "duinen", "zeespiegel",
            "verzilting", "bodemdaling", "wateroverlast", "droogte", "vinex", "gentrificatie",
            "segregatie", "leefbaarheid", "stedelijke vernieuwing", "randstad",
        ],
    },
    "Duits": {
        "Hoofdgedachte & Conclusies": [
            "hoofdgedachte", "conclusie", "titel", "samenvatting", "kern", "past het best",
            "welke bewering", "wat blijkt", "hauptaussage", "fazit",
        ],
        "Detailvragen & Citeervragen": [
            "citeer", "eerste twee woorden", "laatste woorden", "alinea", "regel", "noem",
            "geef aan", "volgens de tekst", "welke twee", "uit alinea",
        ],
        "Toon, Houding & Doel": [
            "toon", "houding", "doel", "bedoeling", "ironisch", "kritisch", "sarcastisch",
            "positief", "negatief", "stijl", "auteur", "schrijver",
        ],
        "Tekstverbanden & Gatenteksten": [
            "kies", "open plaats", "past in alinea", "verband", "functie van alinea",
            "jedoch", "deshalb", "außerdem", "trotzdem", "obwohl", "allerdings",
        ],
    },
    "Frans": {
        "Hoofdgedachte & Conclusies": [
            "hoofdgedachte", "conclusie", "titel", "samenvatting", "kern", "past het best",
            "welke bewering", "wat blijkt", "idée principale",
        ],
        "Detailvragen & Citeervragen": [
            "citeer", "eerste twee woorden", "laatste woorden", "alinea", "regel", "noem",
            "geef aan", "volgens de tekst", "welke twee", "uit alinea",
        ],
        "Toon, Houding & Doel": [
            "toon", "houding", "doel", "bedoeling", "ironisch", "kritisch", "sarcastisch",
            "positief", "negatief", "stijl", "auteur", "schrijver",
        ],
        "Tekstverbanden & Gatenteksten": [
            "kies", "open plaats", "past in alinea", "verband", "functie van alinea",
            "cependant", "pourtant", "donc", "en effet", "toutefois", "néanmoins",
        ],
    },
    "Maatschappijwetenschappen": {
        "Vorming & Socialisatie": [
            "socialisatie", "identiteit", "cultuur", "normen", "waarden", "subcultuur",
            "internalisatie", "sociale controle", "rolgedrag", "institutie", "enculturatie",
        ],
        "Verhouding & Sociale Ongelijkheid": [
            "ongelijkheid", "macht", "status", "klasse", "sociaal kapitaal", "cultureel kapitaal",
            "economisch kapitaal", "meritocratie", "discriminatie", "stratificatie", "mobiliteit",
        ],
        "Binding & Sociale Cohesie": [
            "sociale cohesie", "binding", "solidariteit", "gemeenschap", "integratie",
            "segregatie", "polarisatie", "vertrouwen", "netwerk", "affectief", "cognitief",
        ],
        "Verandering & Globalisering": [
            "modernisering", "individualisering", "secularisering", "globalisering", "rationalisering",
            "digitalisering", "verandering", "ontzuiling", "democratisering",
        ],
        "Politiek, Macht & Democratie": [
            "democratie", "rechtsstaat", "macht", "gezag", "legitimiteit", "politieke partij",
            "populisme", "representatie", "beleid", "overheid", "grondrechten", "trias politica",
        ],
    },
    "Filosofie": {
        "Kennisleer & Wetenschapsfilosofie": [
            "kennis", "waarheid", "empirisme", "rationalisme", "scepticisme", "falsificatie",
            "paradigma", "inductie", "deductie", "descartes", "hume", "kant", "popper", "kuhn",
        ],
        "Ethiek & Moraal": [
            "ethiek", "moraal", "utilisme", "deontologie", "deugdethiek", "plicht", "categorische",
            "imperatief", "aristoteles", "mill", "bentham", "goed en kwaad", "verantwoordelijkheid",
        ],
        "Mensbeeld & Bewustzijn": [
            "bewustzijn", "geest", "lichaam", "dualisme", "fysicalisme", "vrije wil", "determinisme",
            "identiteit", "zelf", "subject", "fenomenologie", "existentialisme", "sartre", "nietzsche",
        ],
        "Politieke & Sociale Filosofie": [
            "rechtvaardigheid", "vrijheid", "gelijkheid", "sociaal contract", "staat", "macht",
            "rawls", "hobbes", "locke", "rousseau", "foucault", "arendt", "habermas", "democratie",
        ],
        "Techniek, Natuur & Taal": [
            "techniek", "technologie", "natuur", "ecologie", "antropoceen", "taal", "betekenis",
            "wittgenstein", "heidegger", "artificiële intelligentie", "algoritme", "mens-techniek",
        ],
    },
}

WISKUNDE_D_EXAMENPROGRAMMA_URL = (
    "https://www.examenblad.nl/2025/vwo/vakken/exacte-vakken/wiskunde-d-vwo"
)
