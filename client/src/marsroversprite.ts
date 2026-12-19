// The Mars rover's sprite (art/prototype/mars/rover.py): solar deck wings, six wheels, the mast at the front. Facing
// east, then west, side by side, W x H art pixels each. Driven on the rover test yard (yardrover.ts), in its practice
// map (roverpaint.ts) and on Mars' map (marsmap.ts); custom.ts loads it as `image`. The Moon keeps its own
// (rovers.ts ROVER_IMAGE).
export const MARS_ROVER = {
  /** its name among custom.ts' images: /assets/buildings/mars-rover.png */
  image: 'mars-rover',
  w: 16,
  h: 11,
  /** its middle (art pixels from a frame's top left): stood over the middle of the tile it is on */
  midX: 8,
  midY: 7,
} as const;
