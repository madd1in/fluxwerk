export const WORLD = Object.freeze({ width: 960, height: 600 });

export const PARTS = Object.freeze({
  plank: {
    id: 'plank',
    name: 'Fluxbalken',
    short: 'Brücke oder Rampe',
    icon: '╱',
    color: '#ffbd5a',
    defaultAngle: 0,
    length: 170,
    thickness: 13,
    cost: 1
  },
  fan: {
    id: 'fan',
    name: 'Ionenfächer',
    short: 'Schiebt den Kern',
    icon: '✣',
    color: '#67e9f0',
    defaultAngle: 0,
    radius: 25,
    cost: 1
  },
  spring: {
    id: 'spring',
    name: 'Federpad',
    short: 'Katapultiert gerichtet',
    icon: 'ϟ',
    color: '#ff7f6e',
    defaultAngle: 0,
    length: 92,
    thickness: 18,
    cost: 1
  },
  magnet: {
    id: 'magnet',
    name: 'Polmagnet',
    short: 'Zieht an, stößt gerichtet aus',
    icon: '∩',
    color: '#a78bfa',
    defaultAngle: 0,
    radius: 28,
    cost: 1
  },
  bumper: {
    id: 'bumper',
    name: 'Impulsbumper',
    short: 'Schleudert in Pfeilrichtung',
    icon: '◉',
    color: '#8cf58d',
    defaultAngle: -45,
    radius: 30,
    cost: 1
  }
});

const segment = (x1, y1, x2, y2, extra = {}) => ({ x1, y1, x2, y2, ...extra });
const hazard = (x, y, w, h, extra = {}) => ({ x, y, w, h, ...extra });

