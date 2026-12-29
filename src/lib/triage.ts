// Auto-triage for maintenance issues. The UI only depends on the `Triage` interface, so the rules
// engine below can be replaced by a Bedrock model later without any screen changing.
//
// The engine is deliberately simple and explainable: keyword rules (English plus common Hinglish
// words) pick a category, and a separate hazard check decides whether the issue is an emergency.

export type IssueCategory = 'plumbing' | 'electrical' | 'appliance' | 'carpentry' | 'pest' | 'cleaning' | 'other';
export type Urgency = 'EMERGENCY' | 'SOON' | 'ROUTINE';
export type Trade =
  | 'plumber'
  | 'electrician'
  | 'carpenter'
  | 'pest control'
  | 'appliance technician'
  | 'gas technician'
  | 'cleaner'
  | 'handyman';

/** A line of the landlord's price list, as far as an estimate needs it. */
export interface QuoteItem {
  label: string;
  /** Minor units (paise). */
  unitCents: number;
  /** Defaults to INR when absent. */
  currency?: 'INR' | 'USD';
}

export interface TriageInput {
  title: string;
  description: string;
  room: string;
  /** A photo as a data URL. The rules engine ignores it; a vision model can use it later. */
  photo?: string | null;
  /** The landlord's price list. An estimate is based on a matching item before any built-in range. */
  priceItems?: readonly QuoteItem[];
  /** The tenancy's currency, used when no price-list item sets one. Defaults to INR. */
  currency?: 'INR' | 'USD';
  /** The property's market, for the wording of the assessment. Defaults to the one the currency implies. */
  country?: 'IN' | 'US';
}

export type Severity = 'MINOR' | 'MODERATE' | 'SEVERE';

export interface Quote {
  lowMinor: number;
  highMinor: number;
  currency: 'INR' | 'USD';
  /** Where the range comes from: "price list: <label>" or "typical Bengaluru range" or "typical US range". */
  basis: string;
}

/** What probably happened and what it may cost. An estimate for the landlord, never a final price. */
export interface Assessment {
  severity: Severity;
  likelyCause: string;
  recommendedFix: string;
  /** Null when there is no honest basis: no matching price item and no built-in range for that currency. */
  quote: Quote | null;
}

export interface TriageResult {
  category: IssueCategory;
  urgency: Urgency;
  /** One line for the landlord. */
  summary: string;
  trade: Trade;
  assessment: Assessment;
  source: 'rules' | 'ai';
}

export interface Triage {
  classify(input: TriageInput): Promise<TriageResult>;
}

export const CATEGORIES: readonly IssueCategory[] = ['plumbing', 'electrical', 'appliance', 'carpentry', 'pest', 'cleaning', 'other'];
export const TRADES: readonly Trade[] = [
  'plumber', 'electrician', 'carpenter', 'pest control', 'appliance technician', 'gas technician', 'cleaner', 'handyman',
];

export const CATEGORY_LABEL: Record<IssueCategory, string> = {
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  appliance: 'Appliance',
  carpentry: 'Carpentry',
  pest: 'Pest control',
  cleaning: 'Cleaning',
  other: 'General',
};

export const URGENCY_LABEL: Record<Urgency, string> = { EMERGENCY: 'Emergency', SOON: 'Soon', ROUTINE: 'Routine' };

/** Lower sorts first. */
export const URGENCY_RANK: Record<Urgency, number> = { EMERGENCY: 0, SOON: 1, ROUTINE: 2 };

export const TRADE_LABEL: Record<Trade, string> = {
  plumber: 'Plumber',
  electrician: 'Electrician',
  carpenter: 'Carpenter',
  'pest control': 'Pest control',
  'appliance technician': 'Appliance technician',
  'gas technician': 'Gas technician',
  cleaner: 'Cleaner',
  handyman: 'Handyman',
};

/** "an electrician", "a plumber", "pest control". Used in sentences such as "Call an electrician". */
export function callPhrase(trade: Trade): string {
  if (trade === 'pest control') return 'pest control';
  return /^[aeiou]/.test(trade) ? `an ${trade}` : `a ${trade}`;
}

const TRADE_FOR: Record<IssueCategory, Trade> = {
  plumbing: 'plumber',
  electrical: 'electrician',
  appliance: 'appliance technician',
  carpentry: 'carpenter',
  pest: 'pest control',
  cleaning: 'cleaner',
  other: 'handyman',
};

// ---------------------------------------------------------------------------------------------
// Keyword tables. Patterns run on text that is lower-cased with punctuation turned into spaces.

interface Rule {
  re: RegExp;
  weight: number;
}

const r = (re: RegExp, weight = 1): Rule => ({ re, weight });

