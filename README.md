<p align="center">
  <a href="https://ethanthatonekid.github.io/dolphin-reef/"><img src="docs/cover.jpg" alt="Dolphin Reef: dolphins leaping through a green hoop above a bright blue sea" /></a>
</p>

<h3 align="center">You are a dolphin. The whole reef is yours.</h3>

<p align="center">
  <b><a href="https://ethanthatonekid.github.io/dolphin-reef/">▶ Play it now, in your browser</a></b><br />
  Free. Nothing to install. Phones, tablets and computers.
</p>

Turn your phone like a steering wheel and swim through a glossy, sunlit sea straight out of 2006.
Chase flying fish, burst through the surface, land a triple backflip through a hoop, then go back
down to find out who lives in that hole in the sand.

![Swimming over the reef with ammonites, a manta ray and a ball of sardines](docs/play.jpg)

## On the reef

| | |
| --- | --- |
| ![A dolphin upside down in the middle of a flip](docs/trick.jpg) **Fly.** The faster you leave the water, the more flips you get. Land nose first, or belly flop. | ![Two seahorses holding on to grass](docs/seahorse.jpg) **Look closer.** Seahorses dance in pairs. Clams snap shut at your shadow. Eels sink into the sand. |
| ![A tiger shark swimming past a whale](docs/shark.jpg) **Meet the locals.** Every animal behaves like the real one. Some school, some pair up, some live alone. | ![A yellow pufferfish blown up into a spiny ball](docs/puffer.jpg) **Give them space.** Get too close to a pufferfish and see what happens. |
| ![Moon jellies drifting over the reef](docs/jellies.jpg) **Drift.** Moon jellies pulse with the current, and your wake pushes them aside. | ![A surfer on a turquoise wave](docs/surf.jpg) **Come up for air.** Gulls follow the pod, and surfers wait their turn for a wave. |
| ![Ammonites over the coral](docs/ammonites.jpg) **Go back in time.** Ammonites have been gone for 66 million years. Not here. | ![A humpback whale and her calf](docs/whale.jpg) **Find the giants.** A humpback and her calf travel the outer reef. |

## Find all 54

![The album, with found creatures in colour and the rest as silhouettes](docs/album.jpg)

Swim up close to a creature and it goes in your album. The ones you haven't met stay a silhouette
and a hint. Fill a page for a bonus.

The **Tricks** page works the same way: 12 kinds of flips, rolls and both at once. Land one to see its
picture and your best score.

| Rarity | First meeting | For example |
| --- | --- | --- |
| Common | 100 points | Clownfish, moon jelly, hermit crab |
| Uncommon | 250 points | Sea turtle, reef squid, garden eel |
| Rare | 500 points | Manta ray, octopus, ammonite |
| Legendary | 1,000 points | Only four. Good luck. |

## A new sea every time

Every world grows from a seed: its islands, city, reefs, hoops, pearls and where everyone lives. Your
first visit makes one up and puts it in the address, so sharing the link shares the world. Any number
or word works, such as [`?seed=dolphin`](https://ethanthatonekid.github.io/dolphin-reef/?seed=dolphin).
The first reef of all is [`?seed=2007`](https://ethanthatonekid.github.io/dolphin-reef/?seed=2007).

Each world keeps its own album, pearls, points and the place you left off, in your browser. When you
come back, resume one from the list or start a new one. **Worlds** in the bar takes you to the list,
where ✕ deletes a world after asking.

## How to play

| | Turn | Rise and dive | Sprint |
| --- | --- | --- | --- |
| **Tilt** | Turn it like a steering wheel | Top edge toward you, or away | Hold the screen |
| **Keyboard** | Left, right | Up, down | Space |
| **Mouse or finger** | Point left or right | Point up or down | Hold |

1. **Follow the pearls.** They lead round the reef.
2. **Leap.** Sprint upward and out of the water. Beams of light lead up to the hoops: swim up one and
   you come out on target.
3. **Do tricks.** In the air, up is a backflip, down is a frontflip, and left or right is a barrel
   roll. Mix them for more points. The first of each kind pays double, and holding sprint spins faster.
4. **Let go before you land,** so you go in nose first. A belly flop scores nothing.
5. **Build momentum.** Clean tricks and hoops fill the blue bar: faster swimming, higher leaps. The
   gold hoops need it. Hoops passed in a leap multiply the trick.
6. **Turn round.** Keep turning hard and the turn gets tighter. Or keep diving, or climbing from the
   deep, without sprinting: you loop right round. Tilting well past a full dive or climb does it at once.
7. **Breathe.** Come up when the green bar runs low.

Other keys: **B** album, **C** make this way of holding it level, **M** sound, **F** full screen.

## On the back of the box

- **Needs:** a browser with WebGL 2. Tilt needs a device with a motion sensor, and HTTPS or `localhost`.
- **Style:** Frutiger Aero, about 2004 to 2013: gel orbs, Vista glass, bright water, lawns, wind
  turbines, aurora and lens flare.
- **Contains:** no image, model or sound files. Every fish, wave and chime is made in code. The
  pictures here are from the game.

## Build it yourself

```sh
npm ci && npm run check && npm test && npm run build
```

**Developer mode:** press the backquote key, or add [`?dev`](https://ethanthatonekid.github.io/dolphin-reef/?dev)
to the address. The panel shows what the dolphin is doing and changes the numbers behind the physics, tricks,
steering and camera as you play. They are kept in your browser. *Copy my changes* gives them as JSON, to put
in `src/tuning.ts`.

`npm run dev` starts a local server. Built with [three.js](https://threejs.org/) and Vite. Tilt
reading comes from [tilt-scope](https://github.com/EthanThatOneKid/tilt-scope). Animals live in
`src/life`, the album in `src/album`, and `src/layout.ts` lays out the world of a seed. Owner: @EthanThatOneKid.