export const LEVELS = [
  {
    id: 'first-spark',
    kind: 'campaign',
    number: 1,
    name: 'Der erste Funke',
    subtitle: 'Schließe den unterbrochenen Weg',
    brief: 'Drei Balken, ein tiefer Schacht: Baue die Rampe weiter und führe den Fluxkern in die goldene Zielbuchse.',
    par: 3,
    timePar: 10,
    spawn: { x: 92, y: 106, vx: 20, vy: 0, metal: false },
    goal: { x: 836, y: 439, radius: 39 },
    inventory: { plank: 3 },
    terrain: [
      segment(36, 164, 232, 226),
      segment(699, 399, 930, 493),
      segment(930, 493, 950, 493)
    ],
    hazards: [hazard(18, 555, 924, 38)],
    switches: [],
    gates: [],
    fixed: [],
    hint: [
      { type: 'plank', x: 308, y: 252, angle: 15 },
      { type: 'plank', x: 464, y: 312, angle: 15 },
      { type: 'plank', x: 620, y: 368, angle: 15 }
    ],
    coach: [
      'Wähle rechts einen Fluxbalken.',
      'Platziere ihn im Feld und drehe ihn mit Q oder E.',
      'Sind alle Lücken geschlossen? Starte die Maschine.'
    ],
    accent: '#43e6d0'
  },
  {
    id: 'air-bridge',
    kind: 'campaign',
    number: 2,
    name: 'Luftbrücke',
    subtitle: 'Gib der Schwerkraft Gegenwind',
    brief: 'Überbrücke den Wartungsschacht. Ein Ionenfächer hält den Kern auf Kurs, solange sein Kraftkegel ihn erreicht.',
    par: 4,
    timePar: 9,
    spawn: { x: 95, y: 254, vx: 0, vy: 0, metal: false },
    goal: { x: 842, y: 275, radius: 40 },
    inventory: { plank: 3, fan: 1 },
    terrain: [
      segment(35, 310, 248, 310),
      segment(708, 310, 930, 310),
      segment(35, 310, 35, 430),
      segment(930, 310, 930, 430)
    ],
    hazards: [hazard(220, 535, 520, 58)],
    switches: [],
    gates: [],
    fixed: [],
    hint: [
      { type: 'fan', x: 104, y: 268, angle: 0 },
      { type: 'plank', x: 328, y: 308, angle: 0 },
      { type: 'plank', x: 500, y: 308, angle: 0 },
      { type: 'plank', x: 624, y: 308, angle: 0 }
    ],
    accent: '#67e9f0'
  },
  {
    id: 'spring-circuit',
    kind: 'campaign',
    number: 3,
    name: 'Sprungschaltung',
    subtitle: 'Höhengewinn auf Knopfdruck',
    brief: 'Leite den Kern zum Federpad. Seine leuchtende Pfeilspitze zeigt, wohin der nächste Impuls führt.',
    par: 3,
    timePar: 8,
    spawn: { x: 86, y: 102, vx: 15, vy: 0, metal: false },
    goal: { x: 822, y: 218, radius: 43 },
    inventory: { plank: 2, spring: 1 },
    terrain: [
      segment(34, 158, 254, 276),
      segment(850, 266, 936, 266),
      segment(936, 266, 936, 390)
    ],
    hazards: [hazard(22, 555, 916, 38)],
    switches: [],
    gates: [],
    fixed: [],
    hint: [
      { type: 'plank', x: 332, y: 316, angle: 30 },
      { type: 'plank', x: 480, y: 404, angle: 30 },
      { type: 'spring', x: 564, y: 468, angle: 45 }
    ],
    accent: '#ff7f6e'
  },
  {
    id: 'magnetic-lock',
    kind: 'campaign',
    number: 4,
    name: 'Magnetisches Schloss',
    subtitle: 'Ein Umweg öffnet das Tor',
    brief: 'Der metallische Kern muss über die Relaisplatte rollen. Das Feld zieht ihn an; der kleine Pfeil zeigt die Ausstoßrichtung.',
    par: 3,
    timePar: 11,
    spawn: { x: 91, y: 105, vx: 20, vy: 0, metal: true },
    goal: { x: 865, y: 457, radius: 39 },
    inventory: { plank: 2, magnet: 1 },
    terrain: [
      segment(35, 161, 250, 269),
      segment(661, 405, 934, 510),
      segment(934, 510, 950, 510)
    ],
    hazards: [hazard(22, 556, 916, 37)],
    switches: [
      { id: 'relay-a', x: 710, y: 421, width: 76, channel: 'amber' }
    ],
    gates: [
      { id: 'gate-a', x: 785, y: 365, width: 18, height: 145, channel: 'amber' }
    ],
    fixed: [],
    hint: [
      { type: 'plank', x: 328, y: 296, angle: 15 },
      { type: 'magnet', x: 472, y: 260, angle: 0 },
      { type: 'plank', x: 584, y: 364, angle: 30 }
    ],
    accent: '#a78bfa'
  },
  {
    id: 'double-echo',
    kind: 'campaign',
    number: 5,
    name: 'Doppeltes Echo',
    subtitle: 'Zwei Impulse, ein sauberer Bogen',
    brief: 'Bumper geben dem Kern eine feste neue Richtung. Richte beide Pfeile so aus, dass aus dem Fall eine doppelte Flugbahn wird.',
    par: 3,
    timePar: 8,
    spawn: { x: 86, y: 92, vx: 18, vy: 0, metal: false },
    goal: { x: 855, y: 320, radius: 43 },
    inventory: { plank: 1, bumper: 2 },
    terrain: [
      segment(34, 147, 284, 324),
      segment(780, 357, 934, 357),
      segment(934, 357, 934, 480)
    ],
    hazards: [hazard(22, 555, 916, 38)],
    switches: [],
    gates: [],
    fixed: [],
    hint: [
      { type: 'plank', x: 360, y: 348, angle: 15 },
      { type: 'bumper', x: 468, y: 392, angle: -45 },
      { type: 'bumper', x: 688, y: 216, angle: 30 }
    ],
    accent: '#8cf58d'
  },
  {
    id: 'grand-flux',
    kind: 'campaign',
    number: 6,
    name: 'Das große Fluxwerk',
    subtitle: 'Alle Systeme in einer Kettenreaktion',
    brief: 'Gebläse, Rampe, Feder, Magnet und Bumper: Verkette alle fünf Systeme, aktiviere das Relais und schicke den Kern durchs letzte Tor.',
    par: 5,
    timePar: 13,
    spawn: { x: 86, y: 272, vx: 0, vy: 0, metal: true },
    goal: { x: 860, y: 279, radius: 42 },
    inventory: { plank: 1, fan: 1, spring: 1, magnet: 1, bumper: 1 },
    terrain: [
      segment(34, 322, 228, 322),
      segment(734, 322, 936, 322),
      segment(34, 322, 34, 448),
      segment(936, 322, 936, 448)
    ],
    hazards: [hazard(210, 548, 544, 45)],
    switches: [
      { id: 'relay-final', x: 620, y: 190, width: 74, channel: 'cyan' }
    ],
    gates: [
      { id: 'gate-final', x: 765, y: 169, width: 18, height: 153, channel: 'cyan' }
    ],
    fixed: [],
    hint: [
      { type: 'fan', x: 104, y: 276, angle: 0 },
      { type: 'plank', x: 308, y: 348, angle: 15 },
      { type: 'spring', x: 412, y: 380, angle: 45 },
      { type: 'magnet', x: 580, y: 144, angle: 0 },
      { type: 'bumper', x: 688, y: 204, angle: 30 }
    ],
    accent: '#43e6d0'
  },
  {
    id: 'open-lab',
    kind: 'sandbox',
    number: 7,
    name: 'Freies Labor',
    subtitle: 'Keine Wertung. Keine Grenzen. Nur Physik.',
    brief: 'Experimentiere mit einem vollen Magazin. Die Zielbuchse bleibt aktiv, aber hier geht es um deine schönste, seltsamste Maschine.',
    par: null,
    timePar: null,
    spawn: { x: 88, y: 120, vx: 10, vy: 0, metal: true },
    goal: { x: 862, y: 450, radius: 42 },
    inventory: { plank: 8, fan: 6, spring: 6, magnet: 6, bumper: 6 },
    terrain: [
      segment(34, 180, 220, 250),
      segment(740, 492, 934, 492),
      segment(410, 460, 570, 460, { kind: 'conveyor', speed: 115 })
    ],
    hazards: [],
    switches: [],
    gates: [],
    fixed: [
      { type: 'bumper', x: 700, y: 390, angle: 18, locked: true }
    ],
    hint: [],
    accent: '#ffb84d'
  }
];

export function inventoryFor(level) {
  return Object.fromEntries(Object.keys(PARTS).map((key) => [key, level.inventory[key] || 0]));
}
