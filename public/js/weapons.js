const WEAPONS = {
  // Tabancalar
  classic:  { n: 'Classic',  price: 0,    cat: 'Tabancalar', dmg: 26, rate: .17, mag: 12, res: 36, auto: false, spread: .012, rec: .012, spd: 1,    pellets: 1 },
  shorty:   { n: 'Shorty',   price: 300,  cat: 'Tabancalar', dmg: 12, rate: .75, mag: 2,  res: 6,  auto: false, spread: .06,  rec: .05,  spd: 1,    pellets: 12, falloff: 8 },
  frenzy:   { n: 'Frenzy',   price: 450,  cat: 'Tabancalar', dmg: 26, rate: .11, mag: 13, res: 39, auto: true,  spread: .02,  rec: .015, spd: 1,    pellets: 1 },
  ghost:    { n: 'Ghost',    price: 500,  cat: 'Tabancalar', dmg: 30, rate: .2,  mag: 15, res: 45, auto: false, spread: .008, rec: .01,  spd: 1,    pellets: 1, silenced: true },
  sheriff:  { n: 'Sheriff',  price: 800,  cat: 'Tabancalar', dmg: 55, rate: .4,  mag: 6,  res: 24, auto: false, spread: .01,  rec: .04,  spd: 1,    pellets: 1 },
  // SMG
  stinger:  { n: 'Stinger',  price: 1100, cat: 'SMG', dmg: 27, rate: .07, mag: 20, res: 60, auto: true,  spread: .02,  rec: .012, spd: .98, pellets: 1 },
  spectre:  { n: 'Spectre',  price: 1600, cat: 'SMG', dmg: 26, rate: .075,mag: 30, res: 90, auto: true,  spread: .014, rec: .008, spd: .98, pellets: 1 },
  // Pompalı
  bucky:    { n: 'Bucky',    price: 850,  cat: 'Pompalı', dmg: 20, rate: .7,  mag: 5,  res: 15, auto: false, spread: .05,  rec: .04,  spd: .95, pellets: 15, falloff: 10 },
  judge:    { n: 'Judge',    price: 1850, cat: 'Pompalı', dmg: 15, rate: .2,  mag: 7,  res: 21, auto: true,  spread: .06,  rec: .03,  spd: .95, pellets: 12, falloff: 8 },
  // Tüfekler
  bulldog:  { n: 'Bulldog',  price: 2050, cat: 'Tüfekler', dmg: 36, rate: .1,  mag: 24, res: 72, auto: true,  spread: .012, rec: .018, spd: .95, pellets: 1 },
  guardian: { n: 'Guardian', price: 2250, cat: 'Tüfekler', dmg: 65, rate: .35, mag: 12, res: 36, auto: false, spread: .005, rec: .03,  spd: .95, pellets: 1 },
  phantom:  { n: 'Phantom',  price: 2900, cat: 'Tüfekler', dmg: 39, rate: .09, mag: 30, res: 90, auto: true,  spread: .009, rec: .015, spd: .95, pellets: 1, silenced: true },
  vandal:   { n: 'Vandal',   price: 2900, cat: 'Tüfekler', dmg: 40, rate: .1,  mag: 25, res: 75, auto: true,  spread: .01,  rec: .02,  spd: .95, pellets: 1 },
  // Sniper
  marshal:  { n: 'Marshal',  price: 950,  cat: 'Keskin Nişancı', dmg: 101, rate: .5,  mag: 5,  res: 15, auto: false, spread: .004, rec: .04, spd: .9,  scope: true, pellets: 1 },
  outlaw:   { n: 'Outlaw',   price: 2400, cat: 'Keskin Nişancı', dmg: 130, rate: .35, mag: 2,  res: 8,  auto: false, spread: .003, rec: .05, spd: .9,  scope: true, pellets: 1 },
  operator: { n: 'Operator', price: 4700, cat: 'Keskin Nişancı', dmg: 150, rate: 1.2, mag: 5,  res: 15, auto: false, spread: .002, rec: .05, spd: .85, scope: true, pellets: 1 },
  // MG
  ares:     { n: 'Ares',     price: 1600, cat: 'Ağır Makineli', dmg: 30, rate: .1,  mag: 50, res: 100, auto: true, spread: .018, rec: .01, spd: .9, pellets: 1 },
  odin:     { n: 'Odin',     price: 3200, cat: 'Ağır Makineli', dmg: 38, rate: .08, mag: 100,res: 200, auto: true, spread: .02,  rec: .012, spd: .9, pellets: 1 },
  // Melee
  knife:    { n: 'Bıçak',    price: 0,    cat: '', dmg: 50, rate: .55, mag: 0, res: 0, auto: false, spread: 0, rec: 0, spd: 1.15, melee: true }
};

const SHIELDS = {
  light: { n: 'Hafif Kalkan (+25)', price: 400, v: 25 },
  heavy: { n: 'Ağır Kalkan (+50)',  price: 1000, v: 50 }
};
