/**
 * tuning is every number that sets how the game feels, in one place. The developer panel (see
 * dev.ts) edits it while the game runs. Metres, seconds and radians, unless the name says otherwise.
 */
export const tuning = {
  swimming: {
    cruiseSpeed: 9.5, sprintSpeed: 18, topSpeed: 30,
    /** How much faster full momentum makes the dolphin, and the seconds it lasts under water. */
    momentumBoost: 0.35, momentumLasts: 8,
    /** How quickly travel follows the nose. Lower drifts more. */
    grip: 3.5,
    steepestClimb: 1.1, climbQuickness: 3.8,
  },
  turning: {
    rate: 1.45,
    /** Seconds of turning hard until the turn is at its tightest, how much tighter that is, and its extra grip. */
    carveAfter: 0.7, carveTighter: 0.8, carveGrip: 2.5,
    bank: 0.75, carveBank: 0.35,
  },
  looping: {
    /** Seconds of climbing or diving hard before the dolphin loops round. */
    patience: 1.2,
    /** Speed over rate is the radius. */
    rate: 3.3, speed: 8.5, grip: 8,
  },
  air: {
    gravity: 14, bend: 0.35,
    /** Radians a second of a flip: at rest, and more for each m/s of the leap and for momentum. */
    flipPace: 3.5, flipPerSpeed: 0.135, flipPerMomentum: 0.2, sprintSpin: 1.14, rollPace: 1.2,
    /** How strongly letting go settles the body to a whole turn. */
    settle: 5,
    /** How far off a landing can be and still be clean. Roll matters less than coming down nose first. */
    cleanFlipDegrees: 50, cleanRollDegrees: 80,
    /** A turn this close to finished counts. */
    nearlyDegrees: 60,
    /** A hop lower than this is over before anything can be done about it, so it is never a belly flop. */
    hop: 1.2,
    /** The most a leap is bent toward a hoop it would only just miss, in m/s. */
    hoopHelp: 5,
  },
  shore: {
    /** How hard the shallows turn the dolphin back, and how fast it slides off dry land. */
    push: 45, slide: 30, turn: 3,
  },
  bumps: {
    clearance: 1.2, bounce: 0.35,
    /** How far above the ground the dolphin starts to glide along it. */
    cushion: 2.5,
    /** Hits faster than this are heard and bounce. Anything softer just slides. */
    hard: 5,
  },
  breath: { lasts: 55, lastsSprinting: 32, refill: 0.8 },
  steering: { fullTurnDegrees: 30, fullClimbDegrees: 24, deadZone: 0.06, quickness: 9 },
  camera: {
    distance: 5.4, distanceTall: 7.4, height: 2.7, lookAhead: 4,
    /** How quickly it catches up, and how quickly and fast it swings round after a turn. */
    follow: 5.5, swing: 11, fastestSwing: 3.8,
    climbShare: 0.85, steepest: 0.95, airDistance: 2.5, lean: 0.07,
    view: 60, viewTall: 74, sprintView: 9,
  },
  feel: {
    /** Seconds the game nearly stops at a hoop, a good landing and a belly flop, so that they can be felt. */
    hoopPause: 0.05, landingPause: 0.07, flopPause: 0.09,
    /** The points a trick needs for that. */
    goodLanding: 250,
  },
  game: { speed: 1 },
}

export type Tuning = typeof tuning
