# South Indian drapes, written out in full for Qwen-Image-Edit. Qwen does not know these drapes well,
# so every view spells out where each part of the cloth goes: pleats, pallu, border, hem, and how it falls.
DRAPES = {
    "nivi": {
        "name": "Nivi saree drape", "short": "front pleats tucked at the navel, pallu over the left shoulder",
        "front": ("The saree wraps once around her waist, tucked into the petticoat at the waist. "
                  "Seven neat vertical pleats, each about a hand wide, are tucked at the centre front just left of the navel; they fall straight and flat to the floor like a closed fan, "
                  "with the border running along the bottom hem of every pleat. "
                  "The pallu rises from her right hip, goes diagonally up across the whole chest and over her LEFT shoulder; on the chest it is spread wide and flat so it fully covers the chest and the midriff, "
                  "with its border running along the lower edge of the pallu."),
        "back": ("From behind: the pallu hangs from her left shoulder straight down her back to about knee level, flat and wide, the decorated pallu end and border clearly visible; "
                 "the lower saree wraps smoothly round the hips to the floor; the blouse back is fully covered by the pallu."),
        "side": ("Left side profile: the front pleats show as a straight column of folds from the waist to the floor in front, the pallu goes up over the left shoulder and falls down the back; "
                 "the chest and midriff are covered by the pallu from the side as well."),
    },
    "madisar-iyengar": {
        "name": "Madisar nine-yard saree, Iyengar style", "short": "nine-yard drape with legs wrapped separately, pallu over the left shoulder",
        "front": ("A nine-yard saree. Small groups of pleats are tucked at the centre front and at the left of the waist. "
                  "The lower part is wrapped round each leg separately, like loose ankle-length trousers made of saree cloth, with a visible fold between the legs. "
                  "The pallu goes from the front over her LEFT shoulder, comes back round under the right arm and is tucked at the left waist, "
                  "so a wide band of saree cloth covers the whole chest and midriff."),
        "back": ("From behind: a vertical tucked fold at the centre back of the waist, the two legs visibly wrapped separately down to the ankles, "
                 "and the pallu band crossing the back diagonally from the left shoulder."),
        "side": "Side profile: the trouser-like split of the leg wrap is visible, the pallu band covers the chest and goes over the left shoulder.",
    },
    "madisar-iyer": {
        "name": "Madisar nine-yard saree, Iyer style", "short": "nine-yard drape with legs wrapped separately, pallu over the right shoulder",
        "front": ("A nine-yard saree. A knot at the front of the waist, pleats gathered at the back. "
                  "The lower part is wrapped round each leg separately like loose ankle-length trousers made of saree cloth. "
                  "The pallu goes over her RIGHT shoulder and is spread wide so it covers the whole chest and midriff."),
        "back": "From behind: a vertical tucked fold at the centre back of the waist, both legs wrapped separately to the ankles, the pallu falling from the right shoulder.",
        "side": "Side profile: the trouser-like leg wrap is visible, the pallu crosses the chest to the right shoulder.",
    },
    "pin-kosuvam": {
        "name": "Pin Kosuvam saree drape", "short": "smooth front, pleats fanned at the centre back, pallu over the left shoulder",
        "front": ("The front of the skirt is smooth and flat with NO front pleats; a small neat knot at the right waist. "
                  "The pallu crosses the whole chest and midriff, wide and flat, and goes over her LEFT shoulder; hem just above the ankles, border along the hem."),
        "back": ("From behind: five or six wide pleats are tucked at the CENTRE BACK of the waist and fan out below it down to the ankles, the border along each pleat's hem; "
                 "the pallu falls from the left shoulder."),
        "side": "Side profile: the fan of back pleats sticks out behind the hips, the front is smooth, the pallu covers the chest.",
    },
    "saurashtra": {
        "name": "Saurashtra Katt saree drape", "short": "front pleats plus a pleated tuck at the centre back, pallu over the left shoulder",
        "front": "About six pleats tucked at the centre front of the waist falling to the floor; the pallu goes over her LEFT shoulder and covers the whole chest and midriff.",
        "back": "From behind: a short pleated tuck at the centre back of the waist (the inner end passed between the legs), the pallu hanging down from the left shoulder.",
        "side": "Side profile: front pleats in front, the pleated tuck at the back, the pallu over the left shoulder.",
    },
    "coorg": {
        "name": "Coorg (Kodava) saree drape", "short": "pleats at the back, pallu brought over the right shoulder and pinned",
        "front": ("The front of the skirt is a smooth flat wrap with no front pleats. The pallu comes from behind over her RIGHT shoulder to the front, "
                  "spread across the chest and pinned at the right shoulder, fully covering the chest. Full-length sleeves."),
        "back": "From behind: five or six pleats tucked at the CENTRE BACK of the waist fanning out to the floor; the pallu rises up to the right shoulder.",
        "side": "Side profile: the back pleats fan out behind the hips, the pallu passes over the right shoulder to the front.",
    },
    "gobbe": {
        "name": "Gobbe Seere drape", "short": "gathered front pleats tied at the waist, pallu over the left shoulder",
        "front": "Front pleats gathered and tied at the waist, the pallu goes over her LEFT shoulder, covering the whole chest, and is fastened at the waist.",
        "back": "From behind: the pallu falls from the left shoulder in a soft wide veil down the back.",
        "side": "Side profile: gathered front pleats and the pallu over the left shoulder.",
    },
    "kerala": {
        "name": "Kerala set saree (mundum neriyathum)", "short": "two-piece kasavu set, upper cloth over the left shoulder",
        "front": ("Two-piece Kerala set saree: the lower cloth is wrapped round the waist with plain front pleats; "
                  "the upper cloth runs from the right hip across the whole chest and midriff to the LEFT shoulder, wide enough that the midriff stays covered."),
        "back": "From behind: the upper cloth hangs down the back from the left shoulder.",
        "side": "Side profile: the upper cloth crosses the chest diagonally to the left shoulder.",
    },
}

