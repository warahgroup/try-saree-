// The 8 South Indian drapes. Each spec is the exact wording sent to the picture model.
// Sources are listed in the research doc. Every drape is drawn with a high-neck blouse and the chest covered.
export const DRAPES = [
  {
    id: 'nivi', name: 'Nivi', ta: 'நிவி', region: 'Andhra · everyday', shoulder: 'left',
    short: 'Front pleats, pallu over the left shoulder',
    front: '6 to 7 neat knife pleats tucked just left of the navel, facing left, falling straight to the floor; the pallu rises from the right hip diagonally across the whole chest and over the LEFT shoulder, pleated and pinned at the shoulder.',
    back: 'the pallu hangs flat from the left shoulder down the back to just above the knee, border visible along its edge; the waist wrap is smooth.',
    side: 'from the right, a smooth wrap over the hip and the pallu crossing the chest; from the left, the front pleats and the pallu falling behind the shoulder.'
  },
  {
    id: 'madisar-iyengar', name: 'Madisar (Iyengar)', ta: 'மடிசார் (ஐயங்கார்)', region: 'Tamil Nadu · 9 yards', shoulder: 'left',
    short: '9 yards, pallu over the left shoulder',
    front: 'nine-yard drape: small groups of up to 3 pleats tucked at the centre front and left of the waist; one end passes between the legs so each leg is wrapped separately like loose trousers, ankle length; the pallu goes front to back over the LEFT shoulder, comes round and is folded and tucked at the left waist, making a band across the chest.',
    back: 'a vertical tucked fold at the centre back of the waist and the two legs visibly wrapped separately; the pallu band crosses the back from the left shoulder.',
    side: 'the leg wrap shows as a trouser-like split; the pallu band crosses the body and goes over the left shoulder.'
  },
  {
    id: 'madisar-iyer', name: 'Madisar (Iyer)', ta: 'மடிசார் (ஐயர்)', region: 'Tamil Nadu · 9 yards', shoulder: 'right',
    short: '9 yards, pallu over the right shoulder',
    front: 'nine-yard drape: pleats at the back of the waist and a knot at the front waist; one end passes between the legs and is tucked at the centre back so each leg is wrapped separately, ankle length; the pallu goes front to back over the RIGHT shoulder and covers the chest.',
    back: 'a vertical tucked fold at the centre back of the waist and the two legs visibly wrapped separately; the pallu falls from the right shoulder.',
    side: 'the leg wrap shows as a trouser-like split; the pallu crosses the chest to the right shoulder.'
  },
  {
    id: 'pin-kosuvam', name: 'Pin Kosuvam', ta: 'பின் கொசுவம்', region: 'Tamil Nadu', shoulder: 'left',
    short: 'Pleats fan out at the back',
    front: 'the front is flat and smooth with a small knot at the right waist; the pallu crosses the whole chest and goes over the LEFT shoulder, its top edge tucked back at the waist; hem just above the ankle.',
    back: 'about 5 or 6 pleats, 8 to 9 cm wide, tucked at the CENTRE BACK of the waist and fanning out below it; the pallu falls from the left shoulder.',
    side: 'the fan of back pleats shows behind the hip; the front stays smooth; the pallu crosses the chest.'
  },
  {
    id: 'saurashtra', name: 'Saurashtra Katt', ta: 'சௌராஷ்டிர கட்டு', region: 'Madurai', shoulder: 'left',
    short: 'Front pleats, tuck at the back',
    front: 'about 6 pleats tucked at the centre front of the waist; the pallu goes front to back over the LEFT shoulder, covering the chest.',
    back: 'the inner end is pleated, passed between the legs and tucked at the centre back of the waist, showing a short pleated tuck; the pallu hangs from the left shoulder.',
    side: 'front pleats in front, the back tuck behind, the pallu over the left shoulder.'
  },
  {
    id: 'coorg', name: 'Coorg (Kodagu)', ta: 'கூர்க்', region: 'Kodagu, Karnataka', shoulder: 'right',
    short: 'Back pleats, pallu over the right shoulder',
    front: 'the front is a smooth wrap; the pallu comes from behind over the RIGHT shoulder to the front and is pinned at the right shoulder, covering the chest; full-sleeve blouse.',
    back: '5 or 6 pleats tucked at the CENTRE BACK of the waist, fanning out below it; the pallu rises to the right shoulder.',
    side: 'the fan of back pleats behind the hip and the pallu over the right shoulder falling to the front.'
  },
  {
    id: 'gobbe', name: 'Gobbe Seere', ta: 'கொப்பே சீரே', region: 'Malenadu, Karnataka', shoulder: 'left',
    short: 'Cross-tied front pleats',
    front: 'nine-yard drape: front pleats gathered and cross-tied at the waist; the pallu goes over the LEFT shoulder, covering the chest, and is fastened at the waist.',
    back: 'the pallu falls from the shoulder into a soft veil down the back.',
    side: 'gathered front pleats and the pallu over the left shoulder.'
  },
  {
    id: 'kerala', name: 'Kerala set saree', ta: 'கேரள செட் சேலை', region: 'Kerala', shoulder: 'left',
    short: 'Two pieces, kasavu border',
    front: 'Kerala set-saree (mundum neriyathum) style with plain front pleats; the upper cloth runs from the right hip across the whole chest and midriff to the LEFT shoulder, wide enough that the midriff stays covered.',
    back: 'the upper cloth hangs from the left shoulder down the back.',
    side: 'the upper cloth crosses the chest diagonally to the left shoulder.'
  }
];
export const DRAPE_IDS = DRAPES.map((d) => d.id);
export const getDrape = (id) => DRAPES.find((d) => d.id === id) || DRAPES[0];
export const VIEWS = ['front', 'back', 'side'];
export const BUILDS = ['petite', 'average', 'tall', 'fuller'];
export const SLEEVES = { elbow: 'elbow-length', threequarter: 'three-quarter length', full: 'full-length' };
