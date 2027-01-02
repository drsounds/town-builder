# Town Builder

A 3D town builder that runs in the browser, on phones and on computers. Draw a low-poly town in the spirit of early-2000s driving games, then get in a car and try it out.

Built with Three.js, React, Tailwind and Vite. The app and UI structure follow [soarfulness](https://github.com/drsounds/soarfulness).

## What you can build

| Tool     | What it does                                                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| Select   | Pick, move, turn, scale and edit anything                                                                      |
| Street   | Streets, avenues, alleys, roads and highways with raised sidewalks, on the ground, as skyroads or underground  |
| Bridge   | Bridges that climb over water and streets                                                                      |
| Land     | In a town that starts as open water: draws the land, or turns it back into water                               |
| Water    | Rivers, ponds and basins. Streets and paths across them become bridges                                         |
| Jetty    | Bathing jetties with ladders and stairs down into the water                                                    |
| Path     | Footpaths over grass                                                                                           |
| Fill     | What fills a block closed in by streets (grass by default), or lines its streets with buildings                |
| Building | Buildings from their outline, in everyday, futuristic, retro sci-fi, cyberpunk, space age and neon noir styles |
| Scenery  | Trees, lamps, benches and more, alone or in rows                                                               |
| Elevate  | Raises, lowers, levels and smooths the ground with the streets and buildings on it                             |
| Objects  | Empty nodes with an id and custom properties, spawn points, basic shapes and imported `.glb` models            |
| Erase    | Removes what it touches                                                                                        |

**New town** starts on grass. **New water town** starts as open water, and you draw the land in it first.

Any building style goes with any shape: straight, stepped, tapered, twisted, stacked pods, dome, flying saucer, rocket, capsule tower, stacked rings, lookout tower or skybridge. Fill can also line a block with a cyberpunk, space age or neon noir mix.

A skybridge runs along the longer side of its outline, at the height of its top floor. Draw it from tower to tower. It stays where you draw it, and streets pass under it.

**Neon** lights up any building, in two colours: rings around it, arches on its walls, both, or none. The futuristic styles and the newer shapes have some to begin with. After dark it shines on the walls around it.

Everything snaps to the corners and edges of streets, blocks and buildings.

Every building stands the same way at a street: its front wall along the back of the sidewalk, and its side against a neighbour close by. That goes for buildings you tap, draw, drag or copy with snapping on, and for Fill, where **Front yard** moves the whole row back. **Align with sidewalk** lines up the selected building, and **Align all with sidewalks** in the Building tool every building near a street.

### Inside a building

Select a building and press **Model inside** to work on its floors. It is optional: a building you never open stays as it was. Apartment and office buildings with three floors or more start with shared stairwells: stairs and an elevator from the basement to the top, and an apartment or office on either side of them on every floor. Undo for an empty building. **Town** or Escape takes you back out.

| Tool    | What it does                                                                                                           |
| ------- | ---------------------------------------------------------------------------------------------------------------------- |
| Select  | Pick, move, turn, copy and delete what is inside, or start with a furnished layout                                     |
| Room    | Draw rooms or single walls, and set the floor and wall finishes                                                        |
| Doors   | Doors, openings and windows, in inner walls and in the facade                                                          |
| Stairs  | Straight, turning and spiral stairs, elevators, and whole stairwells. They cut their own hole in the floor above       |
| Pool    | Swimming pools, springboards, diving towers up to 10 m, and halls that are several floors high                         |
| Furnish | Furniture and fittings for homes, shops, offices and bars                                                              |
| Signs   | Posters, signs and neon with your own text, or a picture of your own, on inner walls or on the outside of the building |

Buildings have a basement, unless you set **Basements** to 0; three is the most. You furnish it like any floor, but its outer walls have earth behind them.

A pool hangs into the floor below, or goes into the ground, so how deep it can be depends on that. Diving boards and towers stand at the edge of a pool and turn to the water. The floors above open up where a tower needs the height. In Walk and FPS you can swim, climb the ladders and dive.

Switch floors with the arrows at the top, or Page Up and Page Down. “Low walls” shows the walls cut low. R turns furniture before you place it.

In Walk and FPS you can go in through the doors, climb the stairs and ride the elevators. The cabin comes when you stand at its door. Inside, tap a floor, press its number (0 for the basement), or choose one with the wheel and press E. An elevator turns its doors away from walls by itself. The doors are glass, so you see the cabin pass.

Elevators can break down, when you ask them to. In the cabin or at any of its doors, **Jam** (J) gets it stuck between two floors, and **Restart** (R) gets it going again. **Crash** (P) breaks the cable: the cabin plunges and shatters at the bottom. From the lowest floors it goes up first, for a proper fall. If you ride along, you get up again and can walk out over the pieces. From outside, you see it through the glass doors. **Reset elevator** (R), at the bottom, puts the cabin back together. Until then it is out of order on every floor.

**Testing the town:** FPS (see below), Walk (swim up to a jetty's ladder or stairs to get out of the water), Drive (with AI traffic, and you can get in and out of any car) and Fly (no collisions).

## Time, seasons and weather

Press the clock at the top to open **Time and weather** (or C while building). It also works while you walk, drive or fly.

- **Time and date:** the sun and the moon follow the date, about as far north as Stockholm, so summer nights are light and winter days short. Windows and street lamps light up in the dark. Inside the buildings, daylight comes in at the doors and windows, and the lamps you place light their rooms at night.
- **Clock:** stopped, in real time, or faster. “Set to now” uses the time of your device. The time is saved with the town.
- **Season:** grass and leaves change through the year, trees stand bare in winter, and snow settles on the ground and the roofs. The season buttons jump to that part of the year.
- **Weather:** clear, fair, cloudy, rain, storm, snow or fog. “Changing” varies through the day and suits the season. Rain and snow stay outside the buildings.

These follow [soarfulness](https://github.com/drsounds/soarfulness). They only change how the town looks here, not the exported `.glb`.

## Sound

Steps follow what you walk on, and cars, doors, water, elevators, the weather, birds and crickets have their sounds too. Inside a building, what is outside sounds muffled, and the other way around.

Sound starts with your first press. Turn it off and on with the speaker button while you walk or drive, with M anywhere, or under **View**, where you also set the volume.

All recordings come from [freesound.org](https://freesound.org) and are in the public domain (CC0). They are listed in [docs/sounds.md](docs/sounds.md).

## Controls

Dragging with one finger or the left mouse button always moves the view, whichever tool is picked.

- **Use a tool:** press the button above the toolbar (such as “Draw street”) or F, then draw. After one drawing, dragging moves the view again.
- **Several in a row:** hold Shift, or press “Keep on” on a phone.
- **Stop:** press the button again, or Escape.
- **Turn and zoom:** two or three fingers, or the right mouse button and the wheel.
- **Mouse, as in Blender:** the middle button turns the view, Shift + middle moves it, and Ctrl + middle (up is closer) or the wheel zooms. These also work with a tool on, between the points of a drawing.
- **Gizmo:** the axes in the corner show which way you look. Drag them to turn the view, also with one finger. Press an axis to look along it, press it again for the opposite side, and press between the axes for the usual angle. Y is up.
- **Straight angles:** hold Alt while drawing lines, for steps of 15 degrees.

When no tool is on, a click or tap picks what is under it and switches to Select, whichever tool was picked.

### First person (FPS)

Moves as in Half-Life or Counter-Strike: you gain and lose speed, and steer a little in the air.

| Control                   | What it does                                         |
| ------------------------- | ---------------------------------------------------- |
| Mouse                     | Looks around. Escape frees it, a click takes it back |
| WASD, Shift, C            | Walk, go slowly, crouch                              |
| Right mouse button, Space | Jump                                                 |
| E                         | Use: send the elevator, get in or out of a car       |
| V                         | Changes to Walk, from behind, and back               |

On a phone: the stick walks, a drag looks around, and there are buttons for Jump, Crouch, cars and floors.

## Files

- **Autosave:** the town is kept in the browser's IndexedDB as you work.
- **Back where you were:** the app opens as you left it: the view, the tool and its options, the open building and panel, the clock, and a walk, drive or flight that was under way. This is kept in the browser too, apart from the town, so a `.json` or `.glb` doesn't carry it. Undo starts afresh.
- **`.json`:** the whole town, imported models included.
- **`.glb`:** the 3D model for other programs. It also carries the town itself, so a `.glb` exported here opens again as an editable town.

Names in the exported `.glb`:

| Suffix   | Meaning                                                         |
| -------- | --------------------------------------------------------------- |
| `-spawn` | Spawn points, such as `player-spawn` and `car-spawn`            |
| `-water` | Water meshes (`town-1-water`) and their material (`town-water`) |
| `-neon`  | Neon materials, one for each colour, such as `ff2bd6-neon`      |

Neon follows soarfulness: a material whose name ends in `-neon` shines. That goes for models you import too, where Blender's `.001` may follow the name. Select the model to give its neon another colour. A basic shape shines when its id ends in `-neon`.

Turn off “Water surface in .glb” in the town menu to export without the water meshes. The bed and the banks stay.

Custom properties on nodes are exported as glTF `extras`.

## Development

```sh
bun install
bun run dev        # http://localhost:8080
bun run lint
bun run typecheck
bun run test
bun run build      # static files in dist/
bun run start      # serves dist/ on http://localhost:3000
```

Or with Docker: `docker compose up --build app`, and `docker compose up --build dev` for hot reload.

CI checks every pull request. Pushes to `main` and `v*` tags also publish a container image to `ghcr.io/drsounds/town-builder`.

How the code fits together, and how to add a tool: [docs/architecture.md](docs/architecture.md).

The font is Bungalow Sans, under the license in [public/font](public/font).
