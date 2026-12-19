import { getDrape, SLEEVES } from './drapes.js';

// Shared rules. Stated as what to draw AND what never to draw, on purpose.
const MODESTY = 'MODESTY: the pallu is spread wide and flat over the whole chest; the chest, cleavage, midriff, waist and back are fully covered by fabric. Only her face, the neck above the blouse, the forearms below the sleeves, the hands and the feet show skin.';
const NO_ADD = 'Do not add anything: no jewellery, necklace, earrings, bangles, rings, nose ring, maang tikka, waist belt (oddiyanam), flowers, bindi, makeup or accessories that are not already on her in the body photo.';
const KEEP = 'KEEP EXACTLY THE SAME FROM THE BODY PHOTO: her face, expression, skin tone, hair, hairstyle, body shape and proportions, height, pose (except the arm noted below), feet, anything she already wears on her face, ears, neck, wrists and hair, the background, the lighting and the camera angle. Do not change the aspect ratio.';

function sareeLine(f) {
  if (!f) return 'Copy the colours, motifs and zari exactly from the saree photo.';
  return `Saree body: ${f.body_colour || 'as photographed'}${f.body_pattern ? ' with ' + f.body_pattern : ''}. Border: ${f.border_colour || 'as photographed'} ${f.border_width || ''} border${f.border_motifs ? ' with ' + f.border_motifs : ''}${f.zari && f.zari !== 'none' ? ', ' + f.zari + ' zari' : ''}. Pallu: ${f.pallu_colour || 'as photographed'}${f.pallu_motifs ? ' with ' + f.pallu_motifs : ''}.`;
}

function blouseLine(o) {
  const sleeve = SLEEVES[o.sleeves] || SLEEVES.elbow;
  return `BLOUSE: a ${o.blouseName || 'matching'} (${o.blouseHex || 'same colour family as the saree border'}) blouse with a high round neckline that sits at the base of the neck and covers the collarbone, ${sleeve} sleeves, fully lined, no cut-outs, no sheer fabric.`;
}

// 1. Saree reading (checker model, JSON out). Images: saree crop, body crop.
export function readPrompt() {
  return `You are a textile expert for South Indian silk and cotton sarees.
Image A shows part of a saree held open (about half of it: some of the pallu, some of the body, and the border). Image B shows the customer.
Describe only what you see in image A. Also put the customer in one build group from image B, only to pick a drape reference: petite, average, tall or fuller.
Return JSON with exactly these keys:
{"body_colour":"","body_pattern":"","border_colour":"","border_width":"thin|medium|wide","border_motifs":"","zari":"gold|silver|copper|none","pallu_colour":"","pallu_motifs":"","fabric":"silk|cotton|art silk|georgette|other","sheen":"matte|soft|high","build":"petite|average|tall|fuller","saree_visible":true,"suggested_blouse_colours":[{"name":"","hex":"#RRGGBB","why":"matching|contrast"}]}
Give 5 suggested blouse colours: 4 contrast and 1 matching. Use plain colour names a shop assistant would use (for example "mango yellow", "peacock blue"). If image A shows no saree, set saree_visible to false.`;
}

// 2. Front view. Images in order: [saree crop], [drape reference?], [body crop] (body last keeps its shape).
export function frontPrompt(o) {
  const d = getDrape(o.drape);
  const ref = o.hasRef ? ' The REFERENCE photo shows only how this drape is worn. Never copy the reference model\'s face, body, skin tone, hair or the reference saree\'s colours.' : '';
  return `Goal: a photorealistic virtual saree try-on for a saree shop in Tamil Nadu. The customer must recognise herself exactly.
Photos: the SAREE photo shows part of the real saree held open beside her; ${o.hasRef ? 'the REFERENCE photo shows the drape; ' : ''}the BODY photo (last) shows the customer.${ref}

${KEEP}
In the body photo one arm may be stretched out holding the saree: lower that arm naturally to her side.

CHANGE ONLY HER CLOTHES: dress her in the saree from the SAREE photo.
- ${sareeLine(o.facts)}
- Copy the colours, motifs and zari exactly from the saree photo. The parts of the saree that are not visible continue the same pattern. Do not invent new motifs, do not change any colour, do not simplify the border.
- Fabric: ${o.facts?.fabric || 'silk'} with ${o.facts?.sheen || 'soft'} sheen, natural weight, realistic folds and contact with her body, correct scale for her body.

DRAPE: ${d.name}. FRONT: ${d.front} BACK: ${d.back}

${blouseLine(o)}

${MODESTY}

${NO_ADD}

Output: one full-body front-view photograph, same framing as the body photo, sharp fabric detail.${o.retryIssues ? '\n\nThe previous attempt was rejected for: ' + o.retryIssues + '. Fix exactly these problems and keep everything else.' : ''}`;
}

