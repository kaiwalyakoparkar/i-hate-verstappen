# Agent rules for San GP

## Test, then push: every change, without being asked

A change is not done until it is tested and live. Do this every time:

1. **Test the real game, in the state the player is in.** Drive it with
   Playwright (`playwright` is in `node_modules`; run scripts from the repo
   root with `node --input-type=module < script.mjs`). Check the feature while
   actually racing, not only on the grid at 0 km/h: the HUD changes at speed
   (`#hud.fast`, and the wide-screen `.broadcast` layout fades `#tools`).
   Test desktop (≥ 900 px wide, broadcast HUD) and mobile (390 × 844, touch).
   Take a screenshot and look at it.
2. **Run the checks CI runs:** `npm test`, then a production build
   (`npx vite@7.3.2 build --base=./`; vite is not installed locally) and
   `node smoke.mjs`.
3. **Rebuild the standalone game** with `npm run standalone`. `Play San GP.command`
   opens `San GP.html`, which is a build artifact: without a rebuild the user
   plays the old game.
4. **Commit only your own change.** The working tree often holds the user's
   unrelated work in progress; stage just your hunks and leave the rest.
5. **Push means production.** GitHub Pages deploys only from `main`. Push the
   branch, fast-forward `main` to it and push `main`, then watch the run
   (`gh run watch`; the smoke step can flake, `gh run rerun --failed`).
6. **Verify the live site** at https://kaiwalyakoparkar.com/i-hate-verstappen/
   with Playwright once the run has finished. Only then say it is done.

If a step cannot be done, say which one and why. Do not report it as done.
