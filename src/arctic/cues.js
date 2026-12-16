// Arctic biome: the 'tundra' cue channel (docs/ARCTIC-PLAN.md §5 item 5, §9). Air sound as on the plains (spherical spreading plus air
// absorption), plus the through-snow loss of src/arctic/snow.js once when exactly one end of the path is under the snow: a surface alarm
// reaches a lemming in its tunnel weakened by the snow above it, and a lemming's squeak reaches the surface the same way. Fear does not cross
// the snow easily, but a fox's ears do (that half is snow.js canLocate, used by hooks.js). Pure: no DOM, no sim state; the snow comes in
// through env.snowAt, which sim.js sets from the current melt.
import { airAbsorptionDbPerM, salience, registerChannel } from '../fear.js';
import { snowLossAtDb } from './snow.js';
import { CHANNEL } from './ids.js';

export const TUNDRA = Object.freeze({
  SUB_PATH_DB_PER_M: 0.5, // illustrative: extra loss per metre when both ends are under the snow (tunnels bend and are partly blocked; no source)
});

/**
 * Received level (dB) on the tundra channel. from/to carry { x, y, sub }; env.snowAt(x, y) -> a snowpack.at() sample at the current melt
 * (null or absent: no snow). The snow loss is taken at the buried end's position.
 */
export function tundraReceivedLevel(cue, from, to, env = {}) {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  let rl = cue.sl - 20 * Math.log10(Math.max(d, 1)) - airAbsorptionDbPerM(cue.freqKHz) * d;
  const fs = !!from.sub, ts = !!to.sub;
  if (fs !== ts && typeof env.snowAt === 'function') {
    const buried = fs ? from : to;
    const s = env.snowAt(buried.x, buried.y);
    if (s && s.depthCm > 0) rl -= snowLossAtDb(s, cue.freqKHz);
  } else if (fs && ts) rl -= TUNDRA.SUB_PATH_DB_PER_M * d;
  return rl;
}

export function tundraSalience(cue, from, to, env = {}) {
  return salience(tundraReceivedLevel(cue, from, to, env), env.noiseDb);
}

/** Register the 'tundra' channel with fear.js cueStrength(). Not called at import time. */
export function registerTundra() { registerChannel(CHANNEL, tundraSalience); }