const RULES: Record<Exclude<IssueCategory, 'other'>, Rule[]> = {
  plumbing: [
    r(/\b(leak|leaks|leaking|leaked|leakage)\b/),
    r(/\b(taps?|faucets?|nal|nalka|nalke|tonti)\b/, 2),
    r(/\b(water|paani|pani|panni)\b/),
    r(/\b(pipes?|pipeline|plumbing|plumber)\b/, 2),
    r(/\b(drain|drains|drainage|nali|sewage|sewer)\b/, 2),
    r(/\b(flush|flushing|toilet|commode|wc|basin|washbasin|sink|shower)\b/, 2),
    r(/\b(seepage|seeping|seep|damp|dampness|moisture)\b/, 2),
    r(/\b(dripping|drip|tapak|tapakna|tapakta)\b/),
    r(/\b(overhead tank|water tank|sump|water motor)\b/, 2),
    r(/\b(blocked|blockage|clogged|clog|choked|choke)\b/),
  ],
  electrical: [
    r(/\b(switch|switches|switchboard|socket|sockets|plug point|plug)\b/, 2),
    r(/\b(wire|wires|wiring|cable|cables)\b/, 2),
    r(/\b(spark|sparks|sparking|sparked|chingari)\b/, 2),
    r(/\b(shock|shocks|karant)\b/, 2),
    r(/\b(short circuit|shortcircuit|mcb|fuse|earthing|meter)\b/, 2),
    r(/\b(bijli|bijlee)\b/, 2),
    r(/\b(lights?|bulbs?|tubelight|tube light|led|lamp)\b/),
    r(/\b(power cut|no power|power outage|no electricity|electricity|tripping|trips|tripped)\b/, 2),
    r(/\b(doorbell|door bell|calling bell)\b/, 2),
  ],
  appliance: [
    r(/\b(acs?|air conditioner|air conditioning|split ac)\b/, 3),
    r(/\b(fridge|frij|refrigerator|freezer)\b/, 3),
    r(/\b(geyser|geezer|gizer|water heater)\b/, 3),
    r(/\b(washing machine|washer|dryer)\b/, 3),
    r(/\b(chimney|microwave|oven|mixie|mixer|induction|inverter|ups)\b/, 3),
    r(/\b(fan|fans|exhaust fan|exhaust)\b/, 3),
    r(/\b(tv|television|water purifier|aquaguard|ro purifier|ro filter)\b/, 3),
    r(/\b(gas stove|stove|chulha|burner|hob|regulator|cylinder|lpg|png)\b/, 3),
  ],
  carpentry: [
    r(/\b(doors?|darwaza|darwaze)\b/, 2),
    r(/\b(hinge|hinges|kabza|kabze)\b/, 2),
    r(/\b(cupboards?|almirah|almirra|alamari|wardrobes?|cabinets?|drawers?|shelf|shelves)\b/, 2),
    r(/\b(handle|handles|latch|kundi|bolt)\b/),
    r(/\b(windows?|khidki|khidkiyan)\b/),
    r(/\b(wood|wooden|plywood|bed frame|loose|lock|locks|key)\b/),
  ],
  pest: [
    r(/\b(cockroach|cockroaches|roach|roaches|tel chatta)\b/, 3),
    r(/\b(termite|termites|deemak|dimak|white ants?)\b/, 3),
    r(/\b(rat|rats|mouse|mice|chuha|chuhe)\b/, 3),
    r(/\b(ants?|keede|keeda|kide|makode|bugs?|insects?|pests?|bed ?bugs?|khatmal)\b/, 3),
    r(/\b(lizards?|chipkali|chhipkali|mosquito|mosquitoes|machhar|bees?|wasps?|hornets?|madhumakkhi)\b/, 3),
    r(/\b(snake|snakes|saanp|sanp)\b/, 3),
  ],
  cleaning: [
    r(/\b(clean|cleaning|cleaned|dirty|dirt|gandagi|ganda|safai)\b/, 2),
    r(/\b(stain|stains|dust|dusty|garbage|kachra|kooda|trash|mop|mopping)\b/, 2),
  ],
};

const PRIORITY: IssueCategory[] = ['electrical', 'appliance', 'plumbing', 'pest', 'carpentry', 'cleaning', 'other'];

// Hazards. Each kind names the category it pushes toward and the reason shown to the landlord.
type Hazard = 'electrical' | 'gas' | 'flood' | 'fire' | 'snake' | 'structural';

