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

In **Solo**, set a lap to record a ghost. The game saves your fastest lap separately for each circuit and weather condition when browser storage is available. A negative delta means you're ahead of that ghost. Driving beyond the outer kerb or resetting counts as a track-limits excursion: the first two in a session are warnings, and each one after that adds 3 seconds to the lap (in a race, to your race time, which decides the classification). The car can travel through grass and gravel, spin and hit barriers. Slow down before rejoining.

Open **Timing** to pause and review sector splits. During a race, the chart shows position and gap history, the 20-car classification and gaps to you. Early gaps display in metres until both drivers cross a shared timing point. Close the chart and select **Resume** to drive again.

## Local split-screen
In **2 players**, share one keyboard and race as McLaren teammates against 18 AI opponents. Morris drives on the left with WASD, Space for boost, X for reverse and R to reset. Hale drives on the right with the arrow keys, right Shift for boost, slash for reverse and P to reset. Hale uses automatic gears. The first teammate across the finish wins the duel. The timing screen follows Morris.

## Online with friends

In **Online**, each driver races on their own phone or computer. No account is needed.

1. Pick the circuit, time of day, weather and laps, then choose **Create room**. You get a 4-character room code.
2. Send the code, or use **Copy link** or **Share**. Your friend opens the link, or chooses **Online**, types the code and selects **Join room**.
3. In the room, each driver sets a name and picks a team colour. Two drivers can't use the same colour. The host can still change the circuit, sky, weather and laps. If the host changes the circuit, everyone's page reloads onto it and keeps its seat.
4. With at least 2 drivers, the host selects **Start race**. Everyone sits on the grid for about five seconds with the lamps dark, then every device gets the same 3–2–1 start lights. Up to 8 drivers can join.

Cars line up side by side. Side contact can push you wide or start a spin. Rear impacts transfer speed and can damage the chasing car’s nose. Slipstream still works. Each device predicts contact locally, so impacts can differ with latency. Stale cars lose contact after 220 ms. Resetting gives you 1.2 seconds to rejoin without contact. Your race time comes from the shared clock, so pausing or switching away from the tab costs real time. When the first driver finishes, everyone still racing sees who won. Results are ordered by finish time, with each driver's gap to the winner. After the race, choose **Lobby**. The host's **Back to grid** returns everyone for the next race.

If a connection drops, the game reconnects by itself and your seat is held for 45 seconds. Online play needs an internet connection, even in the standalone HTML file.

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
| Mute / unmute sound | M | SOUND | — |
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

With Vite running, use `node --experimental-strip-types clash.e2e.mjs` to check a rear impact in Chromium. The test routes WebSocket traffic through an in-memory room and checks the contact warning and outgoing speed.

### Online room server

Rooms run on a Cloudflare Worker with one Durable Object per room code, in `server/`. `server/room.ts` holds the room rules and is covered by `npm test`. `server/worker.ts` holds the WebSocket relay. Pages served from `localhost` or a LAN address connect to a local relay on port 8790. Other pages use the deployed relay. Add `?relay=ws://host:port` to override the address.

```sh
npm run relay            # local relay on :8790 (no Cloudflare login needed)
npm run dev              # in a second terminal
node online.e2e.mjs      # two browsers: create, join, circuit change, race, drop and reconnect
npm run relay:deploy     # needs `npx wrangler login` once
```

The relay only forwards car positions between drivers in the same room and stores the room's line-up until the room is empty. It runs on the Workers free plan.

## Model and scope

Three.js renders procedural scenery and vehicles with environment lighting and ACES tone mapping. The handling model runs at 500 Hz and tracks position relative to the circuit, heading, slip, tyre state, aero and energy. It approximates vehicle behaviour without a full suspension solver. The circuits and AI field are fictional.

Unofficial fan project. Not affiliated with McLaren Racing, Formula 1 or the FIA.

## Rendering

High and Ultra on supported desktop WebGL2 hardware use an HDR frame, contact shading, highlight bloom, speed-dependent shutter blur and wet-road reflections. Mobile and split-screen use direct rendering to reduce GPU load. The circuits, car materials and atmospheric effects are generated locally. The audio mix contains cars, track sounds and starting tones only.

### Race audio

The acceleration sample in `src/monza.ts` is an excerpt from Charles Bonnet’s [How the Formula 1 Blown Exhausts Sound Like – F1 2011](<https://commons.wikimedia.org/wiki/File:How_the_Formula_1_Blown_Exhausts_Sound_Like_-_F1_2011(480p_H.264-AAC).ogg>), recorded at Monza. The clip was trimmed, filtered and mixed to mono. On lift-off and braking, the engine follows simulated RPM with a rev-matched blip on each downshift. Settings → Exhaust offers Engine only, Deep growl, High revs, Rough overrun and Tunnel echo. Rough overrun is the default. Its low growl follows the crank speed and a soft exhaust pulse trails each off-throttle downshift. The exhaust follows engine RPM, mixing lower harmonics with a filtered loop from the same Monza recording. Brake pressure, throttle position and gear changes shape the sound. The source and adapted recording are licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The underlying idle and full-throttle loops use [Ears68’s race start demo](https://freesound.org/s/181187/) (CC0).
