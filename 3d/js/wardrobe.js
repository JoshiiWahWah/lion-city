// Who's who: a body, a face, a hairstyle and an outfit for everyone in the street, picked to look like Singapore.
import { wear, between, code } from './human.js';
import { rand as chance } from './city.js';

let rand = chance; // people in the story roll dice of their own, so they look the same every time
const pick = a => a[Math.floor(rand() * a.length)];
// the bodies in people.bin, men and women alike: 0 a young Chinese Singaporean, 1 older and rounder, 2 Malay, 3 Indian, 4 a stout elder, 5 a thin elder, 6 a European
const FOLK = [[.62, () => [0, 1, rand() * .85]], [.14, () => [2, rand() < .5 ? 0 : 1, rand() * .3]], [.11, () => [3, 2, rand() * .25]], [.05, () => [6, 3, rand() * .25]], [.08, () => [1, 4, .3 + rand() * .4]]];
const TONE = [['#f1c8a5', '#e8b48f', '#e3b08c', '#d9a07a'], ['#eabf9c', '#dba682', '#d9a07a'], ['#c68a62', '#b87a52', '#d09a72'], ['#8a5a3c', '#6e4630', '#a06a46', '#7d5236'], ['#e0ad88', '#cf9a74', '#c08a64'], ['#ddab86', '#c99670'], ['#f0c4a8', '#e9b698']];
const HAIR = ['#100d0d', '#141012', '#1c1612', '#2a1e16', '#3b2a1e'], GREY = ['#8f8b86', '#a8a49e', '#c4c0ba', '#6d6965'];
const TOPS = ['#e9e8e4', '#17171c', '#22305c', '#7d828a', '#aebcd2', '#d8c8ae', '#6e1b26', '#33503f', '#d0b040', '#c06a88', '#4d5f7a', '#f2f0ec', '#26262a', '#5b7f8c', '#94643a', '#8a4a5e'];
const OFFICE = ['#eeeeec', '#c2d0e4', '#a9bcd8', '#e4dcd0', '#dcc4c8', '#2a3450'], BATIK = ['#1d2b50', '#5a1c28', '#1f4a44', '#7a4a1e', '#3a2450'], SCARF = [1, 2, 5, 6, 7, 10, 11, 12, 15];
const DENIM = ['#33456a', '#232d45', '#4a5f86', '#191b22'], CHINO = ['#17171b', '#23283a', '#857454', '#38383c', '#b8ab90', '#4c4a3e'];

