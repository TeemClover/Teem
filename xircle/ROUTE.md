# Route guard — /xircle/

Updated 2026-12-29 (new look on the media team's picture set, see "Seventh release" below). First written 2026-11-24. The owner asked for the root to become the **welcome page for Xircle customers** (and for people still deciding): open with the two-minute overview film, tell the story in the Apple Watch product-page manner, keep the focus on the real Xircle Band and Xircle Scale, and tour the app through the nine one-minute episodes. This replaces the 2026-11-09 real-app landing as the root experience.

## Current journey

**Welcome + overview film → try four app screens → highlights → tonight: Xircle Band → tomorrow morning: Xircle Scale → through the day: the app → nine one-minute episodes → start in 3 steps → order → go deeper.**

The page is told as the visitor's first day. The background moves with it: daylight at the top, dusk into a night scene for the Band, dawn for the Scale, daylight again for the app.

- Root: `/xircle/`; preserve existing case/slash aliases. Active root files are `index.html`, `welcome.js` and `welcome.css`, with assets in `assets/welcome/`. The retired `landing.*`, `media-library.*` and `brand-experience.*` files are not loaded by this page.
- Legacy entries still resolve through `route-contract.js`: `#start` is the three-step setup section and `#routine` sits on the "go deeper" section that links to `/routinex/`.
- `?ep=1`…`?ep=9` (one value only) selects that episode and brings the tour into view. It never starts playback.
- Native scrolling throughout. Three pinned parts read their own scroll progress: the highlights (five cards in the order Band, Scale, Food Scan, Sleep, MaxAge; vertical scroll carries them past one by one, resting on each so its clip plays; the owner asked for this so nobody has to swipe sideways to see them), the three-line manifesto (one short line at a time) and the Band at night. Everything else is ordinary flow with reveal-on-scroll. With reduced motion or without script the highlight cards are stacked and the manifesto lines are shown together. No scroll interception, no motion library, no browser storage, no network calls from the runtime.
- Language: the page is Thai. A switch in the bar (EN / ไทย) applies an English dictionary, `welcome.en.js`, to the page's texts and to `aria-label`, `alt` and `title`; `?lang=en` in the address opens the page in English, and nothing is stored on the device. In English the nine-episode tour and its links are hidden (the episodes are Thai-only) and Play opens the English upload of the film, `SKO2pAW8xMs`. The montage behind Play and the cover image are the same files in both languages. Without JavaScript the page is Thai and the switch is not shown. New Thai copy needs a line in `welcome.en.js`; a test lists any text that has none.
- Hero (seventh release): one day in four tilted cards (07:00, 12:00, 18:00, 22:00) on forest green, after the media team's layout. Each card is a still with a four-second silent clip over it; the clip plays while its card is in front and fades back to the still, which is the clip's own first frame. Wide screens show all four and light them in turn (hover or focus picks one; the arrow opens that screen in "try before you download"). Narrow screens stack them, turn every 3.6 seconds and can be swiped; a tap plays the film. The Play link sits over the cards. Clips load only after the page has loaded and stay off out of view, with reduced motion and with data saver.
- Order buttons: the hero and the `#order` scene carry their own `<a data-carry="buy">`; `share/carry.js` gives them the visitor's referral code and counts the click exactly like the floating button. The floating button hides while one of the page's own is on screen (`body.has-buy`).
- Videos: the opening film `MU9jlnp__pg`, the nine episodes and the official setup tutorials are plain YouTube links in the HTML. With JavaScript, a `youtube-nocookie.com` player is created inside `#video-dialog` only after Play and removed on close. Episodes use the 16:9 upload on wide screens and the 9:16 upload at 820 px and below. Muted local previews (`assets/welcome/tour/`) load only when their card is on screen.
- The Band in the night scene turns and catches light as the visitor scrolls: 74 frames of one generated presentation clip of the real product photo, drawn on a canvas. It is labelled on the page, loads only near the scene, and falls back to the real photo with a CSS light sweep (reduced motion, data saver, no script, or a failed frame). The Scale highlight card is a generated top-down scene with an HTML HUD naming the five values. All five highlight cards now play short generated clips when they are in front (a montage of many wrists; a bedside night turning into morning; rings of light from the scale; a meal being scanned; seven days of light closing into one ring). Earlier wording, kept for history: two highlight cards play short generated clips when they are in front (rings of light from the scale; a bedside night turning into morning). Both are labelled, muted, loaded only when their card is active, and replaced by a still with reduced motion or without script.
- The Band night scene, the scale "step on" demo, the Habit Score rings and the MaxAge line are illustrations with sample numbers and are labelled so on the page. The scale demo does not read a device, ask for input or store anything.
- No personal booking, referral funnel, Teem/Ako presentation, TeamBook handoff, form or personal contact belongs here. Device copy stays inside the communication boundary (`doc/xvisor/claims/`) and carries the official "not a medical device" line.

## Seventh release (29 Dec 2026)

- Colour: light sections and buttons moved from blue to the media team's leaf green (`--accent`), dark frames to forest green; the Band night and the sleep screen keep their night blues. Thai headlines use weight 600.
- Highlight cards: five new scenes from the media team's picture set. A picture stage (`.hl-st`, 16:9 wide, 9:16 narrow) always covers the card, and everything that belongs to a spot in the picture (scan frame, dish rings, dish names) is positioned inside it. Text sizes follow the card's own width (`--u`). The sleep card runs one night on its own clock (`data-night`, `data-cues`, `data-rows`), no longer on the film's time.
- Length on a 390 px phone went from 23,877 px to about 19,000 px: shorter pinned scenes, the app day as one row of swipeable cards, a compact link list.
- `#order`: a photograph of four real bands from the media team. No price is printed; the official order page shows current prices and sets.

## Assets, facts and destinations

Sources for every image and preview, and the official page each product statement came from, are in [assets/welcome/README.md](assets/welcome/README.md). A battery-day figure is deliberately not printed: the official pages give two different figures. The 24/7 card in the Band chapter carries the owner's line instead (wear it day and night, charge once a week without taking it off the wrist).

App links are unchanged: `https://apps.apple.com/th/app/id6785562482`, `https://play.google.com/store/apps/details?id=health.xircle.app` and `https://www.xircle.health/download`. Buying goes to the official product page's purchase section. The review wall (`/review/`), ห้องความรู้ (`/xircle/learn/`), hardware reference (`/xircle/hardware/`), `/routinex/` and the official site are linked from "go deeper".

All **49 reference pages** remain directly readable. `build/journey-shell.mjs` maintains their shared navigation and skips the root because the welcome page owns its header and footer.

## What the previous landing had that this page does not

The interactive food-scan example, the ten-clip official media library with category queues, the HabiX product strip and the four "Coming soon" Routine X episode cards were part of the 2026-11-09 landing and are not on the welcome page. Their files remain in the repository. The official setup tutorials for the app, Band and Scale are linked from the three-step section; the food-scan recording plays inside the phone in the app chapter.

## Fallbacks and verification

Reduced motion lays the Band scene out flat, stops previews and timed galleries, and shows the scale values without the animation. Without JavaScript the same flat layout applies and every video is a normal YouTube link. Run [JOURNEY_QA.md](JOURNEY_QA.md) against the current revision before delivery, and do not describe a local pass as a production deployment.
