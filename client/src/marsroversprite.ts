// The Mars rover's sprite (art/prototype/mars/rover.py): solar deck wings, six wheels, the mast at the front. Facing
// east, then west, then the wreck of a lost one east and west, side by side, W x H art pixels each; after them the same
// four at half size (`mini`, for a map zoomed out to half an art pixel a screen pixel). Driven on the rover test yard
// (yardrover.ts), in its practice map (roverpaint.ts) and on Mars' map (marsmap.ts); custom.ts loads it as `image`.
// The Moon keeps its own (rovers.ts ROVER_IMAGE).
export const MARS_ROVER = {
  /** its name among custom.ts' images: /assets/buildings/mars-rover.png */
  image: 'mars-rover',
  w: 16,
  h: 11,
  /** its middle (art pixels from a frame's top left): stood over the middle of the tile it is on */
  midX: 8,
  midY: 7,
  /** the wreck's frames: this many frames on (east, then west) */
  wreck: 2,
  /** the half-size frames: from x on, w x h each, in the same order (east, west, the wreck east, west), their middle */
  mini: { x: 64, w: 8, h: 6, midX: 4, midY: 4 },
} as const;
