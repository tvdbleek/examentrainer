import { getDifficultyCategory } from '@/lib/cvte';
import { Question, RubricCriterion, SUBJECT_TOPICS } from '@/types/exam';

export const BSM_DOMAINS = SUBJECT_TOPICS['BSM'];
export type BsmDomain = (typeof BSM_DOMAINS)[number];

interface BsmTemplateSeed {
  domain: BsmDomain;
  baseDifficulty: number;
  subtopics: string[];
  group_title: string;
  intro_text: string;
  question_text: string;
  rubric: RubricCriterion[];
  model_answer: string;
  is_multiple_choice?: boolean;
  options?: string[];
}

const BSM_TEMPLATE_BANK: readonly BsmTemplateSeed[] = [
  // 1. Bewegen en regelen
  {
    domain: 'Bewegen en regelen',
    baseDifficulty: 2,
    subtopics: ['Energiesystemen', 'Spierfysiologie'],
    group_title: 'Opgave: Energiesystemen bij sprint en duurloop',
    intro_text:
      'Tijdens een atletiektraining op de 100 meter sprint en de 3000 meter duurloop gebruikt een VWO-leerling verschillende energiesystemen om ATP vrij te maken in de skeletspieren.',
    question_text:
      'Noem het belangrijkste energiesysteem dat in de eerste 8 seconden van een maximale 100 meter sprint ATP levert, en leg uit waarom hierbij nog nauwelijks melkzuur wordt gevormd.',
    rubric: [
      {
        criterion: 'Juiste benoeming van het fosfaatsysteem (ATP-CP / creatinefosfaat-systeem)',
        points: 1,
      },
      {
        criterion:
          'Uitleg dat directe splitsing van creatinefosfaat snel ATP regenereert zonder tussenkomst van anaerobe glycolyse',
        points: 2,
      },
    ],
    model_answer:
      'In de eerste 8 seconden levert vooral het **anaeroob alactische systeem (ATP-CP-systeem / fosfaatsysteem)** de benodigde ATP.\n\nCreatinefosfaat ($\\text{CP}$) draagt direct een fosfaatgroep over aan $\\text{ADP}$ ($\\text{CP} + \\text{ADP} \\rightarrow \\text{C} + \\text{ATP}$). Omdat dit niet via de afbraak van glycogeen/glucose (anaerobe glycolyse) verloopt, ontstaat er in deze beginfase nauwelijks lactaat (melkzuur).',
  },
  {
    domain: 'Bewegen en regelen',
    baseDifficulty: 5,
    subtopics: ['Motorische sturing', 'Zenuwstelsel', 'Feedbackloops'],
    group_title: 'Opgave: Open-loop versus closed-loop sturing bij turnen',
    intro_text:
      'Een turnster voert een achterwaartse salto vanaf de balk uit. Vervolgens loopt zij over de balk en corrigeert continu haar balans.',
    question_text:
      'Beredeneer welk motorisch regelingsmodel (open-loop of closed-loop) dominant is tijdens de afzet en vluchtfase van de salto, en welk model tijdens het langzaam balanceren op de balk. Betrek de verwerkingssnelheid van proprioceptieve feedback in je antwoord.',
    rubric: [
      {
        criterion: 'Koppeling van open-loop sturing aan de snelle salto (ballistische beweging)',
        points: 1,
      },
      {
        criterion: 'Koppeling van closed-loop sturing aan het langzaam balanceren op de balk',
        points: 1,
      },
      {
        criterion:
          'Uitleg via verwerkingstijd van sensorische/proprioceptieve terugkoppeling (te traag tijdens snelle salto, wel bruikbaar bij langzaam balanceren)',
        points: 2,
      },
    ],
    model_answer:
      'Tijdens de salto overheerst **open-loop sturing**: de beweging verloopt zo snel dat een vooraf opgeslagen motorisch programma wordt afgedraaid voordat proprioceptieve signalen via het ruggenmerg en de hersenen verwerkt en omgezet kunnen worden in een gerichte correctie.\n\nTijdens het langzaam balanceren op de balk overheerst **closed-loop sturing**: spierspoeltjes, peeslichaampjes van Golgi, evenwichtsorgaan en visuele informatie geven voortdurend feedback zodat de houding actief bijgestuurd wordt.',
  },
  {
    domain: 'Bewegen en regelen',
    baseDifficulty: 8,
    subtopics: ['Biomechanica', 'Momentenwet', 'Spiercontractie'],
    group_title: 'Opgave: Krachtarm en spierkracht bij een bicep curl',
    intro_text:
      'Een sporter houdt een halter met massa $m = 12\\text{ kg}$ stil in de hand met de onderarm horizontaal (ellebooghoek $90^\\circ$). De afstand van het draaipunt (ellebooggewricht) tot het zwaartepunt van de halter is $0{,}36\\text{ m}$. De aanhechting van de m. biceps brachii ligt op $0{,}045\\text{ m}$ voor het ellebooggewricht en werkt verticaal omhoog. Verwaarloos de massa van de onderarm en neem $g = 9{,}81\\text{ m s}^{-2}$.',
    question_text:
      'Bereken de benodigde spierkracht van de m. biceps brachii om de onderarm horizontaal in evenwicht te houden en verklaar het mechanische nadeel van deze hefboom in relatie tot bewegingssnelheid.',
    rubric: [
      {
        criterion: 'Berekening zwaartekracht halter: $F_z = 12 \\times 9{,}81 = 117{,}7\\text{ N}$',
        points: 1,
      },
      {
        criterion:
          'Toepassen momentenwet ($M_{\\text{spier}} = M_{\\text{last}}$): $F_{\\text{spier}} \\times 0{,}045 = 117{,}7 \\times 0{,}36 \\Rightarrow F_{\\text{spier}} \\approx 9{,}4 \\cdot 10^2\\text{ N}$',
        points: 2,
      },
      {
        criterion:
          'Verklaring dat de korte krachtarm een grote spierkracht vraagt (mechanisch nadeel), maar een kleine spierverkorting een grote verplaatsing en hoge hoeksnelheid van de hand oplevert',
        points: 2,
      },
    ],
    model_answer:
      '1. Zwaartekracht van de halter:\n$$F_z = m \\cdot g = 12 \\times 9{,}81 = 117{,}72\\text{ N}$$\n2. Momentenevenwicht rond het ellebooggewricht:\n$$F_{\\text{spier}} \\cdot r_{\\text{spier}} = F_z \\cdot r_{\\text{last}}$$\n$$F_{\\text{spier}} = \\frac{117{,}72 \\times 0{,}36}{0{,}045} = 941{,}8\\text{ N} \\approx 9{,}4 \\cdot 10^2\\text{ N}$$\n\n**Verklaring:** Omdat de krachtarm van de biceps ($4{,}5\\text{ cm}$) acht keer kleiner is dan de lastarm ($36\\text{ cm}$), moet de spier acht keer zoveel kracht leveren. Het voordeel van deze derde-graads hefboom is dat een kleine, relatief langzame verkorting van de spier resulteert in een acht keer grotere bewegingsuitslag en snelheid van de hand.',
  },
  // 2. Bewegen en gezondheid
  {
    domain: 'Bewegen en gezondheid',
    baseDifficulty: 2,
    subtopics: ['Trainingsleer', 'Overbelasting', 'Blessurepreventie'],
    group_title: 'Opgave: Opbouw van hardloopbelasting',
    intro_text:
      'Een ongetrainde leerling wil binnen 3 weken vijf keer per week 10 km hardlopen en krijgt na tien dagen pijn aan de voorzijde van het scheenbeen (mediaal tibiaal stress-syndroom).',
    question_text:
      'Leg uit welke trainingswetmatigheid hier geschonden is en geef twee concrete aanpassingen om deze overbelastingsblessure te voorkomen.',
    rubric: [
      {
        criterion:
          'Benoemen van het principe van geleidelijke opbouw / disbalans tussen belasting en belastbaarheid (onvoldoende herstel)',
        points: 2,
      },
      {
        criterion:
          'Twee concrete preventieve maatregelen (bijv. omvang/intensiteit met max ~10% per week opbouwen, rustdagen inplannen, schokdempend schoeisel/ondergrond aanpassen)',
        points: 2,
      },
    ],
    model_answer:
      'De leerling schendt het **principe van geleidelijke opbouw** en de balans tussen **belasting en belastbaarheid**: pezen en botvlies passen zich veel langzamer aan dan het cardiovasculaire systeem.\n\n**Aanpassingen:**\n1. Start met een lagere frequentie (bijv. 2–3 keer per week) en rustdagen voor weefselherstel.\n2. Verhoog de totale weekomvang geleidelijk (bijv. maximaal 10% per week) en kies zachtere ondergrond plus goed dempende hardloopschoenen.',
  },
  {
    domain: 'Bewegen en gezondheid',
    baseDifficulty: 5,
    subtopics: ['Supercompensatie', 'Cardiovasculaire adaptatie'],
    group_title: 'Opgave: Supercompensatie en hartminuutvolume',
    intro_text:
      'Een VWO-leerling volgt een 12-weken durend duurtrainingsprogramma op $70\\%$ van de maximale hartfrequentie. Na afloop is haar rusthartslag gedaald van $68\\text{ slagen min}^{-1}$ naar $56\\text{ slagen min}^{-1}$, terwijl haar hartminuutvolume in rust vrijwel gelijk is gebleven.',
    question_text:
      'Verklaar fysiologisch waarom de rusthartslag daalt bij gelijkblijvend hartminuutvolume in rust en geef aan hoe het trainingsmoment gekozen moet worden volgens het model van supercompensatie.',
    rubric: [
      {
        criterion:
          'Gebruik van $HMV = HF \\times SV$: door duurtraining neemt het slagvolume ($SV$) toe (sporthart/groter einddiastolisch volume)',
        points: 2,
      },
      {
        criterion:
          'Conclusie dat bij gelijkblijvend $HMV$ in rust de hartfrequentie ($HF$) kan dalen',
        points: 1,
      },
      {
        criterion:
          'Juiste toepassing supercompensatie: volgende prikkel plannen op de piek van de herstelfase (boven het uitgangsniveau)',
        points: 1,
      },
    ],
    model_answer:
      'Het hartminuutvolume is $HMV = HF \\times SV$. Door structurele duurtraining vergroot het hartkamervolume en versterkt de hartspier, waardoor het **slagvolume ($SV$)** stijgt. Omdat het lichaam in rust dezelfde hoeveelheid bloed per minuut nodig heeft ($HMV$ blijft gelijk), kan de **rusthartslag ($HF$)** dalen.\n\nVolgens het model van **supercompensatie** moet een nieuwe trainingsprikkel plaatsvinden op het moment dat het prestatieniveau na vermoeidheid en herstel tijdelijk boven het oorspronkelijke uitgangsniveau uitstijgt.',
  },
  {
    domain: 'Bewegen en gezondheid',
    baseDifficulty: 9,
    subtopics: ['VO2max', 'Inspanningsfysiologie', 'Gezondheidsnormen'],
    group_title: 'Opgave: Anaerobe drempel en inspanningsintensiteit',
    intro_text:
      'Tijdens een oplopende fietsergometertest worden bij een atleet het lactaatgehalte in het bloed en de respiratoire uitwisselingsratio ($RER = \\dot{V}\\text{CO}_2 / \\dot{V}\\text{O}_2$) gemeten. Bij $260\\text{ W}$ stijgt het lactaat plots sterk boven $4\\text{ mmol L}^{-1}$ en wordt $RER > 1{,}00$.',
    question_text:
      'Verklaar waarom bij overschrijding van het omslagpunt ($260\\text{ W}$) zowel de lactaatconcentratie als de $RER$-waarde boven $1{,}00$ stijgt, en beargumenteer op basis hiervan waarom gepolariseerd trainen (veel zone 1, beperkt zone 3) effectief is voor duuratleten.',
    rubric: [
      {
        criterion:
          'Uitleg dat de ATP-vraag de maximale aerobe capaciteit overstijgt waardoor anaerobe glycolyse extra lactaat + $H^+$-ionen produceert',
        points: 2,
      },
      {
        criterion:
          'Verklaring dat $H^+$-buffering via bicarbonaat ($\\text{HCO}_3^-$) extra non-metabole $\\text{CO}_2$ vrijmaakt, wat $\\dot{V}\\text{CO}_2$ en dus $RER > 1{,}00$ verhoogt',
        points: 2,
      },
      {
        criterion:
          'Argumentatie gepolariseerd trainen: veel laag-intensieve omvang stimuleert mitochondriën/capillairen zonder overmatige vermoeidheid, gecombineerd met gerichte HIIT-prikkels voor $\\dot{V}\\text{O}_{2\\text{max}}$',
        points: 2,
      },
    ],
    model_answer:
      '1. Boven $260\\text{ W}$ (het lactaat-omslagpunt) kan het aerobe systeem niet meer voldoende snel ATP leveren; anaerobe glycolyse versnelt en produceert meer lactaat en $H^+$-ionen dan de spieren en lever kunnen wegwerken.\n2. Het bloed buffert $H^+$-ionen via het bicarbonaatsysteem ($\\text{H}^+ + \\text{HCO}_3^- \\rightleftharpoons \\text{H}_2\\text{CO}_3 \\rightleftharpoons \\text{H}_2\\text{O} + \\text{CO}_2$). De extra uitgeademde $\\text{CO}_2$ drijft $\\dot{V}\\text{CO}_2$ op boven $\\dot{V}\\text{O}_2$, zodat $RER > 1{,}00$.\n3. Gepolariseerd trainen combineert ~80% lage intensiteit (maximale aerobe basisadaptatie zoals mitochondriale dichtheid en capilarisatie met lage stress/blessurerisico) met ~20% zeer hoge intensiteit (maximale prikkel voor hartminuutvolume en $\\dot{V}\\text{O}_{2\\text{max}}$), terwijl te veel training rond de drempel veel hersteltijd kost.',
  },
  // 3. Bewegen en samenleving
  {
    domain: 'Bewegen en samenleving',
    baseDifficulty: 3,
    subtopics: ['Sportcultuur', 'Participatie', 'Beleidsinterventies'],
    group_title: 'Opgave: Sportparticipatie in een stedelijke wijk',
    intro_text:
      'Uit gemeentelijke cijfers blijkt dat slechts 38% van de jongeren van 12–18 jaar in wijk Noord lid is van een sportvereniging, tegenover 68% in wijk Zuid.',
    question_text:
      'Noem twee sociaal-economische of omgevingsfactoren die dit verschil kunnen verklaren en stel een onderbouwde beleidsmaatregel voor waarmee de gemeente de drempel in wijk Noord verlaagt.',
    rubric: [
      {
        criterion:
          'Twee relevante factoren (bijv. contributiekosten/kleding, beschikbaarheid veilige openbare beweegruimte/accommodaties, ouderlijke steun/tijd, sportcultuur)',
        points: 2,
      },
      {
        criterion:
          'Concrete beleidsmaatregel gekoppeld aan de genoemde drempel (bijv. Jeugdfonds Sport & Cultuur, buurtsportcoaches op schoolpleinen, laagdrempelige openbare Krajicek Playgrounds)',
        points: 2,
      },
    ],
    model_answer:
      '**Verklarende factoren:**\n1. Financiële drempels (contributie, sportkleding en vervoerskosten).\n2. Beperkte kwaliteit of bereikbaarheid van sportaccommodaties en veilige openbare speelruimten.\n\n**Beleidsmaatregel:** De gemeente kan buurtsportcoaches koppelen aan middelbare scholen in wijk Noord en gezinnen actief aansluiten op een gemeentelijk jeugdsportfonds voor contributievergoeding, gecombineerd met vrij toegankelijke verlichte sportveldjes in de wijk.',
  },
  {
    domain: 'Bewegen en samenleving',
    baseDifficulty: 6,
    subtopics: ['Sportethiek', 'Fair play', 'Doping & Commercie'],
    group_title: 'Opgave: Commercie, topsport en ethische grenzen',
    intro_text:
      'Een commerciële wielerploeg overweegt om bij renners een nieuw, nog niet verboden maar medisch omstreden herstelmiddel toe te passen dat zuurstoftransport licht verhoogt maar mogelijk hartritmestoornissen op lange termijn veroorzaakt.',
    question_text:
      'Analyseer dit dilemma aan de hand van de drie criteria waarmee WADA bepaalt of een middel op de dopinglijst komt, en leg uit hoe hypercommercialisering het risico op grensoverschrijdend gedrag in de topsport vergroot.',
    rubric: [
      {
        criterion:
          'Juiste benoeming van de drie WADA-criteria (prestatiebevorderend, schadelijk voor gezondheid, in strijd met de "spirit of sport") en toepassing (minstens 2 van 3 vervuld)',
        points: 2,
      },
      {
        criterion:
          'Uitleg dat commerciële sponsorbelangen en win-or-lose prikkels de druk op atleten en staf vergroten om grijze gebieden op te zoeken',
        points: 2,
      },
    ],
    model_answer:
      'WADA toetst aan drie criteria (waarvan een middel er minimaal twee moet raken):\n1. **Prestatiebevorderend potentieel** (verhoogd zuurstoftransport).\n2. **Gezondheidsrisico voor de sporter** (mogelijke hartritmestoornissen).\n3. **Strijdigheid met de *spirit of sport*** (eerlijke concurrentie en gezondheid).\n\nOmdat zowel prestatiebevordering als gezondheidsschade (en ethische spanning) aan de orde zijn, hoort het middel ethisch gezien niet thuis in de sport. **Hypercommercialisering** versterkt deze druk: hoge sponsorcontracten, media-aandacht en baanzekerheid hangen af van podiumplaatsen, waardoor teams sneller risico’s nemen in het juridische "grijze gebied".',
  },
  {
    domain: 'Bewegen en samenleving',
    baseDifficulty: 9,
    subtopics: ['Inclusie', 'Sportmedia', 'Bewegingsarmoede'],
    group_title: 'Opgave: Paradox van sportkijken versus zelf bewegen',
    intro_text:
      'In Nederland kijken miljoenen mensen naar grote sportevenementen, terwijl volgens het RIVM minder dan de helft van de volwassenen voldoet aan de Beweegrichtlijnen (150 minuten matig intensief bewegen plus 2x spier- en botversterkende activiteiten per week).',
    question_text:
      'Beoordeel kritisch de stelling: "Het organiseren van grote topsportevenementen lost bewegingsarmoede in de samenleving vanzelf op." Gebruik het begrip *trickle-down effect* en noem een voorwaarde waaronder een evenement wel duurzaam bijdraagt aan breedtesport.',
    rubric: [
      {
        criterion:
          'Uitleg van het trickle-down effect en onderbouwing dat dit effect zonder flankerend beleid vaak klein of slechts zeer tijdelijk is',
        points: 2,
      },
      {
        criterion:
          'Onderscheid tussen passieve sportconsumptie (kijken) en structurele gedragsverandering / dagelijkse beweegomgeving',
        points: 2,
      },
      {
        criterion:
          'Concrete randvoorwaarde (bijv. langjarige side-events bij verenigingen, blijvende toegankelijke infrastructuur, koppeling met scholen/gemeenten)',
        points: 1,
      },
    ],
    model_answer:
      'De stelling is onjuist. Het veronderstelde **trickle-down effect** (dat topsportprestaties burgers automatisch aanzetten tot sporten) blijkt in wetenschappelijk onderzoek zonder aanvullend beleid zwak en kortstondig: kijken naar sport is passieve consumptie en neemt de structurele barrières (tijd, zitcultuur, kosten, ontbrekende fiets-/wandelinfrastructuur) niet weg.\n\n**Randvoorwaarde:** Een groot toernooi leidt pas tot blijvende beweegwinst als het gekoppeld wordt aan langjarige **side-events** en blijvende sportinfrastructuur in wijken, waarbij scholen en lokale verenigingen direct instroomprogramma’s voor beginners aanbieden.',
  },
  // 4. Bewegen en sport
  {
    domain: 'Bewegen en sport',
    baseDifficulty: 2,
    subtopics: ['Motorisch leren', 'Leerfasen', 'Feedback'],
    group_title: 'Opgave: Leerfasen bij het aanleren van een volleybalservice',
    intro_text:
      'Een klas in 4-VWO begint met het aanleren van de bovenhandse service bij volleybal. Sommige leerlingen missen de bal nog regelmatig en moeten bewust nadenken over iedere deelbeweging.',
    question_text:
      'In welke motorische leerfase (volgens Fitts & Posner) bevinden deze leerlingen zich, en wat voor soort feedback van de docent is in deze fase het meest effectief?',
    rubric: [
      {
        criterion: 'Juiste identificatie van de cognitieve fase (beginfase / grove coördinatie)',
        points: 1,
      },
      {
        criterion:
          'Passende feedbackstrategie: korte, duidelijke externe/prescriptieve aanwijzingen gericht op de grove hoofdstructuur (niet te veel details tegelijk)',
        points: 2,
      },
    ],
    model_answer:
      'De leerlingen bevinden zich in de **cognitieve fase** (fase van grove coördinatie). Zij moeten bewust aandacht besteden aan opgooi, armbeweging en timing.\n\nDe docent geeft het best **korte, enkelvoudige feedback** gericht op de hoofdlijn van de beweging (bijv. eerst alleen een constante opgooi voor de slagarm) en combineert dit met een duidelijk visueel voorbeeld, in plaats van complexe biomechanische details.',
  },
  {
    domain: 'Bewegen en sport',
    baseDifficulty: 6,
    subtopics: ['Tactiek', 'Spelanalyse', 'Didactiek'],
    group_title: 'Opgave: Impliciet versus expliciet leren bij badminton',
    intro_text:
      'Een docent BSM wil leerlingen een schijnbeweging (deceptie) bij de netdrop in badminton aanleren, zodat de slag onder tijdsdruk tijdens een wedstrijd stabiel blijft.',
    question_text:
      'Vergelijk expliciet leren (uitgebreide stap-voor-stap regels) met impliciet leren (bijv. analogie-leren of errorless learning) wat betreft werkgeheugenbelasting en prestatie onder mentale druk.',
    rubric: [
      {
        criterion:
          'Uitleg dat expliciet leren expliciete bewegingsregels opslaat die veel werkgeheugen vragen en onder druk kunnen leiden tot "choking" (reinvestment)',
        points: 2,
      },
      {
        criterion:
          'Uitleg dat impliciet leren (bijv. via een analogie) het werkgeheugen minder belast en robuuster blijft onder wedstrijddruk/vermoeidheid',
        points: 2,
      },
    ],
    model_answer:
      'Bij **expliciet leren** slaat de leerling gedetailleerde verbale instructies op. Onder tijdsdruk of wedstrijdspanning kan de leerling terugvallen op bewuste controle van al die losse regels (*reinvestment*), waardoor de vloeiendheid afneemt (*choking under pressure*).\n\nBij **impliciet leren** (bijvoorbeeld met een metafoor/analogie of stapsgewijze taakrestricties) ontwikkelt het motorische systeem de beweging zonder een groot beroep op het verbale werkgeheugen. Daardoor blijft de schijnbeweging stabieler onder hoge fysieke en mentale druk.',
  },
  {
    domain: 'Bewegen en sport',
    baseDifficulty: 9,
    subtopics: ['Tactische spelmodellen', 'TGfU', 'Differentieel leren'],
    group_title: 'Opgave: Spelgericht lesgeven (TGfU) en blokkerend versus random oefenen',
    intro_text:
      'Een BSM-leerling bereidt een lesvoorbereiding voor het domein Spel (basketbal: pick-and-roll in 3-tegen-3) voor en twijfelt tussen eerst 25 minuten geïsoleerd dribbelen en passen in blokken of direct starten met aangepaste 3-tegen-3 spelvormen met wisselende verdedigingsopdrachten.',
    question_text:
      'Beredeneer aan de hand van *Teaching Games for Understanding* (TGfU) en het *contextual interference*-effect (blocked vs. random practice) welke opbouw het beste leerresultaat oplevert voor wedstrijdtoepassing (retentie en transfer).',
    rubric: [
      {
        criterion:
          'Uitleg TGfU: starten vanuit een aangepaste spelvorm maakt het tactische probleem direct zichtbaar en koppelt techniek aan spelinzicht ("waarom" vóór "hoe")',
        points: 2,
      },
      {
        criterion:
          'Toepassing contextual interference: blocked practice geeft snellere directe winst tijdens de oefening, maar random/variabel oefenen verhoogt retentie en transfer naar echte wedstrijdsituaties',
        points: 2,
      },
      {
        criterion:
          'Onderbouwde conclusie: kiezen voor de gevarieerde 3-tegen-3 spelvorm met tussentijdse gerichte technische oefenvorm indien nodig',
        points: 1,
      },
    ],
    model_answer:
      'De **aangepaste 3-tegen-3 spelvorm** volgens **Teaching Games for Understanding (TGfU)** levert de beste transfer naar een echte basketbalwedstrijd op:\n1. **TGfU:** Leerlingen ervaren direct het tactische probleem (ruimte creëren tegen een verdediger), begrijpen *waarom* een screen of pass nodig is, en oefenen perceptie-actie-koppeling in context.\n2. **Contextual interference:** Geïsoleerd *blocked* oefenen leidt vaak tot snelle directe uitvoering tijdens de dril, maar tot zwakkere langetermijnretentie. Variabel en *random* oefenen in wisselende spelsituaties dwingt de hersenen steeds opnieuw een oplossing te construeren, wat zorgt voor betere **retentie** en **transfer** naar de wedstrijd.',
  },
];