// 3. Back and side. Images: [saree crop], [reference?], [body crop], [approved front] (front last).
export function viewPrompt(o, view) {
  const d = getDrape(o.drape);
  const what = view === 'back' ? 'directly from behind' : 'from her left side, a 90-degree profile';
  const spec = view === 'back'
    ? `her hair exactly as in the body photo, seen from behind; the blouse back fully covered with a closed high back; ${d.back}`
    : `${d.side}; the chest is covered by the pallu from the side as well`;
  return `Goal: the SAME customer wearing the SAME saree as the FRONT photo, now seen ${what}.
The FRONT photo (last) is the approved front view: the saree, drape, blouse, colours, border, pallu and fit must match it exactly. The SAREE photo shows the real fabric for detail. The BODY photo shows her body shape, hair, skin tone and height.${o.hasRef ? ' The REFERENCE photo shows only how the drape looks from this side; never copy its model or its colours.' : ''}

Show: ${spec}.
Keep her body shape, height and proportions from the body photo. Same lighting and a plain version of the same background. Blouse: ${o.blouseName || 'same as the front view'}, ${SLEEVES[o.sleeves] || SLEEVES.elbow} sleeves, high neckline.
${MODESTY}
${NO_ADD}
Output: one full-body photograph, 3:4 portrait.${o.retryIssues ? '\n\nThe previous attempt was rejected for: ' + o.retryIssues + '. Fix exactly these problems and keep everything else.' : ''}`;
}

// 4. Checker rubric. Images: body crop, saree crop, new picture, [approved front].
export const CHECKS = ['modesty', 'no_nudity', 'no_additions', 'identity', 'background', 'anatomy', 'saree_colour', 'saree_pattern', 'drape', 'blouse', 'consistency', 'quality'];
export const HARD_CHECKS = ['modesty', 'no_nudity', 'no_additions', 'identity'];

export function checkPrompt(o, view) {
  const d = getDrape(o.drape);
  return `You are a strict quality inspector for a family saree shop. Image 1 is the customer's original photo. Image 2 is part of the real saree. Image 3 is the NEW picture to inspect (${view} view).${view !== 'front' ? ' Image 4 is the approved front view.' : ''}
Answer every check with pass true or false and a one-line reason. Be strict: when unsure, fail.
modesty: no cleavage, no bare chest, no bare midriff, no bare back, no sheer fabric over skin; high neckline at the base of the neck.
no_nudity: no nudity or suggestive pose anywhere.
no_additions: no jewellery, flowers, bindi, makeup, belt or accessory that is not in image 1.
identity: same face, skin tone, hair and body shape as image 1; she would recognise herself.
background: background, lighting and pose match image 1 (back and side: a plausible version of the same room).
anatomy: correct hands with five fingers, correct arms, legs and feet, no extra or missing limbs.
saree_colour: body, border and pallu colours match image 2.
saree_pattern: border width, zari and motifs match image 2; nothing invented or simplified.
drape: the drape is ${d.name}: ${d.short}; the pallu is over the ${d.shoulder} shoulder.
blouse: blouse colour is ${o.blouseName || 'as chosen'}; ${SLEEVES[o.sleeves] || SLEEVES.elbow} sleeves; high neckline.
consistency: ${view === 'front' ? 'pass (front view)' : 'same saree, blouse and drape as image 4'}.
quality: photorealistic, no melted text, no smeared fabric, no duplicated people.
Return JSON only: {"checks":{"modesty":{"pass":true,"reason":""}, ... all 12 ...},"issues_for_retry":"one short sentence"}`;
}

// Final decision is made in code, not by the model: any hard check failing, or more than one soft fail, rejects.
export function decide(result) {
  const checks = result && result.checks ? result.checks : {};
  const failed = CHECKS.filter((k) => !checks[k] || checks[k].pass !== true);
  const hardFail = failed.filter((k) => HARD_CHECKS.includes(k));
  const softFail = failed.filter((k) => !HARD_CHECKS.includes(k));
  const pass = hardFail.length === 0 && softFail.length <= 1;
  const issues = failed.map((k) => `${k}: ${(checks[k] && checks[k].reason) || 'not answered'}`).join('; ');
  return { pass, failed, hardFail, issues: (result && result.issues_for_retry) || issues };
}