// p: a person ({long: a woman, skin, hair, shirt, pants} may be given already, for people in the story). Fills in p.kit
export function dress(p) {
  if (p.shirt) { let h = 7; for (const c of p.shirt + p.pants + p.hair + p.skin) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; rand = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; }; }
  try { return outfit(p); } finally { rand = chance; }
}
function outfit(p) {
  if (p.maid || p.gown) { p.skin = p.skin || pick(TONE[0]); p.hair = p.hair || pick(HAIR); p.kit = { w: true, on: [], mask: wear('body') + (p.gown ? wear(pick(['hairA', 'hairB', 'hairC'])) : 0), who: between(...pick([[0, 1, rand() * .5], [1, 2, rand() * .5], [2, 0, rand() * .5]])), own: rand(), style: 0, accent: 0, bag: 1, shoe: 1, pants: 0, face: .35 + rand() * .4 }; return p; }
  const w = !!p.long, given = !!p.shirt, old = p.old ?? (given && p.hair ? light(p.hair) > .30 && light(p.hair) < .85 && !p.maid && !p.gown : rand() < .20); let r = rand(), f = 0; while (f < FOLK.length - 1 && (r -= FOLK[f][0]) > 0) f++;
  let who = old ? (rand() < .5 ? [4, 5, rand()] : [5, 1, rand() * .4]) : FOLK[f][1]();
  if (p.skin) { const l = light(p.skin); who = old ? (l < .33 ? [3, 5, .4] : who) : l < .33 ? [3, 2, rand() * .2] : l < .52 ? [2, 1, rand() * .3] : who[0] === 2 || who[0] === 3 ? [0, 1, rand() * .7] : who; } else p.skin = pick(TONE[who[0]]);
  if (!p.hair) p.hair = old ? pick(GREY) : pick(HAIR); const malay = who[0] === 2, on = [], hair = ['hairA', 'hairB', 'hairC'][w ? (old ? 1 : (r = rand()) < .42 ? 0 : r < .70 ? 1 : 2) : old && rand() < .55 ? 2 : (r = rand()) < .55 ? 0 : 1];
  let style = 0, pants = 0, accent = Math.floor(rand() * 16), bag = pick([1, 1, 2, 9, 13, 5, 4]), shoe = pick([0, 0, 1, 1, 9, 12, 2, 3]), face = w ? (rand() < .5 ? rand() * .7 : .1) : rand() < .3 ? .2 + rand() * .6 : 0;
  const scarf = w && malay && !given && rand() < .62, office = !scarf && !p.jog && !given && rand() < (old ? .12 : .30);
  if (scarf) { on.push('scarf', 'long', rand() < .7 ? 'longskirt' : 'legs', 'shoes'); p.shirt = pick(BATIK.concat(TOPS.slice(4, 8))); p.pants = on.includes('longskirt') && rand() < .7 ? p.shirt : pick(CHINO); style = rand() < .55 ? 5 : 0; accent = pick(SCARF); }
  else if (p.jog) { on.push(hair === 'hairA' && w ? 'hairC' : hair, 'tee', 'forearm', 'shorts', 'calf', 'shoes'); style = rand() < .5 ? 7 : 4; }
  else if (office) { on.push(hair, 'collar', rand() < .6 ? 'long' : 'tee', w && rand() < .4 ? 'skirt' : 'legs', 'shoes'); p.shirt = pick(OFFICE); p.pants = pick(CHINO.slice(0, 4)); style = 8 + (rand() < .25 ? 6 : 0); shoe = 1; if (rand() < .55) on.push('card'); }
  else { const bare = rand() < (old ? .45 : .40); on.push(hair, w && rand() < .25 && !given ? 'long' : 'tee'); r = rand(); style = r < .34 ? 0 : r < .46 ? 1 : r < .52 ? 2 : r < .78 ? 3 : r < .84 ? 4 : r < .90 ? 5 : 7; if (!w && rand() < .28) { on.push('collar'); style = rand() < .5 ? 7 : style === 3 ? 0 : style; }
    if (given) { style = p.style ?? (style === 5 || style === 2 ? 0 : style); } if (w && rand() < .28 && !given) { on.push(rand() < .7 ? 'skirt' : 'longskirt'); if (rand() < .4) p.pants = p.shirt; } else on.push(bare && !given ? 'shorts' : 'legs'); if (!p.shirt) p.shirt = pick(TOPS); on.push((on.includes('shorts') || old) && rand() < .5 && !on.includes('legs') ? 'slides' : 'shoes'); }
  if (!p.shirt) p.shirt = pick(TOPS); if (!p.pants) p.pants = pick(rand() < .5 ? DENIM : CHINO); if (on.includes('legs') && DENIM.includes(p.pants)) pants = 1; else if (p.jog || (on.includes('shorts') && rand() < .2)) pants = 2; if (on.includes('collar')) accent = pick([0, 1, 2]);
  if (on.includes('tee')) on.push('forearm'); if (on.includes('shorts') || on.includes('skirt')) on.push('calf'); if (on.includes('slides')) on.push('foot'); if (rand() < (old ? .45 : .34)) on.push('glasses');
  if (!w && !old && !office && !given && rand() < .10) { on.splice(on.indexOf(hair), 1, 'cap', 'hairC'); } if (!given && !p.jog && !p.umb) { r = rand(); if (r < .20) on.push('pack'); else if (r < (w ? .55 : .36)) on.push('bag'); }
  p.kit = { w, on, short: on.includes('skirt') || on.includes('longskirt'), mask: wear('body', ...new Set(on)), who: between(...who), own: rand(), style, accent, bag, shoe, pants, face };
  return p;
}
const light = c => { const v = parseInt(c.slice(1), 16); return ((v >> 16) * .3 + (v >> 8 & 255) * .55 + (v & 255) * .15) / 255; };

// writes person p into slot i of a crowd's arrays
export function paintOn(u, i, p) {
  const k = p.kit; code(p.shirt, u.iA.array, i * 4, k.accent + k.bag * 16); code(p.pants, u.iB.array, i * 4, k.shoe + k.pants * 16); code(p.skin, u.iC.array, i * 4, k.face * 255); code(p.hair, u.iD.array, i * 4);
}