const HAZARDS: { kind: Hazard; res: RegExp[] }[] = [
  {
    kind: 'electrical',
    res: [
      /\b(spark|sparks|sparking|sparked|chingari|chingaari)\b/,
      /\b(short circuit|shortcircuit)\b/,
      /\b(electric shock|electrical shock|got a shock|get a shock|giving shock|gives shock|shock)\b/,
      /\b(current lag|current laga|current lagta|current maar|karant)\b/,
      /\bburn(t|ing|ed)? (smell|odou?r|plastic|wire|wires|wiring|switch|socket)\b/,
      /\bsmells?(ing)? (of |like )?(burn|burnt|burning|smoke|plastic|rubber)\b/,
      /\b(wire|wires|wiring|switch|switchboard|socket|plug|board|mcb|fan|ac|fridge|geyser)\b (is |are |was )?(burn|burnt|burning|melted|melting|smoking)\b/,
      /\bjalne ki (smell|badbu|boo|bu)\b/,
    ],
  },
  {
    kind: 'gas',
    res: [
      /\bgas (leak|leaking|leakage|smell|smells|odou?r)\b/,
      /\bsmells?(ing)? (of )?gas\b/,
      /\b(lpg|cylinder|regulator|png) (is )?(leak|leaking|leakage|smell)\b/,
      /\bgas (ki )?(badbu|boo|smell)\b/,
    ],
  },
  {
    kind: 'flood',
    res: [
      /\b(flood|flooded|flooding|floods)\b/,
      /\b(burst pipe|pipe burst|pipe has burst|pipe burst ho|pipe fat)\b/,
      /\bwater (everywhere|all over|pouring|gushing|flowing out|coming out fast)\b/,
      /\bpaani (bhar|ghus|bah raha|beh raha|bhar gaya|ghus gaya)\b/,
      /\b(knee deep|ankle deep)\b/,
    ],
  },
  {
    kind: 'fire',
    res: [/\bfire\b/, /\bsmoke\b/, /\bsmoking\b/, /\b(dhuan|dhuaan|dhua)\b/, /\baag\b/],
  },
  { kind: 'snake', res: [/\b(snake|snakes|saanp|sanp)\b/] },
  {
    kind: 'structural',
    res: [/\b(ceiling|chhat|roof) (is |has )?(fell|fallen|collapse|collapsed|collapsing|caving|falling)\b/, /\bplaster (fell|fallen|falling)\b/],
  },
];

// Phrases that mention a hazard word without being one.
const NOT_A_HAZARD = /\b(fire extinguisher|fire alarm|fire exit|fire safety|fire noc|smoke detector|smoke alarm)\b/g;
const NEGATION = /\b(no|not|without|never|nahi|nahin|isn't|isnt|wasn't|wasnt)\s+(?:\w+\s+)?$/;

const HAZARD_REASON: Record<Hazard, string> = {
  electrical: 'Fire and shock risk',
  gas: 'Gas leak risk',
  flood: 'Flooding risk',
  fire: 'Fire or smoke risk',
  snake: 'Snake in the home',
  structural: 'Structural risk',
};

const HAZARD_CATEGORY: Record<Hazard, IssueCategory | null> = {
  electrical: 'electrical',
  gas: 'appliance',
  flood: 'plumbing',
  fire: null,
  snake: 'pest',
  structural: 'other',
};

/** Words that make a plain "lock"/"door" problem a security problem, so it cannot wait. */
const SECURITY = /\b(lock|locks|locked out|main door|front door|burglar|break in|broken in|cannot close|can't close|won't close|not closing|not locking|toot|tut)\b/;
/** Signals that a fault stops something from working or lets water or power misbehave. */
const STRONG_SOON =
  /\b(leak|leaks|leaking|leakage|dripping|overflow|overflowing|seepage|seeping|no water|no hot water|water not coming|paani nahi|paani nahin|pani nahi|not working|stopped working|not turning on|won't turn on|wont turn on|not cooling|not heating|not draining|no cooling|no heating|band ho|band hai|band ho gaya|kharab|nahi chal|nahi chalta|kaam nahi|dead|trip|tripping|trips|tripped|no power|power cut|no electricity|blocked|blockage|clogged|choked|stuck|jam|jammed|broken|infestation)\b/;
const MINOR = /\b(minor|small|slight|slightly|little|squeak|squeaky|squeaking|cosmetic|paint|peeling|not urgent|no rush|whenever convenient|loose|wobbly|scratch|scratched)\b/;
const URGENT_WORDS = /\b(urgent|urgently|asap|immediately|emergency|jaldi|turant)\b/;
const SOON_PEST = /\b(rat|rats|mouse|mice|chuha|chuhe|termite|termites|deemak|dimak|bed ?bugs?|khatmal|bees?|wasps?|hornets?|madhumakkhi|infestation)\b/;

// ---------------------------------------------------------------------------------------------

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\ba\s*[./]\s*c\b/g, 'ac')
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hazardsIn(text: string): Hazard[] {
  const clean = text.replace(NOT_A_HAZARD, ' ');
  const found: Hazard[] = [];
  for (const h of HAZARDS) {
    for (const re of h.res) {
      const global = new RegExp(re.source, 'g');
      let m: RegExpExecArray | null;
      let hit = false;
      while ((m = global.exec(clean)) !== null) {
        const before = clean.slice(Math.max(0, m.index - 24), m.index);
        if (!NEGATION.test(before)) {
          hit = true;
          break;
        }
        if (m[0].length === 0) global.lastIndex++;
      }
      if (hit) {
        found.push(h.kind);
        break;
      }
    }
  }
  return found;
}