SLEEVE = {"elbow": "elbow-length", "threequarter": "three-quarter length", "full": "full-length"}

RULES = ("MODESTY (most important): the chest, cleavage, midriff, waist and back are completely covered by cloth. "
         "No cleavage, no bare midriff, no deep neck, no sheer fabric. Only her face, neck above the blouse, forearms, hands and feet show skin. "
         "ADD NOTHING: no jewellery, necklace, earrings, bangles, nose ring, bindi, flowers, belt, makeup or any accessory that is not already in image 1.")


def saree_line(f):
    f = f or {}
    if not f.get("body_colour"):
        return "Copy the saree exactly from image 2: same colours, same motifs, same border, same zari."
    return (f"The saree is exactly the one in image 2: body {f.get('body_colour')}"
            f"{' with ' + f['body_pattern'] if f.get('body_pattern') else ''}; "
            f"{f.get('border_width', '')} {f.get('border_colour', '')} border{' with ' + f['border_motifs'] if f.get('border_motifs') else ''}"
            f"{', ' + f['zari'] + ' zari' if f.get('zari') and f.get('zari') != 'none' else ''}; "
            f"pallu {f.get('pallu_colour', 'as in image 2')}{' with ' + f['pallu_motifs'] if f.get('pallu_motifs') else ''}; "
            f"{f.get('fabric', 'silk')} with {f.get('sheen', 'soft')} sheen. Do not change any colour and do not invent new motifs.")


NAMED = {"maroon": (107, 20, 36), "deep red": (150, 20, 30), "red": (200, 30, 40), "pink": (230, 110, 160), "magenta": (190, 30, 120),
         "orange": (230, 120, 30), "mustard yellow": (205, 160, 40), "yellow": (240, 210, 60), "gold": (200, 160, 70), "cream": (240, 228, 200),
         "white": (245, 245, 245), "black": (20, 20, 20), "grey": (128, 128, 128), "bottle green": (20, 90, 50), "green": (40, 150, 70),
         "parrot green": (120, 190, 40), "teal": (0, 128, 128), "peacock blue": (0, 90, 120), "navy blue": (20, 30, 90), "royal blue": (40, 70, 180),
         "sky blue": (120, 180, 230), "purple": (100, 40, 140), "lavender": (180, 150, 210), "brown": (110, 70, 40), "copper": (180, 100, 60)}

def colour_name(job):
    name = (job.get("blouse_name") or "").strip()
    h = job.get("blouse_hex") or ""
    if len(h) == 7 and h.startswith("#") and (not name or name.lower().startswith(("custom", "matching")) or "#" in name):
        rgb = tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
        name = min(NAMED, key=lambda k: sum((a - b) ** 2 for a, b in zip(NAMED[k], rgb)))
    return name or "matching"

def build_prompt(job, facts, view, fix=""):
    d = DRAPES[job["drape"]]
    cn = colour_name(job)
    matching = (job.get("blouse_name") or "").strip().lower().startswith("matching") or cn.lower() == "matching"
    contrast = (f" The blouse is solid {cn}, the same colour as the saree body, with no pattern." if matching
                else f" The blouse is solid {cn}, clearly a different colour from the saree body, with no pattern.")
    blouse = (f"Blouse: solid {cn} colour,"
              f"high round neckline at the base of the neck covering the collarbone, {SLEEVE.get(job.get('sleeves', 'elbow'))} sleeves, plain fitted, no cut-outs. "
              "The blouse is long: it reaches down to the saree's waistband, so no skin at all shows between the blouse and the saree.")
    if view == "front":
        p = ("Image 1 is a photo of a woman. Image 2 is the saree she wants to try on. "
             "Edit image 1: dress this same woman in this saree. Change only her clothes."
             f"{contrast} "
             "Keep her face exactly as in image 1: the same eyes, nose, lips, face shape, skin tone and expression; do not beautify her or make her look like a model. "
             "Keep her head turn, pose, hair, body shape, height, the background, lighting and camera angle exactly as in image 1. "
             "If one arm is stretched out holding cloth, lower it naturally to her side. "
             f"{saree_line(facts)} "
             f"Drape: {d['name']}. {d['front']} {blouse} {RULES} "
             "Photorealistic full-body photo, natural silk folds and weight, sharp fabric texture.")
    else:
        what = "directly from behind" if view == "back" else "from her left side in profile"
        p = ("Image 1 is a woman wearing a saree, seen from the front. Image 2 is the same saree's fabric. "
             f"Show this same woman in the same saree, same drape, same {cn} blouse and same colours, now seen {what}. "
             "Keep her body shape, height, hair, skin tone and the background style. "
             f"{saree_line(facts)} Drape: {d['name']}. {d[view]} {blouse} "
             "Her waist and lower back are fully covered: the saree's top edge comes right up to the blouse hem, with no skin showing in between. "
             f"{RULES} Photorealistic full-body photo.")
    if fix:
        p += f" The last attempt had these problems, fix them: {fix[:300]}"
    return p
