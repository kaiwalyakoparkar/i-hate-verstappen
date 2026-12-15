# San GP

Open **San GP.html** directly in a browser with WebGL2. The standalone game includes the circuits, cars and sound engine. You can play offline.

Choose **AI race** and **Drive** for a race with 19 opponents. You start 20th as Morris in the papaya #27. Wait for the 3–2–1 countdown and green GO signal, accelerate, and brake before the first bend. **Steering and braking are manual by default.** If you hold the throttle without steering, you will leave the circuit.

## Choose a session

Select **Select circuit** on the menu, browse with the arrow keys or buttons and choose **Select circuit**. Each preview shows sector colours, length and your best time for the selected weather.

| Grand Prix | Circuit | What to practise |
| --- | --- | --- |
| British | Westfield | Carry speed through long sweepers |
| Italian | Bosco Reale | Save electric boost for the straights |
| Bahrain | Dune Valley | Brake hard in a straight line |
| Japanese | Asahi Hills | Link turns through the esses |

Choose **Solo**, **AI race** or **2 players**. Race distance cycles through 1, 3 and 5 laps. Set AI pace in Setup. Cycle through Day, Sunset and Night independently of the Dry or Rain setting. Changing weather also selects the matching tyres. Use **Setup** after picking the weather to override that choice, adjust rear wing, toggle assists or choose graphics quality. ABS, traction control and automatic gears start enabled.

In **Solo**, set a clean lap to record a ghost. The game saves your fastest valid lap separately for each circuit and weather condition when browser storage is available. A negative delta means you're ahead of that ghost. Driving beyond the outer kerb or resetting invalidates the lap. The car can travel through grass and gravel, spin and hit barriers. Slow down before rejoining.

Open **Timing** to pause and review sector splits. During a race, the chart shows position and gap history, the 20-car classification and gaps to you. Early gaps display in metres until both drivers cross a shared timing point. Close the chart and select **Resume** to drive again.

## Local split-screen
In **2 players**, share one keyboard and race as McLaren teammates against 18 AI opponents. Morris drives on the left with WASD, Space for boost, X for reverse and R to reset. Hale drives on the right with the arrow keys, right Shift for boost, slash for reverse and P to reset. Hale uses automatic gears. The first teammate across the finish wins the duel. The timing screen follows Morris. Online play is not included.

## Controls

| Action | Keyboard | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Steer | A / D or ← / → | ◀ / ▶ | Left stick |
| Accelerate | W or ↑ | GO | Right trigger |
| Brake | S or ↓ | BRK | Left trigger |
| Reverse from stop | Hold X | Hold REV | Right face button (B) |
| Extra electric deployment | Space | ERS | Bottom face button (A) |
| Shift down / up with automatic gears off | Q / E | − / + | Left / right shoulder |
| Recover on track | R | RESET | — |
| Cycle cameras | C | CAM | — |
| Timing | T | TIMING | — |
| Pause | Esc | Ⅱ | — |
| Show frame rate | F | — | — |

Drag down on GO or BRK for partial pedal pressure. On desktop, the green and red bars show throttle and brake input. Boost draws more energy at high throttle above about 58 km/h. Braking recharges the battery. The default is close chase. C cycles through far chase, rear wing, T-cam, cockpit and nose. Setup also offers a camera selector.

The engine sound is a real F1 recording ([F-1raceCar-IdleAndRaceStartDemo](https://freesound.org/s/181187/) by Ears68, CC0) looped and pitched by rpm. Shifts, tyres, surfaces and impacts are synthesised. Nearby rivals are mixed in stereo.

## Development

Use Node.js 22.23 or later. Start the development server from this folder and open the URL Vite prints.

```sh
npm install
npm run dev
```

Run the simulation tests and check a production build with Playwright Chromium.

```sh
npm test
npm run build
npx playwright install chromium
node smoke.mjs
```

The smoke suite starts Vite preview on 127.0.0.1 port 4173. It exercises a desktop time trial and a mobile race with emulated touch, including circuit changes, lighting, wet tyres, start lights and the timing chart. Software WebGL can make the countdown take longer in CI.

**Build targets** share the dist folder. Run the desired build last.

- `npm run standalone` writes a self-contained `San GP.html` and `dist/index.html`. Share just the HTML file.
- `npm run build` generates the hosted Vite site with a service worker. Serve the whole `dist` directory over HTTP or HTTPS. The Pages workflow runs tests and deploys on pushes to main when GitHub Pages uses GitHub Actions.

## Model and scope

Three.js renders procedural scenery and vehicles with environment lighting and ACES tone mapping. The handling model runs at 500 Hz and tracks position relative to the circuit, heading, slip, tyre state, aero and energy. It approximates vehicle behaviour without a full suspension solver. The circuits and AI field are fictional.

Unofficial fan project. Not affiliated with McLaren Racing, Formula 1 or the FIA.

## Rendering

High and Ultra on supported desktop WebGL2 hardware use an HDR frame, contact shading, highlight bloom, speed-dependent shutter blur and wet-road reflections. Mobile and split-screen use direct rendering to reduce GPU load. The circuits, car materials and atmospheric effects are generated locally. The audio mix contains cars, track sounds and starting tones only.