function scoreCategories(title: string, body: string, hazards: Hazard[]): Record<IssueCategory, number> {
  const score: Record<IssueCategory, number> = { plumbing: 0, electrical: 0, appliance: 0, carpentry: 0, pest: 0, cleaning: 0, other: 0 };
  for (const cat of Object.keys(RULES) as (keyof typeof RULES)[]) {
    for (const rule of RULES[cat]) {
      // A keyword in the title counts double: it is what the tenant chose to lead with.
      if (rule.re.test(title)) score[cat] += rule.weight * 2;
      if (rule.re.test(body)) score[cat] += rule.weight;
    }
  }
  for (const h of hazards) {
    const cat = HAZARD_CATEGORY[h];
    if (cat) score[cat] += 6;
  }
  return score;
}

function pickCategory(score: Record<IssueCategory, number>): IssueCategory {
  let best: IssueCategory = 'other';
  let top = 0;
  for (const cat of PRIORITY) {
    if (cat !== 'other' && score[cat] > top) {
      best = cat;
      top = score[cat];
    }
  }
  return best;
}

function pickUrgency(category: IssueCategory, text: string, hazards: Hazard[]): Urgency {
  if (hazards.length > 0) return 'EMERGENCY';
  const strong = STRONG_SOON.test(text);
  const urgentWord = URGENT_WORDS.test(text);
  switch (category) {
    case 'plumbing':
    case 'electrical':
    case 'appliance':
      if (strong || urgentWord) return 'SOON';
      return MINOR.test(text) ? 'ROUTINE' : 'SOON';
    case 'pest':
      return SOON_PEST.test(text) || urgentWord ? 'SOON' : 'ROUTINE';
    case 'carpentry':
      return SECURITY.test(text) || urgentWord ? 'SOON' : 'ROUTINE';
    default:
      return urgentWord ? 'SOON' : 'ROUTINE';
  }
}

