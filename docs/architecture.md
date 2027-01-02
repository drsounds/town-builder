# Architecture

```
src/
  apps/<id>/        one folder per tool, test mode and panel
  core/
    apps/           the app contract, registry and catalog
    doc/            the town as plain data, and the operations that change it
    geometry/       turns the data into triangles, without three.js
    engine/         three.js scene, camera, snapping, pointer handling
    sky/            date, sun, seasons and weather, as plain data
    play/           walking, driving, traffic and collisions
    audio/          the sound player, what makes which sound, and the files
    store.ts        town (undo, autosave) and UI state
  components/       the HUD
  lib/              storage, files, .glb import and export
```

## Apps

Every tool, test mode and panel is an app, as in soarfulness. To add one, make `src/apps/<id>/` with:

- `manifest.json`: id (the folder's name), name, description, kind (`tool`, `mode` or `panel`), `action` for a tool (the text on the button that arms it), order and shortcut.
- `app.ts`: `export default defineApp({ manifest, icon, createTool, Panel })`.
- the tool and panel, one per file.

The catalog finds it by itself, and `registry.test.ts` checks the manifests.

## Pointers

`Engine` gives a drag to the camera unless the tool is armed (`isDrawing` in `store.ts`): by the button for one drawing (`once`) or until turned off (`keep`), or by holding Shift. A drawing counts as done when the town has changed and the tool isn't `busy`. Tools only see the pointer while armed. Otherwise a tap picks what is under it and switches to Select.

## The town

A `TownDoc` (`core/doc/types.ts`) is plain JSON. Tools never touch the scene. They change the document with `town.edit(...)`, which makes one undo step, and the view is rebuilt from it.

Streets are a graph of nodes and edges. A node has the height of its asphalt (`y`) and of the ground below (`g`). Whether an edge is on the ground, a skyroad, a cutting or a tunnel follows from the difference, and is never stored. Streets that cross at the same height share a node (`core/doc/roadOps.ts`).

`land` is null for a town on dry land. In a water town it holds the land as polygons, and everything around them, out to the edge of the map, is one body of water. The ground's heights run on under the water, so streets drawn across it become bridges.

## What is remembered

Everything is saved by itself, split as in soarfulness. Nothing leaves the browser.

| What                                                                | Where                                | Code                                  |
| ------------------------------------------------------------------- | ------------------------------------ | ------------------------------------- |
| The town and imported models                                        | IndexedDB `town-builder`             | `lib/storage.ts`                      |
| A tool's settings                                                   | localStorage `town-builder:<app id>` | `kept(name, usual)` in `core/kept.ts` |
| Settings in `ui` (`UI_SETTINGS`)                                    | localStorage `town-builder:ui`       | `lib/session.ts`                      |
| Where you left off: view, tool, open building, clock, walk or drive | localStorage `town-builder:session`  | `lib/session.ts`                      |

- A page that closes can't wait for IndexedDB, so a town with unsaved changes is also written to localStorage `town-builder:latest-town`, and removed once IndexedDB has it.
- Make the settings of a new tool with `kept`, not `new Store`, and they are remembered.
- A new part of `ui` is remembered when it is in `UI_SETTINGS` (a setting) or in `WORK` in `session.ts` (what you were doing).
- Saves from older versions must keep loading. Unknown and missing fields are ignored. If the meaning of `Session` changes, raise its `v`, and old ones are dropped.
- A walk goes on from `PlaySession.whereabouts`. Traffic, and an elevator's accident, start over.

## From data to triangles

`buildTown(doc)` in `core/geometry`:

1. `network.ts` cuts the streets at their junctions, works out the corners, and traces the loops the streets form. The inside of a loop is an enclosure.
2. `ground.ts` triangulates each enclosure and the land outside from the heights along its border, with sculpted terrain points in between, so the ground follows sloped streets exactly.
3. `buildTown.ts` adds streets, bridges, tunnels, banks, water and paths. Water and cuttings are cut out of the ground.

4. `jetty.ts` adds the bathing jetties on top. Their decks (`decks`) carry objects, and their `ladders` tell the walker where to climb.

It is pure, so the tests run without a browser.

`buildings.ts` does the same for a building. Its form (`BUILDING_FORMS`) lofts copies of the outline at rising heights, so every form takes any outline. Its style (`BUILDING_STYLES`) picks the facade in `engine/textures.ts`, the trim, and the colours, heights and forms in `PALETTES`. Keys starting with `neon` get an unlit material. `band`, `arch` and `tube` draw the neon, and add its shine on the wall under the key `glow`, which the `.glb` leaves out. `Building.neon` adds more or takes all of it away.

In the `.glb`, `lib/glb.ts` gives each neon colour an emissive material whose name ends in `-neon`, the mark that soarfulness looks for (`neonAccent.ts`). `engine/neon.ts` looks for it in imported models. Don't use that ending for anything else; lamp shades have the key `shade`.

`sidewalkLines` in `sidewalks.ts` gives the straight stretches where land meets a street, joined across T-crossings. `alignOps.ts` puts buildings on them. Anything that places a building goes through there, so that fronts keep the same distance (`STREET_GAP`).

## Inside a building

A `Building` can hold an `interior`: one level per floor, with walls, openings, stairs, furniture and posters, in the building's own space, so moving or turning the building takes everything along. Without one, the building is a plain shell.

- `storeysOf` in `buildings.ts` gives the height and the outline of each floor that is large enough to stand on, for any form.
- Levels count from 0 at the street, and basements from -1 down. `floorsOf` looks a floor up by level and `levelsOf` lists them; use those rather than `storeysOf`, which only has the floors above ground. `pits.ts` cuts basements and pools out of the ground, for buildings with an interior.
- `doc/layouts.ts` has the layouts to start from: shared stairwells where the building is a box with room for them (`sharesStairs`), else one household. `addStairwell` also serves the Stairs tool.
- `pool.ts` shapes the pools. `engine/swimming.ts` hands them, and every ladder indoors, to `World` as waters of the town. `hallsOf` gives the parts of floors that are left out: halls that were drawn, and those that diving towers need.
- `interior.ts` turns a level into triangles: `levelMesh` for the floor being edited, cut open at the top, and `wholeBuilding` for the town, where doors and windows also go through the facade.
- `furniture.ts` is the catalogue of furniture.
- `engine/Inside.ts` maps pointers to the floor being edited and snaps to its walls. `PlaceTool` is the base for tools that place one thing with a tap.
- Apps with `"scope": "inside"` in their manifest take the toolbar's place while `ui.inside` is set. Shortcuts only have to be unique within a scope.
- `play/Lift.ts` runs the elevators in Walk and FPS, and `liftTurn` in `interior.ts` keeps their doors clear of walls. `Lift.state` says whether it is stuck, falling or wrecked, and `onEvent` tells `PlaySession` when that changes. `geometry/liftWreck.ts` tears the cabin into pieces, and `play/LiftWreck.ts` throws them about and puts them back. A change to `cabMesh` should be made in `cabShards` too.

## First person

The `fps` mode is the same `PlaySession` as Walk with another camera and another way to move (`glide` in `Player.ts`). The engine hides the mouse with pointer lock. Where a page may not, as in some frames, the mouse looks around while it is visible, and the edges of the picture keep the view turning.

## Time, seasons and weather

- `core/sky/calendar.ts` turns a date and time into the place of the sun and the moon, and how nature looks that day. `weather.ts` has the kinds of weather and the forecast. Both are pure.
- `core/sky/clock.ts` runs the clock. The town (`settings.time`) keeps the time it was last set to, and a running clock is written back every half minute, so it isn't an edit every frame. Undo leaves time and weather alone.
- `engine/Sky.ts` has the light, the sky dome and the fog, and eases from one weather to the next. `Clouds.ts` and `Precipitation.ts` draw around the camera. `Precipitation` takes a height picture from above to keep rain out of the buildings.
- `engine/weathering.ts` adds snow, wetness, cloud shadows and leaf colours to the materials listed there. A new outdoor material must be added to its list to get snow.

## Sound

- `core/audio/sounds.ts` plays the files with Web Audio. `sounds.play(name, at?)` plays one once. `sounds.hold(name, key, at?)` keeps a loop going for as long as it is called every frame. Both do nothing in tests and before the first press.
- `core/audio/ambience.ts` gives the loudness of rain, wind, birds and traffic from the sky, and is used in every mode.
- `core/audio/Soundscape.ts` plays what happens in Walk, FPS, Drive and Fly. It mostly watches the player, the cars and the elevators, so those know nothing of sound.
- To add a sound, put the file in `files/`, add it to `SOUNDS`, and list its source in [sounds.md](sounds.md). Only CC0.

## Light inside buildings

`geometry/light.ts` works out the light of each floor on a grid seen from above: daylight from the openings in the facade, and light from lamps (furniture with `light`), neon signs and elevators. Walls stop it, doors let it through, and it bounces. Floors that are alike share their result. It is pure.

`engine/indoors.ts` puts all floors in one texture. Corners of a building's mesh carry the attribute `indoors`, their place in it. Where that is set, the material uses the floor's light instead of the sky's. The sun still comes in through the shadow map. Use `litRoom` for a mesh of its own that should look like it is in a lit room, such as an elevator's cabin. None of this is in the `.glb`.

## Conventions

- Units are meters, y is up, and the map is the (x, z) plane. An object's +x is its front.
- Exported names end in `-spawn` for spawn points `-water` for water and `-neon` for the materials of neon.