export function normalizeRubricAndPoints(
  rawRubric: Array<{ criterion: string; points: number; notes?: string | null }>,
  fallbackPoints: number
): { rubric: RubricCriterion[]; max_points: number } {
  const cleaned: RubricCriterion[] = rawRubric
    .filter((r) => typeof r.criterion === 'string' && r.criterion.trim().length > 0)
    .map((r) => ({
      criterion: r.criterion.trim(),
      points: Math.max(0, Math.round(Number(r.points) || 0)),
      notes: r.notes ?? null,
    }));

  if (cleaned.length === 0) {
    const pts = Math.max(1, Math.round(fallbackPoints));
    return {
      rubric: [{ criterion: 'Volledige en inhoudelijk juiste uitwerking', points: pts, notes: null }],
      max_points: pts,
    };
  }

  let sum = cleaned.reduce((acc, item) => acc + item.points, 0);
  if (sum <= 0) {
    cleaned[0].points = Math.max(1, Math.round(fallbackPoints));
    sum = cleaned.reduce((acc, item) => acc + item.points, 0);
  }

  return { rubric: cleaned, max_points: sum };
}

export function buildFallbackQuestions(
  domain: BsmDomain,
  difficulty: number,
  count: number
): Question[] {
  const domainSeeds = BSM_TEMPLATE_BANK.filter((seed) => seed.domain === domain);
  const sortedByProximity = [...domainSeeds].sort(
    (a, b) => Math.abs(a.baseDifficulty - difficulty) - Math.abs(b.baseDifficulty - difficulty)
  );

  const stamp = Date.now().toString(36);
  const results: Question[] = [];

  for (let i = 0; i < count; i++) {
    const template = sortedByProximity[i % sortedByProximity.length];
    const { rubric, max_points } = normalizeRubricAndPoints(template.rubric, 3);
    const difficultyTag =
      difficulty <= 2
        ? 'Instap'
        : difficulty <= 4
          ? 'Basis'
          : difficulty <= 6
            ? 'Gemiddeld examenniveau'
            : difficulty <= 8
              ? 'Uitdagend'
              : 'Topniveau';

    const variationNote =
      i >= sortedByProximity.length
        ? `\n\n*Verdiepingsvariant ${i + 1} (${difficultyTag}, niveau ${difficulty}/10): licht je redenering expliciet toe met fysiologische of onderwijskundige begrippen.*`
        : '';

    results.push({
      id: `bsm-gen-${stamp}-${i + 1}`,
      exam_id: `vwo-bsm-studio-${stamp}`,
      question_number: i + 1,
      subject: 'BSM',
      topic: domain,
      subtopics: template.subtopics,
      group_title: template.group_title,
      intro_text: template.intro_text,
      question_text: `${template.question_text}${variationNote}`,
      max_points,
      p_value: null,
      difficulty_level: difficulty,
      difficulty_category: getDifficultyCategory(difficulty),
      context_id: null,
      images: [],
      worksheet_image: null,
      rubric,
      model_answer: template.model_answer,
      is_multiple_choice: template.is_multiple_choice ?? false,
      options: template.options ?? [],
      copyright_restricted: false,
    });
  }

  return results;
}