function sentenceCase(s: string): string {
  const t = s.trim().replace(/[.!?\s]+$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function buildSummary(input: TriageInput, urgency: Urgency, trade: Trade, hazards: Hazard[]): string {
  const where = input.room.trim() ? ` (${input.room.trim()})` : '';
  const head = `${sentenceCase(input.title)}${where}.`;
  const who = callPhrase(trade);
  if (urgency === 'EMERGENCY') {
    const reason = HAZARD_REASON[hazards[0] ?? 'electrical'];
    return `${head} ${reason}: call ${who} now.`;
  }
  if (urgency === 'SOON') return `${head} Needs attention within a day or two: call ${who}.`;
  return `${head} Not urgent: schedule ${who} when convenient.`;
}

// ---------------------------------------------------------------------------------------------
// Assessment: severity, likely cause, fix and an estimate.

export const SEVERITY_LABEL: Record<Severity, string> = { MINOR: 'Minor', MODERATE: 'Moderate', SEVERE: 'Severe' };


type Range = [lowMinor: number, highMinor: number];

/**
 * India, Bengaluru. Paise. Researched 2026-12-20, see docs/research/price-tables.md.
 * Plumber, electrician, carpenter, handyman, gas technician: platform SERVICE CHARGE ONLY, parts extra.
 * Pest control, cleaner, appliance technician: all-in prices.
 * null = no public source; show no estimate.
 */
const TYPICAL_MINOR_IN: Record<Trade, Record<Severity, Range | null>> = {
  plumber: {
    MINOR: [10000, 45000], // cited: urbancompany.com/bangalore-plumbers (shower repair 99 .. flush tank replacement 449)
    MODERATE: [30000, 170000], // cited: same page (PVC pipeline leak 299 .. toilet replacement from 1,699)
    SEVERE: null, // no source: burst or concealed pipe is quoted on inspection
  },
  electrician: {
    MINOR: [8000, 30000], // cited: urbancompany.com/bangalore-electricians (switch 79 .. main board from 279)
    MODERATE: [30000, 110000], // derived: same page (submeter 299; internal wiring 269 per 5 m x 20 m = 1,076)
    SEVERE: null, // no source: rewiring or burnt wiring is quoted on inspection
  },
  carpenter: {
    MINOR: [9000, 30000], // cited: urbancompany.com/bangalore-carpenters-yesvantpur-... (drawer repair 89) + nobroker.in/carpentry-services-in-bangalore (sliding door repair 290)
    MODERATE: [30000, 105000], // cited: nobroker.in rate card (mesh install 344, lock install 578) + Urban Company (wardrobe assembly up to 1,049)
    SEVERE: null, // no source: new door or major joinery is mostly material
  },
  'pest control': {
    MINOR: [90000, 150000], // cited: threebestrated.in Falcon cockroach 899 + urbancompany.com/bangalore-pest-control-koramangala kitchen/bathroom 1,499
    MODERATE: [150000, 210000], // cited: Urban Company apartment cockroach treatment 1,498 (Kartik Nagar) .. 2,099 (Koramangala)
    SEVERE: null, // range too wide to be useful (manager decision); bed bugs from 1,899 to 11,900
  },
  'appliance technician': {
    MINOR: [20000, 70000], // cited: Urban Company check-up 199 (washing machine, refrigerator) .. AC minor repair 680
    MODERATE: [75000, 310000], // cited, AC only: urbancompany.com/bangalore-ac-service-repair rate card (capacitor 770 .. fan motor 3,110)
    SEVERE: [400000, 1000000], // cited, AC only: same rate card (compressor 4,020 .. 10,020)
  },
  'gas technician': {
    MINOR: [20000, 55000], // cited: urbancompany.com/bangalore-gas-stove-repair (check-up 199 .. hob steam service 549)
    MODERATE: [50000, 350000], // cited, one source, Dec 2023: hometriangle.com/blogs/gas-stove-service-repair-cost-in-bangalore
    SEVERE: null, // no source, and a gas leak is a safety call, not a quote
  },
  cleaner: {
    MINOR: [40000, 65000], // cited: urbancompany.com/bangalore-professional-bathroom-cleaning (399 per bathroom) + IndiaMART 649
    MODERATE: [80000, 235000], // cited: Urban Company 2-bathroom pack 798 .. partial home 2,348
    SEVERE: [270000, 525000], // cited: nobroker.in/home-cleaning-services-in-bangalore from 2,699 .. NoBroker forum 2BHK 5,249
  },
  handyman: {
    MINOR: [8000, 45000], // derived: union of plumber, electrician, carpenter MINOR
    MODERATE: [30000, 170000], // derived: union of plumber, electrician, carpenter MODERATE
    SEVERE: null, // no source
  },
};

/**
 * USA, national typical ranges. Cents. Researched 2026-12-20, see docs/research/price-tables.md.
 * Labour and ordinary parts. No regional multiplier: metro prices can be far higher.
 * Most sources were read as search excerpts, not full pages; spot-check before release.
 * null = no public source or sources conflict; show no estimate.
 */
const TYPICAL_MINOR_US: Record<Trade, Record<Severity, Range | null>> = {
  plumber: {
    MINOR: [10000, 30000], // cited: modernize.com/plumbing/plumbing-repair-cost (leaky faucet 100-300)
    MODERATE: [18000, 50000], // cited: angi.com/articles/plumber-cost.htm (most pay 182-501, 2026)
    SEVERE: [100000, 400000], // cited: Angi + thisoldhouse.com/plumbing/reviews/plumbing-cost (burst pipe 1,000-4,000)
  },
  electrician: {
    MINOR: [8500, 20000], // cited: angi.com/articles/how-much-does-it-cost-hire-electrician.htm (light switch 85-200)
    MODERATE: [15000, 60000], // cited: inchcalculator.com/electrical-work-cost-guide (typical 150-600)
    SEVERE: [140000, 450000], // cited: homeguide.com/costs/electrician-cost-per-hour (panel 1,400-2,800) + Inch Calculator (up to 4,500)
  },
  carpenter: {
    MINOR: [13000, 37000], // cited: homeguide.com/costs/door-repair-cost (132-372)
    MODERATE: [20000, 49000], // cited: angi.com/articles/cabinet-repair-cost.htm (200-490)
    SEVERE: null, // no source: only hourly rates are published
  },
  'pest control': {
    MINOR: [10000, 26000], // derived: homeguide.com/costs/pest-control-prices (from 100) + Angi 2026 one-time visit 108-261 seen via a secondary site
    MODERATE: [30000, 55000], // cited: homeadvisor.com/cost/environmental-safety/hire-an-insect-control-service (one-time 300-550)
    SEVERE: [150000, 500000], // cited: thisoldhouse.com/pest-control/bed-bug-exterminator-cost (whole home 1,500-5,000)
  },
  'appliance technician': {
    MINOR: [13000, 33000], // cited: thumbtack.com/p/appliance-repair-cost (129-329)
    MODERATE: [20000, 45000], // cited: match.angi.com/cost/kitchens/repair-an-appliance (refrigerator 200-330, up to 450)
    SEVERE: null, // sources conflict (Angi about 450 vs others 700-1,250)
  },
  'gas technician': {
    MINOR: [15000, 30000], // cited: homeguide.com/costs/gas-line-repair-cost (minor repair 150-300)
    MODERATE: [27000, 94000], // cited: homeadvisor.com/cost/plumbing/install-or-repair-gas-pipes (typical 272-936, 2025 data)
    SEVERE: null, // open-ended in every source, and a gas leak is a call to the utility
  },
  cleaner: {
    MINOR: [9000, 20000], // cited: angi.com/articles/deep-cleaning-house-cost.htm (1 to 2 bedroom deep clean 90-200)
    MODERATE: [18000, 37500], // cited: same (whole-home deep clean 180-375)
    SEVERE: [22000, 54000], // cited: housecallpro.com/resources/house-cleaning-prices (220-400) + thumbtack.com/p/move-out-cleaning-cost (up to 541)
  },
  handyman: {
    MINOR: [6000, 25000], // cited: homeadvisor.com/cost/handyman (small job 60-250)
    MODERATE: [25000, 50000], // cited: airtasker.com/us/costs/handyman/handyman-prices (medium job 250-500)
    SEVERE: [30000, 100000], // cited: bobvila.com/articles/handyman-costs (large job 300-1,000)
  },
};

/** Built-in fallback ranges per currency, in minor units, used only when no price-list item fits. Never converted between markets. */
const FALLBACK_TABLES: Record<'INR' | 'USD', { basis: string; table: Record<Trade, Record<Severity, Range | null>> }> = {
  INR: { basis: 'Typical Bengaluru service charge, parts extra', table: TYPICAL_MINOR_IN },
  USD: { basis: 'US national typical range; local prices vary', table: TYPICAL_MINOR_US },
};

const AC_WORDS = /\b(acs?|air conditioner|air conditioning|air conditioners|split ac)\b/;

/** Words in a price-list label that tie it to a category, for labels that share no word with the issue. */
const CATEGORY_LABEL_WORDS: Record<IssueCategory, RegExp> = {
  plumbing: /\b(tap|faucet|pipe|leak|plumb|drain|flush|toilet|sink|basin)/,
  electrical: /\b(switch|socket|wiring|wire|electric|light|mcb|fuse)/,
  appliance: /\b(appliance|ac|geyser|fridge|washing|chimney|fan|stove)/,
  carpentry: /\b(door|cupboard|hinge|lock|window|carpent|wood|shelf)/,
  pest: /\b(pest|termite|cockroach|rodent)/,
  cleaning: /\b(clean)/,
  other: /$^/,
};

const STOP = new Set(['repair', 'repairs', 'replacement', 'per', 'the', 'and', 'of', 'a', 'to', 'section', 'room', 'item', 'work', 'fix']);

function labelTokens(label: string): string[] {
  return normalize(label).split(' ').filter((w) => w.length > 2 && !STOP.has(w));
}

/** The price-list item that best fits the issue: a shared word first, then a shared category. */
export function matchPriceItem(
  items: readonly QuoteItem[],
  category: IssueCategory,
  text: string,
): QuoteItem | null {
  const words = new Set(normalize(text).split(' '));
  let best: QuoteItem | null = null;
  let bestScore = 0;
  for (const item of items) {
    if (!Number.isFinite(item.unitCents) || item.unitCents <= 0) continue;
    const tokens = labelTokens(item.label);
    const shared = tokens.filter((t) => words.has(t) || words.has(t.replace(/s$/, ''))).length;
    const inCategory = CATEGORY_LABEL_WORDS[category].test(normalize(item.label));
    // An item needs both a shared word and the issue's own category, so "deep cleaning"
    // does not answer a plumbing problem that happens to mention a room.
    const score = inCategory && shared > 0 ? 1 + shared * 2 : 0;
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

/**
 * A matching price-list item gives exactly that item's price (low equals high). Otherwise the built-in table of
 * the tenancy's own currency is used; a null cell, or a currency with no table, gives no estimate. India's
 * appliance cells are AC-only, so they apply only when `text` mentions an air conditioner.
 */
export function buildQuote(trade: Trade, severity: Severity, match: QuoteItem | null, tenancyCurrency: 'INR' | 'USD' = 'INR', text = ''): Quote | null {
  if (match) {
    return { lowMinor: match.unitCents, highMinor: match.unitCents, currency: match.currency ?? tenancyCurrency, basis: `From your price list: ${match.label}` };
  }
  const fallback = FALLBACK_TABLES[tenancyCurrency];
  if (!fallback) return null;
  if (tenancyCurrency === 'INR' && trade === 'appliance technician' && !AC_WORDS.test(normalize(text))) return null;
  const range = fallback.table[trade][severity];
  if (!range) return null;
  return { lowMinor: range[0], highMinor: range[1], currency: tenancyCurrency, basis: fallback.basis };
}

const BIGGER = /\b(whole|entire|everywhere|all over|multiple|several|badly|heavy|heavily|major|big|large|ceiling|all rooms|many)\b/;

function pickSeverity(urgency: Urgency, hazards: Hazard[], text: string): Severity {
  let level: number;
  if (hazards.includes('flood') || hazards.includes('structural') || hazards.includes('fire')) level = 2;
  else if (hazards.length > 0) level = 1;
  else if (urgency === 'ROUTINE' || MINOR.test(text)) level = 0;
  else level = 1;
  if (BIGGER.test(text) && level < 2) level += 1;
  return (['MINOR', 'MODERATE', 'SEVERE'] as const)[level]!;
}

/** Pattern, cause, fix, then the US wording of the two where India's terms do not carry over. */
type Cause = [RegExp, string, string, usCause?: string, usFix?: string];

const CAUSES: Record<IssueCategory, Cause[]> = {
  plumbing: [
    [/\b(flood|flooded|flooding|burst|everywhere|pouring|gushing)\b/, 'A burst or disconnected pipe is releasing a lot of water.', 'Close the water main, then repair or replace the damaged pipe section.', undefined, 'Turn off the main water shutoff, then repair or replace the damaged pipe section.'],
    [/\b(sink|cabinet|under)\b.*\b(leak|leaking|drip|dripping|wet)|\b(leak|leaking|drip|dripping|wet)\b.*\b(sink|cabinet|under)\b/, 'A loose or worn pipe joint, trap or washer under the sink is letting water seep into the cabinet.', 'Tighten or replace the joint, trap or washer, and dry the cabinet base.'],
    [/\b(tap|taps|faucet|nal|nalka|tonti)\b/, 'A worn washer or cartridge in the tap is letting water escape.', 'Replace the tap washer or cartridge.', 'A worn washer or cartridge in the faucet is letting water escape.', 'Replace the faucet washer or cartridge.'],
    [/\b(flush|toilet|commode|wc)\b/, 'A faulty flush valve or cistern fitting.', 'Replace the flush valve or float and check the cistern seal.', 'A faulty flush valve or toilet tank fitting.', 'Replace the flush valve or float and check the tank seal.'],
    [/\b(drain|blocked|blockage|clogged|clog|choked|choke|nali)\b/, 'A blockage of hair, grease or debris in the drain line.', 'Clear the drain and check the trap.'],
    [/\b(seepage|seeping|seep|damp|dampness|moisture|ceiling|wall)\b/, 'A hidden leak in the pipework behind the wall or in the flat above.', 'Trace the leak, repair the pipe, and let the wall dry before repainting.', 'A hidden leak in the pipes behind the wall or in the unit above.'],
  ],
  electrical: [
    [/\b(spark|sparks|sparking|sparked|chingari|short circuit|burn|burnt|burning|melted|smoke|smoking)\b/, 'A loose connection or worn contacts are arcing inside the switch or socket.', 'Keep the circuit switched off. An electrician should replace the switch or socket and check the wiring.', 'A loose connection or worn contacts are arcing inside the switch or outlet.', 'Keep the breaker off. An electrician should replace the switch or outlet and check the wiring.'],
    [/\b(shock|karant|current)\b/, 'Leakage current from damaged insulation or a missing earth connection.', 'An electrician should check the earthing and the wiring at that point before it is used again.', 'Leakage current from damaged insulation or a missing ground connection.', 'An electrician should check the grounding and the wiring at that point before it is used again.'],
    [/\b(mcb|fuse|tripping|trips|tripped)\b/, 'An overloaded circuit or a faulty appliance is tripping the MCB.', 'Find the faulty appliance or circuit, and replace the MCB if it is worn.', 'An overloaded circuit or a faulty appliance is tripping the breaker.', 'Find the faulty appliance or circuit, and have the breaker and panel checked.'],
    [/\b(bulb|tubelight|tube light|light|lights|led|lamp)\b/, 'A failed bulb or driver, or a loose connection.', 'Replace the bulb or driver and tighten the connection.'],
  ],
  appliance: [
    [/\b(gas|lpg|cylinder|regulator|png)\b/, 'A worn rubber tube or a loose regulator connection is letting gas escape.', 'Close the regulator, then have the tube and regulator replaced.', 'A damaged gas connector or a loose fitting is letting gas escape.', 'Close the gas shutoff valve, have the gas utility check for leaks, then have the connector replaced.'],
    [/\b(acs?|air conditioner)\b/, 'A clogged filter, low refrigerant or a faulty capacitor.', 'Service the AC, clean the filters and check the gas and capacitor.', undefined, 'Service the AC, clean the filters and check the refrigerant and capacitor.'],
    [/\b(fridge|frij|refrigerator|freezer)\b/, 'A faulty thermostat, relay or low refrigerant.', 'Have the cooling system checked and the faulty part replaced.'],
    [/\b(geyser|geezer|gizer|water heater)\b/, 'A burnt heating element or a faulty thermostat.', 'Replace the heating element or thermostat.'],
    [/\b(washing machine|washer)\b/, 'A blocked drain filter, worn hose or faulty inlet valve.', 'Clean the filter and replace the hose or valve if worn.'],
    [/\b(fan|fans|exhaust)\b/, 'A worn capacitor or bearing.', 'Replace the capacitor or bearing.'],
  ],
  carpentry: [
    [/\b(lock|locks|key|locked out)\b/, 'The lock mechanism is worn or misaligned with the frame.', 'Realign or replace the lock.'],
    [/\b(hinge|hinges|kabza|kabze)\b/, 'Loose screws or a worn hinge.', 'Tighten the screws or replace the hinge.'],
    [/\b(cupboard|almirah|alamari|wardrobe|cabinet|drawer|shelf)\b/, 'Worn fittings or loose screws in the cabinet.', 'Re-fix or replace the fittings.'],
    [/\b(window|khidki|latch)\b/, 'A worn latch or frame that has shifted.', 'Replace the latch and realign the frame.'],
    [/\b(door|darwaza)\b/, 'The door has swollen or shifted, so it no longer fits the frame.', 'Plane the door or realign the frame.'],
  ],
  pest: [
    [/\b(termite|termites|deemak|dimak|white ant)\b/, 'Termites are feeding on wood, most likely from damp wood or soil contact.', 'Do an anti-termite treatment and fix the damp source.', undefined, 'Get a termite treatment and fix the damp source.'],
    [/\b(rat|rats|mouse|mice|chuha|chuhe)\b/, 'Rodents are getting in through gaps near pipes or cabinets and finding food.', 'Seal the entry gaps and set bait or traps.'],
    [/\b(cockroach|cockroaches|roach|roaches)\b/, 'Cockroaches are breeding near food, water and warm spots, usually in the kitchen.', 'Do a gel or spray treatment in the kitchen and drains.'],
    [/\b(snake|saanp|sanp)\b/, 'A snake has entered through a gap or drain.', 'Keep away, call the forest helpline or a rescuer, and seal the gap.', undefined, 'Keep away, call animal control or a wildlife remover, and seal the gap.'],
  ],
  cleaning: [],
  other: [],
};

const CAUSE_DEFAULT: Record<IssueCategory, [string, string]> = {
  plumbing: ['A worn fitting or pipe joint is letting water escape.', 'Inspect the fitting and replace the worn part.'],
  electrical: ['A loose or worn electrical fitting.', 'Have an electrician inspect and replace the fitting.'],
  appliance: ['A worn or faulty part in the appliance.', 'Have a technician diagnose it and replace the part.'],
  carpentry: ['Wear or loose fittings in the woodwork.', 'Have a carpenter tighten or replace the fitting.'],
  pest: ['An infestation that has found food and shelter.', 'Treat the area and block the entry points.'],
  cleaning: ['Dirt or stains that normal cleaning has not removed.', 'Arrange a deep clean of the area.'],
  other: ['Cause not clear from the report.', 'Have someone take a look and decide what is needed.'],
};

function pickCause(category: IssueCategory, text: string, country: 'IN' | 'US'): { likelyCause: string; recommendedFix: string } {
  for (const [re, cause, fix, usCause, usFix] of CAUSES[category]) {
    if (!re.test(text)) continue;
    return country === 'US'
      ? { likelyCause: usCause ?? cause, recommendedFix: usFix ?? fix }
      : { likelyCause: cause, recommendedFix: fix };
  }
  const [cause, fix] = CAUSE_DEFAULT[category];
  return { likelyCause: cause, recommendedFix: fix };
}

/** The synchronous core. `rulesTriage.classify` wraps it so callers see the async interface. */
export function triageText(input: TriageInput): TriageResult {
  const title = normalize(input.title);
  const body = normalize(`${input.description} ${input.room}`);
  const all = `${title} ${body}`;
  const hazards = hazardsIn(all);
  const category = pickCategory(scoreCategories(title, body, hazards));
  const urgency = pickUrgency(category, all, hazards);
  let trade = TRADE_FOR[category];
  if (hazards.includes('gas')) trade = 'gas technician';
  const severity = pickSeverity(urgency, hazards, all);
  // A price in another currency is not a price for this tenancy; it is never converted.
  const items = (input.priceItems ?? []).filter((p) => !input.currency || !p.currency || p.currency === input.currency);
  const match = matchPriceItem(items, category, `${input.title} ${input.description}`);
  const assessment: Assessment = { severity, ...pickCause(category, all, input.country ?? (input.currency === 'USD' ? 'US' : 'IN')), quote: buildQuote(trade, severity, match, input.currency, all) };
  return { category, urgency, summary: buildSummary(input, urgency, trade, hazards), trade, assessment, source: 'rules' };
}

export const rulesTriage: Triage = {
  classify: async (input) => triageText(input),
};

/** The engine the app uses. Replace with a Bedrock-backed `Triage` when the backend exists. */
export const triage: Triage = rulesTriage;

/** A short safety instruction for a tenant who has just reported an emergency, for the property's country. */
export function safetyTip(result: Pick<TriageResult, 'category' | 'trade' | 'urgency'>, country: 'IN' | 'US' = 'IN'): string | null {
  if (result.urgency !== 'EMERGENCY') return null;
  const us = country === 'US';
  if (result.trade === 'gas technician') {
    return us
      ? "Leave the building now. Don't use switches or flames. Once outside, call 911, then your gas utility."
      : 'Close the gas regulator, open the windows and do not use switches or flames. Call 112 if the smell is strong.';
  }
  if (result.category === 'electrical') {
    return us
      ? 'Switch off the affected circuit at the breaker and keep away from it. Call 911 if you see fire or smoke.'
      : 'Switch off the affected circuit at the MCB and keep away from it. Call 112 or 101 if you see fire or smoke.';
  }
  if (result.category === 'plumbing') {
    return 'Close the water main if you can and keep electrical items away from the water.';
  }
  return `If anyone is in danger, call ${us ? '911' : '112'} first.`;
}
