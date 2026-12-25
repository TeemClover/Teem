# Classroom browser checks

Run `npm run test:classroom` with Playwright and a Chromium browser available. Each test starts a local static preview, blocks external services, and substitutes only analytics/review API responses and the clipboard. These checks do not submit prompts to external AI products.

If Playwright or Chrome lives outside the project:

```sh
FRONTDOOR_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs \
FRONTDOOR_CHROME=/absolute/path/to/chrome \
npm run test:classroom
```

The scripts print the location of their JSON evidence and screenshots. Set `CLASSROOM_PROOF_DIR` to an existing output directory if a fixed location is needed.

- `quick.e2e.mjs`: the six short lessons and lesson 0 at 320px, 390px and 1440px. Copies every prompt with the learner's own topic and AI, clears three steps, confirms the artifact, collects the reward, resumes after reload, carries the topic to the next lesson, opens the lesson 6 door, keeps the old `prompts.html?q=` links working, and reads fully with JavaScript off.
- `scroll.e2e.mjs`: opens lesson 5 from the classroom quest map, filters the 28-command deck, drags a card onto the floating wok dock, taps a combo, picks styles, copies (success and failure), uses smart search and a remix chip, reloads, and checks zero idle deck mutations on desktop and a throttled mobile viewport.
- `trailer.e2e.mjs`: the /classroom course trailer. Checks the bundle matches `tools/classroom-trailer/`, the first-visit popup opens at 390px and 1440px, Play renders at least 40 frames per second and remembers the visit, the popup stays away after playing (or after two skips), `?trailer=1` brings it back, and the header button replays it.
- `notebook-images.e2e.mjs`: run directly with `node tests/classroom/notebook-images.e2e.mjs` (the same Playwright/Chrome overrides work). At 390px and 1440px, checks the first notebook image loads immediately, pages 3/4 start and finish during RESTORE, pages 5–10 remain lazy, the existing picture sources are reused without fallback downloads, and the original reveal timing and progress still work. Outputs request timing JSON and entry/effect/reveal screenshots. This local game-progress fixture checks scheduling; authentication and cache policies require the separate access/cache integration checks.

The course still records reading progress in `mc_learn` for the existing three-lesson boss invitation. The new `mc_course_journey_v1` records a learner's own confirmation that they made and checked an artifact; merely scrolling does not set it. Mission clears (`cleared`) are saved only when the learner presses a step's next-mission button, and XP/rank are derived from that saved work, never stored. Lesson 5 keeps its wok, styles and drafts in `mc_command_deck_v1`. Drafts and progress remain in the browser, not a server account.

The six lessons and lesson 0 are generated: edit `tools/classroom-quick/lessons.mjs`, then run `npm run build:classroom`. Their look and behaviour live in `assets/classroom-quick.css` and `assets/classroom-quick.js`. The season pages still embed shared scripts; after changing `command-deck.js` or `sauce-reel.js`, run `node tools/classroom-inline-sync.mjs`.

