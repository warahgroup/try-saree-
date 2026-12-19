# Saree Try-On (test app)

One photo of a customer standing beside a saree she holds open becomes three checked pictures of her wearing it, in a South Indian drape: front, back and side.

- Phone web app (works in the phone's browser; can be added to the home screen).
- Two outlines on the camera: a box for the saree (half the saree is enough: some pallu, some body, the border) and a body outline. When both are right and she is still, they turn green, a 3-2-1 count runs and the photo is taken by itself. Retake is always there.
- 8 South Indian drapes: Nivi, Madisar (Iyengar), Madisar (Iyer), Pin Kosuvam, Saurashtra Katt, Coorg, Gobbe Seere, Kerala set saree.
- Blouse colour: suggestions read from her saree, or any colour. The saree's colour never changes.
- Every picture is checked by a second model before she sees it. A picture with any cleavage or bare skin, added jewellery, a changed face or wrong hands is thrown away and made again, up to 3 tries.
- Before/after slider, side-by-side compare of up to 3 looks, share to WhatsApp through the phone's share button, English or Tamil.
- Demo mode: with no API key the whole flow runs with drawn pictures and costs nothing.

## Run it on Vercel (what Raghul does)

1. **Google AI Studio** (aistudio.google.com): sign in, create an API key, and turn on billing for its project. The picture model has no free tier.
2. **Vercel** (vercel.com): sign in with GitHub, click **Add New > Project**, import the `try-saree-` repo, and click **Deploy**. No build settings are needed.
3. In the Vercel project, open **Settings > Environment Variables** and add:
   - `GEMINI_API_KEY` = the key from step 1 (this switches demo mode off)
   - optional `IMAGE_MODEL` (default `gemini-nano-banana-2.1`), `CHECK_MODEL` (default `gemini-3.1-flash-lite`), `IMAGE_SIZE` (`1K`, `2K` or `4K`; default `1K`)
4. Open **Deployments**, click the three dots on the latest one, and choose **Redeploy** so the key is picked up.
5. Open the site on the phone. The camera needs HTTPS, which Vercel gives.

The model ids are settings, so a more advanced model (for example Nano Banana Pro) can be switched in later without code changes. If Google names the model differently in AI Studio, put that exact id in `IMAGE_MODEL`.

## Cost (Google's list prices, December 19, 2026)

About $0.04 per picture (Nano Banana 2.1 at 1K: $0.0336 plus input) and well under $0.01 per check. A full try-on (front, back, side) is about $0.13, or $0.15 to $0.20 when some pictures are made twice. Thinking is billed too, so the first real runs confirm the exact figure.

## Reference library (do this once the key works)

`node scripts/make-references.mjs` makes 96 drape reference pictures (8 drapes x 4 builds x 3 views, invented women in a plain cream saree) into `public/refs/`, for about $3.25. Check every picture, delete wrong ones, commit the rest. Without references the app still works from the written drape descriptions.

## First test with the key (about $2 to $3)

1. Two sarees (one plain silk with a gold border, one busy print). Nivi front view 5 times each.
2. Back and side for the best front.
3. Madisar and Coorg, the drapes most different from Nivi.
4. Note any picture the safety filter refuses.

## Run it on a computer

`npm run dev` (Node 20+), then open http://localhost:3000. With no `.env` it runs in demo mode. Add `?sample=1` to the address to use a drawn sample photo instead of the camera. `npm test` runs the tests.

## Privacy and safety

- Photos are not stored by the app. They go to the Vercel function and on to Google's API to make the pictures.
- The API key stays on the server. The API only answers requests from the app's own page.
- Anyone with the link can use the app and spend from the Google account, so keep the link to the shop and set a budget alert in Google Cloud billing.

## Files

- `public/` the phone app (`camera.js` outlines and auto-snap, `app.js` screens, `i18n.js` English and Tamil)
- `api/` Vercel functions: `config`, `read` (saree colours and blouse suggestions), `generate` (one picture), `check` (the checker)
- `lib/` drapes, prompts, Gemini client, demo pictures
- `scripts/make-references.mjs` the reference library
