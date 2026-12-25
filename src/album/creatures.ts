export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary'

/** WORTH is the points for meeting a creature for the first time. */
export const WORTH: Readonly<Record<Rarity, number>> = { common: 100, uncommon: 250, rare: 500, legendary: 1000 }

/**
 * Creature is one entry in the album. "id" is the name given to the mesh that draws it. "hint" is shown until it
 * is found. "above" ones look best from above, and "pose" is the mood (see Mood in the kit) for its portrait.
 */
export type Creature = {
  id: string; name: string; rarity: Rarity; fact: string; hint: string
  above?: boolean; pose?: readonly [number, number, number, number]
}
export type Page = { title: string; creatures: readonly Creature[] }

export const PAGES: readonly Page[] = [
  { title: 'Reef fish', creatures: [
    { id: 'clownfish', name: 'Clownfish', rarity: 'common', hint: 'Lives where others get stung.', fact: 'The biggest in each anemone is the female. If she dies, her mate becomes the next one.' },
    { id: 'butterflyfish', name: 'Butterflyfish', rarity: 'common', hint: 'Bright, and fond of company.', fact: 'Many pair up and stay together for years, picking at coral side by side.' },
    { id: 'moorish-idol', name: 'Moorish idol', rarity: 'common', hint: 'Trails a long white streamer.', fact: 'That streamer is the front of its back fin, and it gets shorter with age.' },
    { id: 'yellow-tang', name: 'Yellow tang', rarity: 'common', hint: 'A school the colour of lemons.', fact: 'It keeps a blade as sharp as a scalpel folded beside its tail.' },
    { id: 'blue-tang', name: 'Blue tang', rarity: 'common', hint: 'A school in royal blue.', fact: 'It grazes algae that would otherwise smother the coral.' },
    { id: 'royal-gramma', name: 'Royal gramma', rarity: 'common', hint: 'Half pink, half gold.', fact: 'It often swims upside down along the roofs of caves.' },
    { id: 'garden-eel', name: 'Garden eel', rarity: 'uncommon', hint: 'Question marks in the sand.', fact: 'A colony all faces the current, and hardly any of them ever leave their holes.' },
    { id: 'pufferfish', name: 'Pufferfish', rarity: 'uncommon', hint: 'Crowd it and it swells.', fact: 'It gulps water to blow up into a ball too big to swallow.' },
    { id: 'trumpetfish', name: 'Trumpetfish', rarity: 'uncommon', hint: 'Is that a stick, standing on its head?', fact: 'It hangs head down among sea whips, or sneaks along behind a bigger fish.' },
    { id: 'seahorse', name: 'Seahorse', rarity: 'rare', hint: 'Pairs hold on tight in tall grass.', fact: 'Partners dance together every morning, and the father carries the young.' },
  ] },
  { title: 'Open water', creatures: [
    { id: 'sardine', name: 'Sardine', rarity: 'common', hint: 'Hundreds that move as one.', fact: 'Each fish watches its nearest neighbours, and a turn runs through the whole ball in a moment.' },
    { id: 'yellowtail', name: 'Yellowtail', rarity: 'common', hint: 'A fast school that may tag along.', fact: 'They patrol the edge of the reef and never stop swimming.' },
    { id: 'cownose-ray', name: 'Cownose ray', rarity: 'uncommon', hint: 'Golden wings in formation.', fact: 'They migrate in schools that can number in the thousands.' },
    { id: 'barracuda', name: 'Barracuda', rarity: 'uncommon', hint: 'Silver, hanging very still.', fact: 'It can hit 40 kilometres an hour, but only for a moment.' },
    { id: 'blacktip-shark', name: 'Blacktip reef shark', rarity: 'uncommon', hint: 'Shy, in the shallows, tips dipped in ink.', fact: 'Most stay on the same small patch of reef for years.' },
    { id: 'turtle', name: 'Green sea turtle', rarity: 'uncommon', hint: 'Has to come up for air, like you.', fact: 'Mothers swim back to the beach where they hatched to lay their own eggs.' },
    { id: 'stingray', name: 'Blue-spotted stingray', rarity: 'uncommon', hint: 'Two eyes in the sand.', above: true, fact: 'It buries itself by flapping sand over its back.' },
    { id: 'eagle-ray', name: 'Spotted eagle ray', rarity: 'rare', hint: 'Stars on its back. Sometimes it flies.', fact: 'It leaps clear of the water, and nobody is sure why.' },
    { id: 'manta-ray', name: 'Manta ray', rarity: 'rare', hint: 'Turns somersaults near the kelp.', fact: 'It loops the loop to stay inside a cloud of plankton while it feeds.' },
    { id: 'hammerhead-shark', name: 'Hammerhead shark', rarity: 'rare', hint: 'A slow parade with very wide faces.', above: true, fact: 'Its wide head can feel the faint electricity of a ray hiding under the sand.' },
    { id: 'tiger-shark', name: 'Tiger shark', rarity: 'legendary', hint: 'Stripes, on a long slow patrol.', fact: 'Its stripes fade as it grows old. It tends to steer clear of dolphins in a group.' },
    { id: 'humpback-whale', name: 'Humpback whale', rarity: 'legendary', hint: 'Follow the outer reef and look for a spout.', fact: 'A calf stays close beside its mother, and drinks hundreds of litres of milk a day.' },
  ] },
  { title: 'Tentacles', creatures: [
    { id: 'moon-jelly', name: 'Moon jelly', rarity: 'common', hint: 'A glowing crowd that goes with the flow.', fact: 'It is about 95 percent water, and has no brain, heart or bones.' },
    { id: 'anemone', name: 'Sea anemone', rarity: 'common', hint: 'Look for clownfish.', fact: 'It is an animal, not a flower, and can creep along on its foot.' },
    { id: 'squid', name: 'Reef squid', rarity: 'uncommon', hint: 'A squadron, hovering in line.', fact: 'It talks in flashes of colour, and can show each side a different message.' },
    { id: 'compass-jelly', name: 'Compass jelly', rarity: 'uncommon', hint: 'Alone, with a pattern to steer by.', fact: 'It starts life as a male and turns female later.' },
    { id: 'cuttlefish', name: 'Cuttlefish', rarity: 'uncommon', hint: 'Hovers low, and dresses in stripes.', fact: 'It has three hearts, green-blue blood and W-shaped pupils.' },
    { id: 'lions-mane-jelly', name: "Lion's mane jelly", rarity: 'rare', hint: 'Lonely, with a great deal of hair.', fact: 'The longest ever measured trailed over 36 metres, longer than a blue whale.' },
    { id: 'octopus', name: 'Octopus', rarity: 'rare', hint: 'That rock looked at you.', fact: 'Most of its nerve cells are in its arms, which can taste what they touch.' },
    { id: 'ammonite', name: 'Ammonite', rarity: 'rare', hint: 'A spiral that should be a fossil.', fact: 'They filled the seas for over 300 million years, and died out with the dinosaurs.' },
    { id: 'nautilus', name: 'Nautilus', rarity: 'legendary', hint: 'Rust-coloured flames, alone near the bottom.', fact: 'It floats by adding gas to the empty rooms of its shell, and swims backward.' },
    { id: 'orthocone', name: 'Orthocone', rarity: 'legendary', hint: 'A spear with arms, older than any shark.', fact: 'Some of these straight-shelled hunters grew longer than a car, some 450 million years ago.' },
  ] },
  { title: 'Shells and claws', creatures: [
    { id: 'mussel', name: 'Mussel', rarity: 'common', hint: 'Blue-black, near the arches.', fact: 'It ties itself down with threads so strong that people copy them to make glue.', pose: [0, 0.2, 0, 0] },
    { id: 'red-crab', name: 'Red rock crab', rarity: 'common', hint: 'Never walks straight.', fact: 'It spreads its claws wide to look bigger than it is.' },
    { id: 'shrimp', name: 'Cleaner shrimp', rarity: 'common', hint: 'All whiskers, and open for business.', fact: 'Fish queue up to have it pick their skin and even their teeth clean.' },
    { id: 'hermit-crab', name: 'Hermit crab', rarity: 'common', hint: 'Its house is second-hand.', fact: 'When a new shell turns up, crabs line up by size and all swap at once.' },
    { id: 'cowrie', name: 'Cowrie', rarity: 'uncommon', hint: 'Polished like porcelain.', fact: 'Its shell was used as money for thousands of years.' },
    { id: 'conch', name: 'Queen conch', rarity: 'uncommon', hint: 'A pink lip and two eyes on stalks.', fact: 'It moves in hops, and can grow back a lost eye.' },
    { id: 'scallop', name: 'Scallop', rarity: 'uncommon', hint: 'Startle one and it claps.', fact: 'It has up to 200 bright blue eyes, each with a mirror in it.', pose: [0, 0.35, 0, 0] },
    { id: 'blue-crab', name: 'Blue crab', rarity: 'uncommon', hint: 'Its back legs are paddles.', fact: 'Its scientific name means "beautiful savoury swimmer".' },
    { id: 'oyster', name: 'Pearl oyster', rarity: 'uncommon', hint: 'Rough outside, rainbow inside.', fact: 'A pearl is its way of wrapping up something that got in and itched.', pose: [0, 0.5, 0, 0] },
    { id: 'lobster', name: 'Lobster', rarity: 'rare', hint: 'Lives alone, dressed in blue.', fact: 'It tastes with its feet and chews with its stomach.' },
    { id: 'giant-clam', name: 'Giant clam', rarity: 'rare', hint: 'Cast a shadow and it shuts.', fact: 'It farms algae in its colourful lips, and can live for a century.' },
    { id: 'horseshoe-crab', name: 'Horseshoe crab', rarity: 'rare', hint: 'A helmet with a spike for a tail.', fact: 'It is closer to spiders than crabs, and has hardly changed in 400 million years.' },
    { id: 'spider-crab', name: 'Spider crab', rarity: 'rare', hint: 'Very long legs, very bad at hide and seek.', fact: 'The Japanese kind can span nearly four metres from claw to claw.' },
  ] },
  { title: 'Starfish', creatures: [
    { id: 'common-star', name: 'Common starfish', rarity: 'common', hint: 'Orange, with five arms.', above: true, fact: 'It pushes its stomach out through its mouth to eat.' },
    { id: 'blue-star', name: 'Blue star', rarity: 'common', hint: 'Slim arms, bright blue.', above: true, fact: 'A single arm can grow into a whole new starfish.' },
    { id: 'brittle-star', name: 'Brittle star', rarity: 'uncommon', hint: 'Stripy arms that never keep still.', above: true, fact: 'It drops an arm to escape, and grows another.' },
    { id: 'cushion-star', name: 'Cushion star', rarity: 'uncommon', hint: 'Pink, spotted and plump.', above: true, fact: 'It is so puffy that its arms almost disappear.' },
    { id: 'feather-star', name: 'Feather star', rarity: 'rare', hint: 'A fern that can swim.', fact: 'Its family is older than the dinosaurs. It walks, clings and dances through the water.' },
    { id: 'sunflower-star', name: 'Sunflower star', rarity: 'rare', hint: 'Too many arms to count.', above: true, fact: 'The fastest starfish: about a metre a minute, on some 15,000 tube feet.' },
    { id: 'crown-of-thorns', name: 'Crown of thorns', rarity: 'rare', hint: 'Look, but do not touch.', above: true, fact: 'It eats coral, and its spines are venomous.' },
  ] },
  { title: 'Above the waves', creatures: [
    { id: 'gull', name: 'Seagull', rarity: 'common', hint: 'Leap, and look up.', fact: 'It can drink sea water, and gets rid of the salt through its nose.' },
    { id: 'flying-fish', name: 'Flying fish', rarity: 'rare', hint: 'Rush a school just under the surface.', fact: 'It can glide for 200 metres, two football pitches.', pose: [0, 1, 0, 0] },
    { id: 'surfer', name: 'Surfer', rarity: 'uncommon', hint: 'Waits for waves off two of the islands.', fact: 'The only animal here that has to pay for its board.' },
  ] },
]

export const CREATURES: ReadonlyMap<string, Creature> =
  new Map(PAGES.flatMap(({ creatures }) => creatures.map((creature) => [creature.id, creature] as const)))
