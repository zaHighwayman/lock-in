// Curated evidence behind the coach's advice. Every entry points at a real paper; the AI may only cite
// entries by id (or live PubMed results), so it cannot invent a source.

export type Grade = 'strong' | 'moderate' | 'early';

export interface Evidence {
  id: string;
  topic: string;
  /** what the research found */
  finding: string;
  /** what this app does with it */
  practice: string;
  /** what it does not show */
  limits?: string;
  grade: Grade;
  source: string;
  year: number;
  pmid: string;
}

export const GRADE_LABEL: Record<Grade, string> = {
  strong: 'Strong: pooled results from many studies',
  moderate: 'Moderate: a few trials or one review',
  early: 'Early: small or single studies',
};

export const EVIDENCE: Evidence[] = [
  {
    id: 'volume', topic: 'Weekly sets', year: 2026, pmid: '41343037', grade: 'strong', source: 'Pelland et al., Sports Medicine',
    finding: 'Across 67 studies, more weekly sets per muscle gave more growth and strength, with each extra set adding less. Strength levelled off sooner than size.',
    practice: 'Counts a set as 1 for the main muscle and ½ for helping muscles. Aims for roughly 8–20 a week and only adds sets when you are recovering and progress has slowed.',
    limits: 'The best number for one person varies, and the ½ for helping muscles is a modelling choice.',
  },
  {
    id: 'frequency', topic: 'How often to train a muscle', year: 2026, pmid: '41343037', grade: 'strong', source: 'Pelland et al., Sports Medicine',
    finding: 'For muscle growth, how often you train a muscle mattered little once weekly sets were accounted for. For strength, practising a lift more often did help.',
    practice: 'Uses frequency to spread sets out so each stays good quality, usually twice a week per muscle. Training a lagging muscle more often is fine when it is a way to fit in more good sets.',
    limits: 'Very high frequencies, such as daily, are barely studied. One person\'s results show it can work, not that it works better.',
  },
  {
    id: 'session-volume', topic: 'Sets in one workout', year: 2026, pmid: '43155272', grade: 'moderate', source: 'Remmert et al., Sports Medicine',
    finding: 'Returns shrink as you pile more sets for one muscle into a single workout, faster for strength than for size.',
    practice: 'Splits a muscle over another day once a workout gets to around 8–10 sets for it.',
    limits: 'There is too little data on very long sessions to name a hard limit.',
  },
  {
    id: 'failure', topic: 'How hard to push a set', year: 2024, pmid: '38970765', grade: 'moderate', source: 'Robinson et al., Sports Medicine',
    finding: 'Growth improved the closer sets ended to failure. Strength gains were similar across a wide range of reps left in reserve.',
    practice: 'Aims for 1–3 reps in reserve on big lifts and 0–2 on isolation work.',
    limits: 'An exploratory analysis; how close people were to failure was partly estimated.',
  },
  {
    id: 'rir', topic: 'Judging reps in reserve', year: 2022, pmid: '34542869', grade: 'moderate', source: 'Halperin et al., Sports Medicine',
    finding: 'People misjudge how many reps they have left, whatever their training background. They are more accurate close to failure, with heavier weights and in later sets.',
    practice: 'Treats reps in reserve as a rough guide and lets logged reps decide progression.',
  },
  {
    id: 'load', topic: 'Heavy or light', year: 2023, pmid: '37414459', grade: 'strong', source: 'Currier et al., British Journal of Sports Medicine',
    finding: 'All resistance training built muscle and strength. Heavier loads ranked best for strength; doing multiple sets ranked best for growth.',
    practice: 'Keeps big lifts mostly at 5–10 reps and isolation lifts at 8–20.',
  },
  {
    id: 'reps', topic: 'Rep ranges', year: 2021, pmid: '33433148', grade: 'strong', source: 'Lopez et al., Medicine & Science in Sports & Exercise',
    finding: 'Muscle growth was similar with low, moderate and high loads. Strength improved more with heavier loads.',
    practice: 'Picks the rep range that suits the exercise and your joints, not one magic number.',
  },
  {
    id: 'progression', topic: 'Adding weight or reps', year: 2024, pmid: '38286426', grade: 'moderate', source: 'Chaves et al., International Journal of Sports Medicine',
    finding: 'Progressing by adding reps worked as well as progressing by adding weight.',
    practice: 'Adds reps first, then weight once every set reaches the top of the range.',
    limits: 'Tested in people early in their training.',
  },
  {
    id: 'rest', topic: 'Rest between sets', year: 2024, pmid: '39205815', grade: 'moderate', source: 'Singer et al., Frontiers in Sports and Active Living',
    finding: 'Resting more than 60 seconds gave a small growth benefit. Beyond about 90 seconds there was no clear extra benefit.',
    practice: 'Sets 2–3 minutes for heavy compound lifts to protect performance and 60–90 seconds for isolation work.',
  },
  {
    id: 'rom', topic: 'Range of motion', year: 2025, pmid: '39959841', grade: 'moderate', source: 'Wolf et al., PeerJ',
    finding: 'In trained lifters, partial reps in the stretched position grew muscle about as well as full reps, not better.',
    practice: 'Uses a full range with a controlled stretch. Lengthened partials are an option, not an upgrade.',
  },
  {
    id: 'rom-2', topic: 'Lengthened partials', year: 2025, pmid: '41055237', grade: 'moderate', source: 'Gschneidner et al., Journal of Sports Sciences',
    finding: 'A trial across several gyms found practically similar arm and thigh growth from lengthened partials and full reps.',
    practice: 'Does not swap full reps for partials by default.',
  },
  {
    id: 'tempo', topic: 'Rep speed', year: 2015, pmid: '25601394', grade: 'moderate', source: 'Schoenfeld et al., Sports Medicine',
    finding: 'Growth was similar for reps lasting from half a second to about 8 seconds. Very slow reps looked worse.',
    practice: 'Only asks for control on the way down.',
  },
  {
    id: 'supersets', topic: 'Supersets', year: 2025, pmid: '39903375', grade: 'moderate', source: 'Zhang et al., Sports Medicine',
    finding: 'Pairing opposite muscles keeps the amount of work up. Pairing exercises for the same muscle lowers it.',
    practice: 'Suggests pairing opposite muscles when time is short.',
  },
  {
    id: 'short-sessions', topic: 'Short workouts', year: 2025, pmid: '40249908', grade: 'early', source: 'Hermann et al., Medicine & Science in Sports & Exercise',
    finding: 'Trained people still gained muscle and strength from one hard set per exercise in an 8-week trial.',
    practice: 'On busy weeks it cuts sets before it cuts workouts.',
  },
  {
    id: 'variation', topic: 'Changing exercises', year: 2022, pmid: '35438660', grade: 'moderate', source: 'Kassiano et al., Journal of Strength & Conditioning Research',
    finding: 'Some planned variety can help growth in different parts of a muscle. Constant random changes may hold gains back.',
    practice: 'Keeps exercises stable and proposes one swap when a lift has stalled.',
  },
  {
    id: 'deload', topic: 'Deload weeks', year: 2024, pmid: '38274324', grade: 'early', source: 'Coleman et al., PeerJ',
    finding: 'A full week off in the middle of a 9-week programme did not improve growth and slightly reduced strength gains.',
    practice: 'Suggests an easier week when your lifts and recovery both drop, not on a fixed calendar.',
    limits: 'It tested complete rest, not a lighter week.',
  },
  {
    id: 'concurrent', topic: 'Lifting and running together', year: 2022, pmid: '34757594', grade: 'strong', source: 'Schumann et al., Sports Medicine',
    finding: 'Adding cardio did not reduce muscle growth or maximal strength. Explosive strength can suffer a little, mostly when both are in the same session.',
    practice: 'Plans running alongside lifting and keeps hard runs away from hard leg days where it can.',
  },
  {
    id: 'run-intensity', topic: 'Easy and hard running', year: 2025, pmid: '39888556', grade: 'strong', source: 'Rosenblat et al., Sports Medicine',
    finding: 'No way of splitting easy and hard running was clearly best overall. Recreational athletes may do better with some moderate work in the mix than with a strict easy/very hard split.',
    practice: 'Keeps most running easy and one or two sessions a week hard.',
  },
  {
    id: 'protein', topic: 'Protein', year: 2018, pmid: '28698222', grade: 'strong', source: 'Morton et al., British Journal of Sports Medicine',
    finding: 'Extra protein supported muscle gain from lifting up to about 1.6 g per kg of body weight a day, with little average benefit beyond that.',
    practice: 'Defaults to 1.6 g/kg. A target set by a doctor or dietitian always comes first and is never changed.',
    limits: 'Studied in healthy adults.',
  },
  {
    id: 'deficit', topic: 'Losing fat and keeping muscle', year: 2022, pmid: '34623696', grade: 'strong', source: 'Murphy & Koehler, Scandinavian Journal of Medicine & Science in Sports',
    finding: 'An energy deficit reduced muscle gain but not strength gain. At around 500 kcal a day, muscle gain stopped.',
    practice: 'Keeps deficits small, well under 500 kcal a day, and smaller still for people under 18.',
  },
  {
    id: 'surplus', topic: 'Eating to gain', year: 2023, pmid: '37914977', grade: 'early', source: 'Helms et al., Sports Medicine – Open',
    finding: 'In lifters, gaining weight faster mainly added fat, not more muscle or strength.',
    practice: 'Keeps a gaining phase slow, with a surplus of about 200–300 kcal a day.',
  },
  {
    id: 'sleep', topic: 'Sleep and performance', year: 2022, pmid: '35708888', grade: 'strong', source: 'Craven et al., Sports Medicine',
    finding: 'Losing sleep reduced physical performance, and the effect grew with hours awake before training.',
    practice: 'After several short nights it makes the next hard session easier and suggests training earlier in the day.',
  },
  {
    id: 'sleep-more', topic: 'Sleeping more', year: 2023, pmid: '37462808', grade: 'moderate', source: 'Cunha et al., Sports Medicine – Open',
    finding: 'Among sleep strategies, simply sleeping longer at night or napping helped performance most.',
    practice: 'Looks at total sleep and a steady bedtime before anything else.',
  },
  {
    id: 'steps', topic: 'Daily steps', year: 2025, pmid: '40713949', grade: 'strong', source: 'Ding et al., The Lancet Public Health',
    finding: 'About 7,000 steps a day was linked with clearly better health outcomes. 10,000 is still a fine target for active people.',
    practice: 'Starts the step goal at 7,000 and raises it only if you are already there.',
    limits: 'Observational, in adults.',
  },
  {
    id: 'youth', topic: 'Lifting as a teenager', year: 2014, pmid: '24055781', grade: 'moderate', source: 'International Consensus, British Journal of Sports Medicine',
    finding: 'An international expert consensus supports resistance training for young people when it is well coached and fits their ability.',
    practice: 'Puts technique and steady progress first, and avoids aggressive dieting.',
  },
  {
    id: 'salt', topic: 'Salt and blood pressure', year: 2021, pmid: '33586450', grade: 'strong', source: 'Filippini et al., Circulation',
    finding: 'In trials, lowering sodium lowered blood pressure roughly in line with how much was cut.',
    practice: 'Shows salt in every food and recipe, and holds to a personal limit if you have one.',
  },
];

const BY_ID = new Map(EVIDENCE.map((e) => [e.id, e]));
export const evidenceById = (id: string) => BY_ID.get(id);
export const pubmedUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;

/** Compact form for prompts. */
export function evidenceForPrompt(): string {
  return EVIDENCE.map((e) => `[${e.id}] (${e.grade}, ${e.year}) ${e.finding}${e.limits ? ` Limits: ${e.limits}` : ''}`).join('\n');
}
