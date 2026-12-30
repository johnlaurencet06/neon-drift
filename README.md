# Neon Drift

**[Play Neon Drift in your browser](https://johnlaurencet06.github.io/neon-drift/)** · Requires WebGL2

**CCC181 · Application Development and Emerging Technologies · Lab 3**

Neon Drift is a single-player 3D endless driving game made with JavaScript and WebGL2. Steer through three lanes of traffic, use nitro on open stretches and try to beat your best distance. A collision ends the run.

![A rendered view of the 3D expressway and player car](highway.png)

## Run locally

1. [Download the source ZIP](https://github.com/johnlaurencet06/neon-drift/archive/refs/heads/main.zip) and extract it, or run `git clone https://github.com/johnlaurencet06/neon-drift.git`.
2. Keep all the files together. Open `index.html` in a browser with WebGL2 enabled.
3. Select **Start run** or press **Enter**. The car accelerates automatically. Move left or right before reaching the first car in the middle lane.
4. Select **Retry** after a collision or **Back to title** to return to the menu.

Once the files are on your computer, playing requires only a WebGL2 browser. The game uses classic scripts with relative paths and can run offline. To edit it, open the project folder in a text editor. Save your changes and refresh the page.

## Controls

| Action | Keyboard | Screen |
| --- | --- | --- |
| Start, retry or resume | Enter | Main yellow button |
| Steer | A and D or left and right arrows | Hold the arrow buttons on touch devices |
| Boost | Hold Space | Hold Nitro on touch devices |
| Pause or resume | P or Escape | Pause icon or Resume |
| Toggle engine audio | M | Speaker icon |
| Toggle fullscreen | Browser shortcut | Expand icon where supported |

Switching tabs pauses an active run. If the nitro bar empties, release the control and let the bar recharge before pressing it again. Boost gives speed only. It does not prevent collisions.

## Game rules and scoring

- Each completed metre adds one point to the displayed distance. The game ends on contact with traffic. There is no finish line.
- The starting speed is 108 km/h. Normal speed increases by 0.045 km/h per metre up to 216 km/h. Nitro adds up to 72 km/h. Driving faster also leaves less time to react.
- Traffic moves at 36 km/h. A group starts with one vehicle. After 320 m, newly generated groups may contain two vehicles. Each group leaves at least one lane open.
- Each second of boost consumes 36% of the tank. Releasing it restores 10.5% per second. Fuel is limited to the range 0–100%.
- The best completed distance is saved on collision in browser storage under `neon-drift:best`. Scores stay on the current browser and origin. Local file storage may behave differently across browsers. If saving is blocked, the game retains the record until the page is closed or reloaded.

## Project files

| File | Responsibility |
| --- | --- |
| `index.html` | Canvas, original SVG title and icons, buttons, score and menus |
| `style.css` | Layout, colors, touch controls and menu visibility |
| `settings.js` | Game stage, speed limits, nitro bonus and car paint |
| `world.js` | WebGL2 renderer, two-pass road reflections, GLSL shaders and 3D meshes |
| `game.js` | Rules, keyboard and touch input, animation loop, engine sound and records |
| `highway.png` | Scene render for this README. It is never loaded by the game. |
| `tests/game.test.cjs` | Automated simulation and input tests using the built-in Node.js test runner |

## How the 3D rendering works

The canvas requests a `webgl2` context in `makeWorld()`. The renderer compiles a vertex shader and fragment shader, links them into one program and reports initialization errors on the page.

1. **Create the city and cars.** Each vertex holds a position, color, normal, surface coordinates, material ID and section offset. The renderer uploads a single buffer at startup. Street blocks wrap around a 240 m loop. Windows belong to each building, so their lights stay in the same place as you pass.
2. **Shape the vehicles.** The `loft()` function joins horizontal outlines into body panels. The cross product of two surface tangents gives a normal at each point. The shader uses that normal and the viewing direction to model reflections on paint, glass and chrome. The player coupe has rotating wheel spokes, a rear spoiler, LED strips and four exhaust tips. Traffic uses two lower-detail body styles.
3. **Project the scene.** X points across the track, Y points up and Z measures depth ahead of the camera. The vertex shader sets the clip-space W coordinate to depth. Perspective division makes distant cars look smaller. The camera follows part of the player's lateral movement.
4. **Reflect the city in the road.** The first pass places the camera below the asphalt and renders the scene at half width and height. WebGL renders directly into a separate texture and creates progressively smaller versions called mipmaps. The second pass samples the reflected image with varying offsets and blur. Wet patches, coarse asphalt and tyre tracks break up the reflections.
5. **Draw the final view.** The road shader intersects a camera ray with the ground plane to locate lane paint, studs and expansion joints. Depth testing hides distant geometry behind nearer objects. Transparent contact shadows ground the tyres, and additive blending gives the streetlights and tail lamps a soft glow. The sky, road textures and reflections are generated at runtime.

## How the simulation works

`requestAnimationFrame` schedules each frame. During play, the loop divides elapsed time into steps no longer than 1/120 second. A slow frame advances at most 0.1 seconds so a long stall cannot teleport the player past traffic. Very slow devices may therefore run the simulation more slowly than real time.

At 108 km/h, the player travels 108 ÷ 3.6 = 30 metres per second. A traffic car travels 10 metres per second. Its gap shrinks by 20 metres per second at that instant. Each step subtracts the relative movement from the gap.

The collision test uses rectangular footprints on the road. A crash requires both a lateral difference below 2.36 m and an absolute longitudinal gap below 4.1 m. This approximation ignores minor visual rotation and the spoiler. The road edges constrain steering without ending the run.

The UI has four states. The title starts a new run. Pausing preserves the run. A crash freezes the scene and records the distance. Retrying resets position, traffic, time and fuel. Web Audio synthesizes an engine tone from the current speed after player interaction.

## Testing

The [live Chrome test](https://github.com/johnlaurencet06/neon-drift/actions/workflows/check-chrome.yml) runs against the public GitHub Pages site using software WebGL2. It checks startup, collision, retry, steering, pause, nitro and score persistence. The site publishes from the root of the `gh-pages` branch. After changing the game on `main`, update `gh-pages` and wait for deployment before rerunning the live test.

To run automated checks with Node.js 20 or later, open a terminal at the repository root and run the following command.

```sh
node --test tests/game.test.cjs
```

The tests simulate input and time with a small browser mock. They cover collision, steering, nitro, traffic spacing, the pause menu and score persistence. Use the checklist below to verify the graphics, sound and controls in a real browser.

For an unobstructed test drive, set `STAGE` in `settings.js` to 2 and reload. Stage 1 displays the scene without movement. Return to stage 3 for normal play.

### Browser checklist

| Test | Expected result with default settings |
| --- | --- |
| Start without steering | Collision near 102 m, about 3.3 simulation seconds into the run |
| Steer left immediately | Pass the first middle-lane vehicle |
| Hold a steering key | Car stays on the expressway |
| Hold Space, release, then press again | Speed rises, fuel drains, then recharges and becomes usable again |
| Pause and wait | Distance and traffic remain frozen |
| Retry after a crash | A new run begins with full nitro and zero accumulated distance |
| Reload after a completed run | Best distance remains if browser storage is available |
| Press M twice during a run | Engine sound switches off and back on |
| Resize the window | Camera aspect and canvas resolution update |

## Limitations and credits

The highway is straight. Traffic stays in its lane. The steering model provides arcade handling without a physical tyre or drift simulation. The graphics use procedural lighting and approximate reflections. Rendering the extra reflection pass can reduce frame rates on low-power devices. If a run repeatedly exceeds 31 ms per frame, the game lowers the 3D resolution in steps, down to 55% of its initial width and height. It raises the resolution again after sustained fast frames. The controls and score retain their original size and clarity. A keyboard and landscape display are recommended. If WebGL2 fails, check browser graphics acceleration and restart the browser.

The project uses native WebGL2, Web Audio, HTML, CSS and JavaScript. The meshes, graphics, SVG lettering and engine tone are generated from project code. No external models, textures, music or JavaScript libraries are required. The initial implementation and documentation were generated with ChatGPT as a learning reference.
