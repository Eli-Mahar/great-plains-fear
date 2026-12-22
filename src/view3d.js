// P1-E: 3-D oblique relief view. three.js r128 is read lazily from globalThis.THREE inside createView3D,
// so the pure helpers below import fine in Node. World is Z-up: x east, y north, z up (matches contracts.js).
import { Stratum, Cover, FRAME_MIN, FRAME_MAX, hash2 } from './contracts.js';
import * as R from './render.js';
import { wheelZoomFactor, gestureZoomFactor } from './zoom.js';
import { tuftData, waterFields, WATER_FINE_M, WET_SHORE_M, detailPixels, detailPixelsAmazon, detailPixelsArctic, detailPixelsRiver, detailPixelsDesert, detailPixelsMangrove, detailPixelsTopend, SOIL_NZ, SOIL_COLOR, DETAIL_SIZE, DETAIL_TILE_M, DETAIL_TILE_BIG_M, DETAIL_FINE_FADE_M, DETAIL_BIG_FADE_M } from './texture.js';
import { GRASS_BASE_STEP_M, TREE_TIER_CAP, grassParams, grassTuft, shrubLod, assignTreeTiers, MICRO_TILE_M, MICRO_FADE_M, blurAtEdge, blocksView } from './lod.js';
import { BIOME, UNDERWATER, ARBOREAL, NIVAL, RIVERINE, ARID } from './biome.js';
import * as DS from './desert/scene.js';
import * as MG from './mangrove/scene.js';
import * as TE from './topend/scene.js';
import { Medium as MG_MEDIUM, MEDIUM_OF as MG_MEDIUM_OF, ID as MG_ID, WET_DEPTH_M as MG_WET_M } from './mangrove/ids.js';
import * as RV from './river/scene.js';
import { Medium as RMedium, MEDIUM_OF } from './river/ids.js';
import { cueBlobs as rivCueBlobs } from './river/map.js';
import * as AS from './amazon/scene.js';
import * as AR from './arctic/scene.js';
import { snowpack as arcticSnowpack } from './arctic/terrain.js';
import { SNOW, meltAt } from './arctic/snow.js';
import { RUN_S as ARCTIC_RUN_S } from './arctic/tables.js';
import * as SV from './savanna/scene.js';
import * as RS from './reef/scene.js';
import { linkPhase, LINK } from './overlay.js';
import { naturalColor, grassFor, APPEARANCE, bodyParts, flightPose, coilPose, buildBodyGeometry, buildModelGeometry, decodeModel, MODELS, gaitParams, poseParams, hipHeight } from './look.js';

const CORE_HALF = 100;
const PITCH_MIN = (10 * Math.PI) / 180;
const PITCH_MAX = (85 * Math.PI) / 180;
const DIST_MIN = BIOME === 'mangrove' ? 0.6 : 1.5; // illustrative: closest orbit, m (about 2 mm per pixel), so ground textures and animal figures can be inspected; mangrove: closer (rendering aid), because its crabs are 3 cm
const NEAR_K = 0.03; // illustrative: near clip plane = NEAR_K x orbit distance (within NEAR_RANGE), so close views do not clip the ground
const NEAR_RANGE = [0.03, 1]; // m
const CAM_CLEAR_M = 0.25; // illustrative: the camera never goes lower than this above the ground under it
const TIDAL = BIOME === 'mangrove'; // mangrove delta (local flag; biome.js TIDAL is the same test)
const PYRIC = BIOME === 'topend'; // Top End savanna (local flag; biome.js PYRIC is the same test): fire scars, flames and smoke
const ACACIA = BIOME === 'savanna'; // savanna biome: tree crowns drawn as flat-topped acacias
const ACACIA_FLAT = SV.ACACIA.flat, ACACIA_SPREAD = SV.ACACIA.spread; // crown height and width factors for the umbrella shape (savanna/scene.js)
const EMERGENT_BLOCK_K = 0.45; // illustrative (amazon): an emergent crown hides the followed animal only when the sight line passes within this x its crown radius of the crown centre
const EMERGENT_THIN_K = 0.4; // illustrative (amazon): a blocking emergent keeps a tuft this fraction of its size (its first few lobes), trunk and buttresses stay
const FOLLOW_HZ = 3; // illustrative: how fast the followed orbit target catches up with the animal (per second)
const FOLLOW_VEL_HZ = 4; // illustrative: smoothing of the followed animal's velocity, which the target leads by 1 / FOLLOW_HZ s (no steady lag)
const LIFT_SETTLE_HZ = 1.2; // illustrative: once following stops, the orbit target glides back down to the ground at this rate
const DIST_MAX = 3000; // illustrative: the 2 km frame needs about 2.5 km of orbit distance to fit (was 1500 for the 1 km frame)
const FOCUS_MS = 600;
const MAX_ERR_MSG = '3-D view needs WebGL, which this browser has turned off.';

// All values below are illustrative (hand-set for legibility, not measured) unless a RESEARCH.md section is cited.
const SKIRT_ERR_M = 2; // illustrative: max real-metre gap between the 1 m core and 10 m frame surfaces (mounds, wallows, veg <= 2 m); skirts drop this x exaggeration
const FRAME_CELL_M = 2.5; // illustrative: mesh cell over the central 1 km (rings 0-4; Upgrade 1: was 5 m, before that 10 m)
const INNER_HALF_M = 500; // m: half-width of the original 1 km frame, meshed at FRAME_CELL_M; the rest of the 2 km frame is the outer mesh
const OUTER_CELL_M = 10; // illustrative: mesh cell over the outer range (rings 5-9), the same as its 2-D level of detail; 4x fewer vertices per area than 5 m, 16x fewer than 2.5 m
const OUTER_MORPH_BAND_M = OUTER_CELL_M; // illustrative: inner-frame edge geomorph band, one outer cell, so the two meshes meet without cracks
const APRON_R_M = 2600; // illustrative: natural look only, base terrain (no features, no animals) drawn out to this radius so the square frame sits in a round, fog-faded landscape instead of ending at a cliff
const APRON_CELL_M = 40; // illustrative: apron mesh cell; it is only ever seen at a distance
const APRON_BAND_M = 45; // illustrative: half-width of the floodplain band carried on from each creek exit (the frame's floodplain is up to 40 m)
const APRON_CUT_M = 2; // illustrative: how far the band sits below the upland at its centre
const APRON_MEANDER_M = 70; // illustrative: sideways swing of the extended creek line
const APRON_MEANDER_LEN_M = 240; // illustrative: metres per radian of that swing
const APRON_TREE_STEP_M = 14; // illustrative: spacing of scenery cottonwoods along the extension
const APRON_TREE_SHARE = 0.55; // illustrative: share of tree slots filled (groves and gaps)
const GRASS_CLEAR_M = [1.2, 3]; // illustrative: around a followed animal the grass is pressed down, fully within the first radius, easing to true height at the second (a viewing aid, so a fox is not lost behind true-height tufts)
const GRASS_CLEAR_MIN = 0.15; // illustrative: share of true height left at the centre of that clearing
const GRASS_CLEAR_DIST_M = 60; // illustrative: the clearing only opens when the camera is nearer than this
const EDGE_LINE_OPACITY = 0.22; // illustrative: the faint line on the ground where the model ends and scenery begins
const COARSE_CELL_M = 20; // illustrative: the placeholder terrain mesh shown while the real meshes are built (about 10,000 vertices over the 2 km frame)
const TERRAIN_SLICE_MS = [8, 40]; // illustrative: milliseconds of terrain building per drawn frame: half the last frame time, kept between these (a slow renderer, SwiftShader or a weak GPU, gets longer slices so the build still ends within seconds)
/** Time slice for the terrain build, ms, from the last frame time dtSec (s). Pure; within TERRAIN_SLICE_MS and nondecreasing in dtSec. */
export function terrainSliceMs(dtSec) {
  const ms = 0.5 * 1000 * (Number.isFinite(dtSec) ? dtSec : 0);
  return Math.min(TERRAIN_SLICE_MS[1], Math.max(TERRAIN_SLICE_MS[0], ms));
}
const TERRAIN_CHUNK_ROWS = 4; // illustrative: grid rows between the build's yield points
const CORE_CELL_M = 0.5; // illustrative: 1 m core mesh halved (Upgrade 1) so 1-2.5 m burrow mounds get several vertices across
const CORE_MORPH_BAND_M = FRAME_CELL_M; // illustrative: core-edge geomorph band, one frame cell
const SURFACE_VEG_CAP_M = 2; // illustrative: below this height veg is part of the surface mesh; taller trees are instanced crowns
const TREE_H_EXAG = 0.4; // illustrative: tree height scale = 1 + 0.4 (k - 1), so trees rise with, but less than, terrain relief
const TREE_TRUNK_FRAC = 0.5; // illustrative: fraction of tree height that is bare trunk
const TREE_TRUNK_R_M = 0.9; // illustrative: cottonwood trunk radius (real 0.5-1 m), meters
const SNAG_TRUNK_R_FRAC = 0.8; // illustrative: snag trunk radius as a fraction of the feature footprint r
const BASE_TREE_R_M = 5; // illustrative: crown radius for riparian-tree cells that no cottonwood feature covers (PLAN: crown r 4-8 m)
const BASE_TREE_JITTER_M = 2.5; // illustrative: deterministic jitter of those crowns off the 10 m grid
const TREE_CAP = ARBOREAL ? 6144 : RIVERINE ? 8192 : 2048; // amazon: emergents, about 2,200 procedural canopy crowns and about 2,000 apron crowns (src/amazon/scene.js canopyTrees)
const ANIMAL_MIN_ANGLE = 0.006; // illustrative: marker radius >= 0.006 x camera distance (about 3 px at 800 px tall)
const OUTLINE_SCALE = 1.35; // illustrative: dark hull around each marker
const ANIMAL_CAP = 4096;
const PICK_MIN_PX = 10; // illustrative: smallest click target around an animal, CSS px
const PICK_GROW = 1.5; // illustrative: click target = 1.5 x the animal's on-screen radius once it is larger than the minimum
const RING_SCALE = 4; // illustrative: selection ring diameter = 4 x the drawn animal radius
const FEAR_CLEAR_K = 1.3; // illustrative: the gauge's inner track edge (0.6 of its radius) lies at least 0.6 x 1.3 x the body radius passed in (0.85 x length) = 0.66 body lengths out, clear of a body half a length wide
const FEAR_POOL_FADE = [0.6, 3]; // illustrative: the gauge's tinted pool fades in as the floor radius (FEAR_MIN_ANGLE x distance) grows from 0.6 to 3 x the body radius: off in a close view, so a small animal is never tinted over
const FEAR_MIN_ANGLE = 0.02; // illustrative: fear gauge radius >= 0.02 x camera distance (about 11 px at 450 px tall), so it reads from orbit
// Natural look (Upgrade 1; look.js). All illustrative rendering choices.
const NAT_MIN_LEN_ANGLE = 0.008; // body length >= 0.008 x camera distance (about 8 px at 800 px tall), so far animals stay visible (young: times their size scale, about 3-6 px)
const TUFT_HUE_SWING = 0.25; // illustrative: per-tuft red shift toward straw (blue falls faster), +-12 percent
const GRASS_CAP = 40000; // tufts drawn around the camera (lod.js: density falls with camera distance, no hard edge)
const LOD_REBUILD_FRAC = 0.08; // illustrative: vegetation LOD is rebuilt once the camera has moved this fraction of the grass radius
const TERRAIN_COLOR_BAND_M = 24; // illustrative: width over which the sharp core's vertex colour blends into the frame mesh's softer colour
const TERRAIN_COLOR_BLUR_M = 5; // m: blur radius of the 2.5 m frame mesh's colour (2 cells), what the core blends toward
const MELT_REBUILD = 0.01; // illustrative (arctic): the grass and shrubs are re-placed in the snow once the melt fraction has moved this far
const RV_SURF = 180; // river water-surface elevation (river/ids.js LAYOUT.WATER_SURFACE_M)
const RV_SINK = { 'american-beaver': 0.32, 'northern-map-turtle': 0.1, 'double-crested-cormorant': 0.22 }; // illustrative (river): share of the body length a swimming surface animal sits below the waterline
const SHRUB_STEP_M = 3; // m: grid step for shrub instances over SHRUB cover
const SHADOW_MAP = 2048;
const SKY = PYRIC ? TE.SKY : TIDAL ? MG.SKY : ARID ? DS.SKY : RIVERINE ? RV.SKY : UNDERWATER ? RS.SKY : NIVAL ? AR.SKY : ARBOREAL ? AS.SKY : ACACIA ? SV.SKY : { top: '#6f9ccc', mid: '#a9c3db', horizon: '#dfe4e2' };
const FOG_COLOR = PYRIC ? TE.FOG_COLOR : TIDAL ? MG.FOG_COLOR : ARID ? DS.FOG_COLOR : RIVERINE ? RV.FOG_COLOR : UNDERWATER ? RS.FOG_COLOR : NIVAL ? AR.FOG_COLOR : ARBOREAL ? AS.FOG_COLOR : ACACIA ? SV.FOG_COLOR : 0xd9dfde;
const TRUNK_COLOR = 0x6b5a45; // illustrative
const SNAG_COLOR = 0x9a9a92; // illustrative
const MARKER_COLORS = { // illustrative: neutral bright tones by stratum, never the terrain ramp
  [Stratum.BURROW]: 0xf2efe6,
  [Stratum.GROUND]: 0xf2efe6,
  [Stratum.GRASS]: 0xf7ecb8,
  [Stratum.SHRUB_RIPARIAN]: 0xe6dcf5,
  [Stratum.AIR]: 0xdaf3f7,
};
// Natural-look animation (vertex shaders below; rendering only, nothing feeds the model).
const WIND_DIR = [0.94, 0.34]; // illustrative: the model has no wind direction, so grass leans toward east-northeast (a westerly)
const GRASS_SWAY_BASE = 0.01; // illustrative: tip sway per metre of blade height in calm air
const GRASS_SWAY_PER_MS = 0.03; // illustrative: extra tip sway per metre of blade height for each m/s of model wind
const GRASS_SWAY_MAX = 0.4; // illustrative: cap (reached at about 13 m/s, above the 12 m/s slider maximum)
const GUST_K = 0.08; // illustrative: gust wave number along the wind, rad/m (about 80 m between gust fronts)
const GUST_W = 1.1; // illustrative: gust wave angular speed, rad/s
const FLUTTER_W = 3.7; // illustrative: fast cross-wind flutter, rad/s
const SPEED_SMOOTH_HZ = 4; // illustrative: ground-speed smoothing for gait (per second), hides frame-to-frame jitter
const AMP_SMOOTH_HZ = 3; // illustrative: gait / flap amplitude easing per second, so a walker settles and a raptor eases into a glide
const MOTION_JUMP_M = 20; // illustrative: a move longer than this in one frame is a respawn or reset, not a sprint
const BODY_CAP = 512; // instances per species-and-pose mesh
const POSE_SMOOTH_HZ = 3; // illustrative: head, tail, pitch and wing-tuck easing per second, so a state change never pops
const POSE_DROP_HZ = 1.6; // illustrative: body lowering (lying down, getting up) is slower than a head dip
const POSE_STRIKE_HZ = 14; // illustrative: a pounce or strike snaps into its pose
const BOUND_TUCK_HZ = 25; // illustrative: wing fold and spread easing in flight, fast enough for a 0.1 s flap-bound
const HEADING_EASE_HZ = 26; // illustrative: drawn heading eases toward the sim heading at this rate (0.35 of the way per frame at 60 fps, any frame rate)
// Default vertical exaggeration per look. Natural is true scale so the creek cut (4-6 m, PLAN §4) reads as a real bank,
// not a canyon; data colours keep 3x so 0.3 m burrow mounds and short vegetation stay legible (illustrative).
const LOOK_RELIEF = { natural: 1, data: 3 };

// ---------- pure helpers ----------

/**
 * Replace whole shader chunks (e.g. '#include <begin_vertex>') in a GLSL source. Returns the new source, or null if any
 * chunk is missing (three.js changed its chunks), so the caller can keep the unanimated shader rather than break it.
 * @param {string} src @param {Array<[string, string]>} pairs [chunk, replacement]
 */
export function injectChunks(src, pairs) {
  for (const [chunk] of pairs) if (typeof src !== 'string' || !src.includes(chunk)) return null;
  let out = src;
  for (const [chunk, rep] of pairs) out = out.replace(chunk, rep);
  return out;
}

const f1 = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v)); // GLSL float literal

// Grass: blade tips lean down-wind in a travelling gust wave plus a small cross-wind flutter. Offset in world space,
// after the instance matrix (the grass mesh itself sits at the origin), so every tuft leans the same way whatever its yaw.
const GRASS_HEAD = `
uniform float uTime;
uniform float uWind;
uniform vec2 uWindDir;
uniform vec3 uClear;
`;
const GRASS_PROJECT = `
vec4 mvPosition = vec4( transformed, 1.0 );
float gpfH = 1.0;
vec2 gpfP = vec2( 0.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  gpfH = length( instanceMatrix[ 2 ].xyz );
  gpfP = instanceMatrix[ 3 ].xy;
#endif
if ( uClear.z > 0.0 ) {
  float gpfK = mix( ${f1(GRASS_CLEAR_MIN)}, 1.0, smoothstep( ${f1(GRASS_CLEAR_M[0])}, ${f1(GRASS_CLEAR_M[1])}, distance( gpfP, uClear.xy ) ) );
  #ifdef USE_INSTANCING
    mvPosition.z = instanceMatrix[ 3 ].z + ( mvPosition.z - instanceMatrix[ 3 ].z ) * gpfK;
  #endif
  gpfH *= gpfK;
}
float gpfGust = 0.5 + 0.5 * sin( dot( gpfP, uWindDir ) * ${f1(GUST_K)} - uTime * ${f1(GUST_W)} );
float gpfFlut = sin( uTime * ${f1(FLUTTER_W)} + gpfP.x * 1.7 + gpfP.y * 2.3 );
float gpfA = uWind * gpfH * position.z * position.z;
vec2 gpfD = uWindDir * gpfA * ( 0.4 + 0.6 * gpfGust ) + vec2( -uWindDir.y, uWindDir.x ) * gpfA * 0.25 * gpfFlut;
mvPosition.xy += gpfD;
mvPosition.z -= 0.5 * dot( gpfD, gpfD ) / max( gpfH, 0.01 );
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

// Natural-look terrain shader (patched into a Lambert material; see patchTerrain). Lambert lights per vertex, so the fragment
// work is albedo only (detail map, slope soil, damp shore, water tint) plus a hand-added sun glint and sky sheen on water.
// Every constant is illustrative (rendering, not model). The soil weight mirrors slopeSoilWeight() in texture.js.
const DETAIL_HUGE_M = 137; // illustrative: far-range detail tile, crossfaded in as the 29 m tile fades out, so distant ground is never flat
const DETAIL_HUGE_FADE_M = [1500, 4000]; // illustrative: and out again, where fog has taken over
const DETAIL_AMP = PYRIC ? { fineR: 0.5, fineG: 0.32, bigR: 0.12, bigG: 0.28, microR: 0.5, microG: 0.3, huge: 0.26 } : TIDAL ? { fineR: 0.5, fineG: 0.34, bigR: 0.1, bigG: 0.26, microR: 0.5, microG: 0.3, huge: 0.24 } : ARID ? { fineR: 0.55, fineG: 0.3, bigR: 0.1, bigG: 0.22, microR: 0.55, microG: 0.3, huge: 0.28 } : NIVAL ? { fineR: 0.35, fineG: 0.4, bigR: 0.12, bigG: 0.3, microR: 0.4, microG: 0.35, huge: 0.25 } : ARBOREAL ? { fineR: 0.6, fineG: 0.4, bigR: 0.2, bigG: 0.25, microR: 0.5, microG: 0.3, huge: 0.2 } : { fineR: 0.3, fineG: 0.35, bigR: 0.12, bigG: 0.25, microR: 0.4, microG: 0.3, huge: 0.2 }; // illustrative: multiplier swing of each detail channel
const AMAZON_FAR_TILE_M = 530; // illustrative (amazon): far mottling tile (the detail map repeats every 530 m, features of tens of metres)
const AMAZON_MID_TILE_M = 97; // illustrative (amazon): mid-range mottling tile
const AMAZON_FAR_AMP = 0.5; // illustrative (amazon): brightness swing of the mid and far mottling
const AMAZON_FAR_DAMP = 0.35; // illustrative (amazon): how far the darkest lumps tend toward damp mossy olive
const SPECK_SOIL_MIX = 0.35; // illustrative: how far a bare-soil speck pulls the colour toward soil
const WET_DARKEN = 0.5; // illustrative: damp ground near water is up to this much darker
const WATER_DEEP = NIVAL ? AR.WATER_RGB.deep : ARBOREAL ? AS.WATER_RGB.deep : ACACIA ? SV.WATER_DEEP : [0.12, 0.25, 0.3]; // amazon: turbid brown-olive whitewater // illustrative: open-water albedo, darker and bluer than the ground-cover tint
const WATER_SHALLOW = NIVAL ? AR.WATER_RGB.shallow : ARBOREAL ? AS.WATER_RGB.shallow : ACACIA ? SV.WATER_SHALLOW : [0.27, 0.36, 0.33]; // illustrative: water right at the shore, bed showing through
const SKY_SHEEN = NIVAL ? AR.WATER_RGB.sheen : ARBOREAL ? AS.WATER_RGB.sheen : ACACIA ? SV.SKY_SHEEN : [0.55, 0.68, 0.82]; // illustrative: sky colour the water reflects at grazing angles
const SUN_GLINT = 1.6; // illustrative: sun highlight strength on water
const SNOW_SEAM_BLEND_M = 200; // illustrative (arctic): the 5 m frame snow field eases into the 40 m apron field over this many metres inside the frame edge, so their seam does not show
const SNOW_WARP_M = 14; // illustrative (arctic): peak shift of the snow lookup point (about +-7 m), so snow edges wander
const SASTRUGI_ALONG_M = 70; // illustrative (arctic): one detail tile of sastrugi spans this far along the wind
const SASTRUGI_ACROSS_M = 16; // illustrative (arctic): and this far across it (about 0.8 m between crests)
const SASTRUGI_AMP = 0.09; // illustrative (arctic): brightness swing of the sastrugi
const RIPPLE_SLOPE = 0.06; // illustrative: peak ripple normal tilt (rise per metre), calm surface
const glslVec3 = (a) => `vec3( ${a.map(f1).join(', ')} )`;
// Soil albedo: the plains' tan-brown, or in the savanna red lateritic earth that turns to pale river sand on damp ground (the creek banks).
const SOIL_GLSL = PYRIC ? glslVec3(TE.SOIL_RGB) : TIDAL ? glslVec3(MG.SOIL_RGB) : ARID ? glslVec3(DS.SOIL_RGB) : RIVERINE ? glslVec3(RV.SOIL_RGB) : UNDERWATER ? glslVec3(RS.SOIL) : NIVAL ? glslVec3(AR.GROUND.GRAVEL_SOIL) : ARBOREAL
  ? `mix( ${glslVec3(AS.GROUND.CLAY)}, ${glslVec3(AS.GROUND.MUD)}, smoothstep( 0.05, 0.5, gpfWat.y ) )` // amazon: red-brown clay, muddy near water
  : ACACIA
  ? `mix( ${glslVec3(SV.SOIL_LATERITE)}, ${glslVec3(SV.SOIL_SAND)}, smoothstep( ${f1(SV.SAND_WET[0])}, ${f1(SV.SAND_WET[1])}, gpfWat.y ) )`
  : glslVec3(SOIL_COLOR);
// Reef rock and coral texture (UNDERWATER only): world-space value noise, three octaves for brightness plus coral colour patches. Deterministic, no images.
const REEF_NOISE_GLSL = UNDERWATER ? `
float gpfH3( vec3 p ) { p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float gpfN3( vec3 x ) {
  vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( gpfH3( i ), gpfH3( i + vec3( 1, 0, 0 ) ), f.x ), mix( gpfH3( i + vec3( 0, 1, 0 ) ), gpfH3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( gpfH3( i + vec3( 0, 0, 1 ) ), gpfH3( i + vec3( 1, 0, 1 ) ), f.x ), mix( gpfH3( i + vec3( 0, 1, 1 ) ), gpfH3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
vec3 gpfRock( vec3 col, vec3 p ) {
  float n = ( gpfN3( p * ${f1(RS.ROCK_TEX.scales[0])} ) - 0.5 ) * ${f1(RS.ROCK_TEX.amps[0])} + ( gpfN3( p * ${f1(RS.ROCK_TEX.scales[1])} ) - 0.5 ) * ${f1(RS.ROCK_TEX.amps[1])} + ( gpfN3( p * ${f1(RS.ROCK_TEX.scales[2])} ) - 0.5 ) * ${f1(RS.ROCK_TEX.amps[2])};
  float pm = smoothstep( ${f1(RS.ROCK_TEX.patchLo)}, ${f1(RS.ROCK_TEX.patchHi)}, gpfN3( p * ${f1(RS.ROCK_TEX.patchScale)} + 7.3 ) );
  float which = gpfN3( p * 0.45 + 3.1 );
  vec3 pc = which < 0.4 ? ${glslVec3(RS.ROCK_TEX.patch[0])} : which < 0.7 ? ${glslVec3(RS.ROCK_TEX.patch[1])} : ${glslVec3(RS.ROCK_TEX.patch[2])};
  col = mix( col, pc * ( 0.8 + 0.4 * dot( col, vec3( 0.33 ) ) ), pm * ${f1(RS.ROCK_TEX.patchMix)} );
  return col * ( 1.0 + n );
}` : '';
// Arctic snow surface (NIVAL only). The sim's melt model (snow.js: depth = d0 * (1 - (melt / tOut)^shape) until tOut, then bare) is evaluated per
// fragment from a snow-field texture (R = d0, G = tOut; src/arctic/scene.js buildSnowField), so the snow thins, goes patchy and leaves the ridges
// first as uMelt rises. Relief shading and the blue of deep snow come from four depth probes round the fragment. uXray ghosts the snow.
const SNOW_F_HEAD = NIVAL ? `
uniform float uMelt;
uniform float uXray;
uniform sampler2D uSnowTex;
uniform vec4 uSnowT; // frame field: x0, y0, cell, n
uniform sampler2D uSnowTexA;
uniform vec4 uSnowTA; // apron field
vec2 gpfSnowRaw( vec2 p ) {
  vec2 q = ( p - uSnowT.xy ) / ( uSnowT.z * uSnowT.w );
  vec2 qa = ( p - uSnowTA.xy ) / ( uSnowTA.z * uSnowTA.w );
  vec2 e = min( q, 1.0 - q ) * ( uSnowT.z * uSnowT.w ); // metres inside the frame field's edge
  float ed = min( e.x, e.y );
  if ( ed <= 0.0 ) return texture2D( uSnowTexA, qa ).rg;
  vec2 f = texture2D( uSnowTex, q ).rg;
  if ( ed >= ${f1(SNOW_SEAM_BLEND_M)} ) return f;
  return mix( texture2D( uSnowTexA, qa ).rg, f, smoothstep( 0.0, ${f1(SNOW_SEAM_BLEND_M)}, ed ) ); // the 5 m frame field eases into the 40 m apron field, so no seam shows where they meet
}
float gpfSnowDepth( vec2 p ) { // metres, at the current melt
  vec2 s = gpfSnowRaw( p );
  float t = max( s.y, 0.02 );
  return uMelt >= t ? 0.0 : s.x * ${f1(SNOW.MAX_CM / 100)} * ( 1.0 - pow( uMelt / t, ${f1(SNOW.MELT_SHAPE)} ) );
}` : '';
const SNOW_F_BLOCK = NIVAL ? `
  { // arctic snow over the ground colour (see SNOW_F_HEAD)
    vec2 sp0 = vGpfW.xy;
    // domain warp: the snow edge round ridges and drifts wanders instead of following the model's straight bands (visual only, a few metres)
    vec2 sp = sp0 + vec2( texture2D( uGpfDetail, sp0 / 331.0 + 0.41 ).g - 0.5, texture2D( uGpfDetail, sp0 / 413.0 + 0.77 ).g - 0.5 ) * ${f1(SNOW_WARP_M)};
    float dc = gpfSnowDepth( sp );
    float dxp = gpfSnowDepth( sp + vec2( ${f1(AR.SNOW_LOOK.PROBE_M)}, 0.0 ) ), dxm = gpfSnowDepth( sp - vec2( ${f1(AR.SNOW_LOOK.PROBE_M)}, 0.0 ) );
    float dyp = gpfSnowDepth( sp + vec2( 0.0, ${f1(AR.SNOW_LOOK.PROBE_M)} ) ), dym = gpfSnowDepth( sp - vec2( 0.0, ${f1(AR.SNOW_LOOK.PROBE_M)} ) );
    vec2 sgrad = vec2( dxp - dxm, dyp - dym ) / ${f1(2 * AR.SNOW_LOOK.PROBE_M)};
    vec3 sl = normalize( uGpfSun );
    float pn = ( ( d4.g - 0.5 ) * 0.9 + ( d2.g - 0.5 ) * 0.7 + ( d1.g - 0.5 ) * 0.3 * fadeF ) * ${f1(AR.SNOW_LOOK.PATCH_AMP_M)};
    float cover = smoothstep( ${f1(AR.SNOW_LOOK.COVER_LO_M)}, ${f1(AR.SNOW_LOOK.COVER_HI_M)}, dc + pn );
    float iceF = 1.0 - smoothstep( ${f1(AR.ICE_MELT[0])}, ${f1(AR.ICE_MELT[1])}, uMelt );
    float ice = gpfWaterMask * iceF;
    cover *= 1.0 - gpfWaterMask * ( 1.0 - iceF ); // the snow on a lake goes with its ice
    col = mix( col, ${glslVec3(AR.ICE_RGB)} * ( 0.94 + 0.12 * d2.g ), ice * ( 1.0 - 0.6 * uXray ) );
    vec3 sc = ${glslVec3(AR.SNOW_LOOK.RGB)};
    sc = mix( sc, ${glslVec3(AR.SNOW_LOOK.SHADE_RGB)}, 0.6 * clamp( dc / ${f1(AR.SNOW_LOOK.BLUE_DEPTH_M)}, 0.0, 1.0 ) );
    sc *= clamp( 1.0 - ${f1(AR.SNOW_LOOK.BUMP_K)} * dot( sgrad, sl.xy ) / max( sl.z, 0.3 ), 0.55, 1.35 );
    vec2 wd = vec2( ${f1(Math.cos(SNOW.WIND_TO_RAD))}, ${f1(Math.sin(SNOW.WIND_TO_RAD))} );
    float rip = texture2D( uGpfDetail, vec2( dot( sp0, wd ), dot( sp0, vec2( -wd.y, wd.x ) ) + ( d4.g - 0.5 ) * 3.0 ) / ${f1(DETAIL_TILE_M)} + 0.29 ).a;
    // sastrugi: wind-carved ridges, long along the wind, wavy across it, patchy in strength (the detail map's ripple channel, stretched and warped)
    vec2 wn = vec2( -wd.y, wd.x );
    float wv = ( d4.g - 0.5 ) * 8.0 + ( d2.g - 0.5 ) * 0.6;
    float sas = texture2D( uGpfDetail, vec2( dot( sp0, wd ) / ${f1(SASTRUGI_ALONG_M)}, ( dot( sp0, wn ) + wv ) / ${f1(SASTRUGI_ACROSS_M)} ) + 0.53 ).a;
    float sasMask = smoothstep( 0.3, 0.75, d4.g ) * ( 0.4 + 0.6 * smoothstep( 0.02, 0.3, dc ) );
    sc *= 1.0 + ${f1(SASTRUGI_AMP)} * ( sas - 0.5 ) * 2.0 * sasMask * ( 1.0 - smoothstep( 80.0, 500.0, gpfDist ) );
    sc *= 1.0 + ${f1(AR.SNOW_LOOK.RIPPLE)} * ( rip - 0.5 ) * 2.0 * fadeF + 0.1 * ( d1.g - 0.5 ) * fadeF + 0.06 * ( d3.g - 0.5 ) * fadeM;
    sc += ${f1(AR.SNOW_LOOK.SPARKLE)} * max( d1.r - 0.9, 0.0 ) * fadeF;
    vec3 normalCol = mix( col, sc, cover );
    float gdepth = clamp( dc / 1.6, 0.0, 1.0 );
    vec3 gcol = mix( ${glslVec3(AR.SNOW_LOOK.GHOST_SHALLOW)}, ${glslVec3(AR.SNOW_LOOK.GHOST_DEEP)}, gdepth );
    float cph = dc / ${f1(AR.SNOW_LOOK.CONTOUR_M)};
    float cw = clamp( length( sgrad ) / ${f1(AR.SNOW_LOOK.CONTOUR_M)} * gpfDist * 0.0016, 0.004, 0.4 );
    float cline = ( 1.0 - smoothstep( 0.0, cw, abs( fract( cph + 0.5 ) - 0.5 ) ) ) * step( 0.04, dc );
    vec3 xcol = mix( col * ${f1(AR.SNOW_LOOK.XRAY_GROUND_LIFT)}, gcol, cover * ${f1(AR.SNOW_LOOK.XRAY_ALPHA)} );
    xcol = mix( xcol, ${glslVec3(AR.SNOW_LOOK.GHOST_DEEP)}, cline * 0.7 * cover );
    col = mix( normalCol, xcol, uXray );
    gpfWaterMask *= 1.0 - ice * ( 1.0 - uXray );
  }` : '';
const TERRAIN_V_HEAD = `
attribute vec2 aWater;
varying vec3 vGpfW;
varying vec3 vGpfV;
varying vec3 vGpfN;
varying vec2 vGpfWater;
`;
const TERRAIN_V_POST = `#include <project_vertex>
vGpfW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vGpfV = mvPosition.xyz;
vGpfN = objectNormal;
vGpfWater = aWater;
`;
const TERRAIN_F_HEAD = `
uniform sampler2D uGpfDetail;
uniform float uTime;
uniform vec3 uGpfSun;
varying vec3 vGpfW;
varying vec3 vGpfV;
varying vec3 vGpfN;
varying vec2 vGpfWater;
uniform sampler2D uGpfWaterTex; // fine shore fields of the 10 m outer mesh (R water, G wet), nodes every uGpfWaterT.z m from uGpfWaterT.xy
uniform vec4 uGpfWaterT;
${RIVERINE ? 'uniform float uRivSurf;\nuniform float uRivCut;' : ''}
${TIDAL ? 'uniform float uTideZ;' : ''}
${PYRIC ? 'uniform sampler2D uBurnTex;\nuniform vec4 uBurnT;\nuniform float uBurnOn;\nfloat gpfGlow = 0.0;' : ''}
vec2 gpfWat; // (water, wet) at this fragment: the vertex fields, or for a mesh that carries -1 the fine texture
float gpfWaterMask;
vec3 gpfRippleN;
${UNDERWATER ? REEF_NOISE_GLSL : ''}
${SNOW_F_HEAD}
// Sum of three travelling sine ripples; the gradient is analytic, so no extra texture fetches.
vec3 gpfRipple( vec2 p, float t ) {
  vec2 g = vec2( 0.0 );
  vec2 d1 = vec2( 0.8, 0.6 ), d2 = vec2( -0.5, 0.86 ), d3 = vec2( 0.96, -0.28 );
  g += d1 * cos( dot( p, d1 ) * 2.3 + t * 1.1 ) * 1.0;
  g += d2 * cos( dot( p, d2 ) * 3.7 - t * 1.6 ) * 0.7;
  g += d3 * cos( dot( p, d3 ) * 6.1 + t * 2.3 ) * 0.4;
  g *= ${f1(RIPPLE_SLOPE)} / 2.1;
  return normalize( vec3( -g, 1.0 ) );
}
`;
// Reef seabed (UNDERWATER only): light loses red first with depth below the surface (z = 0) and tends toward deep blue-green, and a slow moving
// caustic pattern of bright ridges plays over the seabed, fading out with depth. A moving sum of sines, no texture fetches. Constants: reef/scene.js.
const REEF_F_WATER = UNDERWATER ? `
  {
    float gpfDep = max( -vGpfW.z, 0.0 );
    vec2 cp = vGpfW.xy * ${f1(RS.CAUSTIC.scale)};
    float s1 = sin( cp.x * 1.3 + uTime * ${f1(RS.CAUSTIC.speed)} + sin( cp.y * 0.9 + uTime * 0.4 ) * 1.4 );
    float s2 = sin( cp.y * 1.7 - uTime * ${f1(RS.CAUSTIC.speed * 0.8)} + sin( cp.x * 1.1 - uTime * 0.3 ) * 1.2 );
    float s3 = sin( ( cp.x + cp.y ) * 0.8 + uTime * 0.3 );
    float caus = pow( max( ( s1 + s2 + s3 ) / 3.0 + 0.25, 0.0 ), 2.0 );
    float cfade = ( 1.0 - smoothstep( 1.0, ${f1(RS.CAUSTIC.fadeDepthM)}, gpfDep ) ) * ( 1.0 - smoothstep( ${f1(RS.CAUSTIC.fadeDistM[0])}, ${f1(RS.CAUSTIC.fadeDistM[1])}, gpfDist ) ); // 1.15.10: the ridges (6-9 m apart) alias into stripes once a pixel spans one, so they fade out with distance
    col *= 1.0 + ${f1(RS.CAUSTIC.strength)} * 2.0 * caus * cfade;
    col *= exp( -${glslVec3(RS.ABSORB.rgb)} * gpfDep );
    col = mix( col, ${glslVec3(RS.ABSORB.deep)}, ( 1.0 - exp( -gpfDep * 0.04 ) ) * 0.45 );
  }` : '';
// Reef rock: where the albedo is a dark, non-green rock colour (not bright sand, not seagrass green), texture it in place.
const REEF_F_ROCK = UNDERWATER ? `
  {
    float gpfL = dot( col, vec3( 0.3, 0.55, 0.15 ) );
    float rw = ( 1.0 - smoothstep( 0.6, 0.76, gpfL ) ) * ( 1.0 - smoothstep( 0.03, 0.1, col.g - col.r ) ) * ( 1.0 - gpfWaterMask );
    col = mix( col, gpfRock( col, vGpfW ), rw * ( 1.0 - smoothstep( 120.0, 400.0, gpfDist ) * 0.7 ) );
  }` : '';
// River (RIVERINE only): sand ripples on pale sand (the detail map's alpha), then the bed below the water surface takes the turbid water's colour with depth.
const RIV_F_BLOCK = RIVERINE ? `
  {
    float gpfSand = smoothstep( 0.5, 0.6, col.r ) * smoothstep( -0.02, 0.04, col.r - col.g );
    float gpfRip = texture2D( uGpfDetail, vGpfW.xy / 9.0 ).a;
    col *= 1.0 + ( gpfRip - 0.5 ) * 0.3 * gpfSand * fadeF;
  }${RV.BED_GLSL}` : '';
const TERRAIN_F_ALBEDO = `#include <color_fragment>
{
  float gpfDist = length( vGpfV );
  vec3 gpfN = normalize( vGpfN );
  gpfWat = vGpfWater.x < -0.5 ? texture2D( uGpfWaterTex, ( vGpfW.xy - uGpfWaterT.xy ) / uGpfWaterT.z / uGpfWaterT.w + 0.5 / uGpfWaterT.w ).rg : vGpfWater;
  vec3 d1 = texture2D( uGpfDetail, vGpfW.xy / ${f1(DETAIL_TILE_M)} ).rgb;
  vec3 d2 = texture2D( uGpfDetail, vec2( vGpfW.y, -vGpfW.x ) / ${f1(DETAIL_TILE_BIG_M)} + 0.37 ).rgb;
  vec3 d3 = texture2D( uGpfDetail, vec2( vGpfW.x * 0.8 - vGpfW.y * 0.6, vGpfW.x * 0.6 + vGpfW.y * 0.8 ) / ${f1(MICRO_TILE_M)} + 0.71 ).rgb;
  vec3 d4 = texture2D( uGpfDetail, vec2( vGpfW.x * 0.28 + vGpfW.y * 0.96, vGpfW.x * 0.96 - vGpfW.y * 0.28 ) / ${f1(DETAIL_HUGE_M)} + 0.13 ).rgb;
  float fadeM = 1.0 - smoothstep( ${f1(MICRO_FADE_M[0])}, ${f1(MICRO_FADE_M[1])}, gpfDist );
  float fadeH = smoothstep( ${f1(DETAIL_BIG_FADE_M[0])}, ${f1(DETAIL_BIG_FADE_M[1])}, gpfDist ) * ( 1.0 - smoothstep( ${f1(DETAIL_HUGE_FADE_M[0])}, ${f1(DETAIL_HUGE_FADE_M[1])}, gpfDist ) );
  float fadeF = 1.0 - smoothstep( ${f1(DETAIL_FINE_FADE_M[0])}, ${f1(DETAIL_FINE_FADE_M[1])}, gpfDist );
  float fadeB = 1.0 - smoothstep( ${f1(DETAIL_BIG_FADE_M[0])}, ${f1(DETAIL_BIG_FADE_M[1])}, gpfDist );
  vec3 col = diffuseColor.rgb;
  float soilW = 1.0 - smoothstep( ${f1(SOIL_NZ[0])}, ${f1(SOIL_NZ[1])}, gpfN.z );
  vec3 soil = ${SOIL_GLSL} * ( 0.9 + 0.1 * sin( vGpfW.z * 5.0 + d2.g * 3.0 ) ); // faint strata on cut banks
  col = mix( col, soil, soilW );
  col = mix( col, soil, ( 1.0 - soilW ) * d1.b * ${f1(SPECK_SOIL_MIX)} * fadeF ); // bare-soil specks in the sward
  float lum = ( d1.r - 0.5 ) * ${f1(DETAIL_AMP.fineR)} + ( d1.g - 0.5 ) * ${f1(DETAIL_AMP.fineG)};
  lum = lum * fadeF + ( ( d2.r - 0.5 ) * ${f1(DETAIL_AMP.bigR)} + ( d2.g - 0.5 ) * ${f1(DETAIL_AMP.bigG)} ) * fadeB;
  lum += ( ( d3.r - 0.5 ) * ${f1(DETAIL_AMP.microR)} + ( d3.g - 0.5 ) * ${f1(DETAIL_AMP.microG)} ) * fadeM + ( d4.g - 0.5 ) * ${f1(DETAIL_AMP.huge)} * fadeH;
  col = mix( col, soil, ( 1.0 - soilW ) * d3.b * ${f1(SPECK_SOIL_MIX * 0.6)} * fadeM ); // grit and bare specks only show close up
  col *= 1.0 + lum;
${ARBOREAL ? `  { // amazon: mid- and far-range litter mottling (large lumps of the detail map's litter-depth channel, no distance fade so far ground stays varied, not neutral)
    float gpfLo = texture2D( uGpfDetail, vec2( vGpfW.x * 0.91 + vGpfW.y * 0.41, vGpfW.y * 0.91 - vGpfW.x * 0.41 ) / ${f1(AMAZON_FAR_TILE_M)} + 0.57 ).g;
    float gpfMd = texture2D( uGpfDetail, vec2( vGpfW.x * 0.6 - vGpfW.y * 0.8, vGpfW.x * 0.8 + vGpfW.y * 0.6 ) / ${f1(AMAZON_MID_TILE_M)} + 0.21 ).g;
    float gpfT = ( gpfLo - 0.5 ) * 0.95 + ( gpfMd - 0.5 ) * 0.7;
    col *= 1.0 + gpfT * ${f1(AMAZON_FAR_AMP)} * ( 1.0 - 0.5 * soilW );
    col = mix( col, ${glslVec3(AS.FLOOR.HOLLOW_TINT)} * 1.4, clamp( -gpfT, 0.0, 1.0 ) * ${f1(AMAZON_FAR_DAMP)} * ( 1.0 - soilW ) ); // darker, mossier damp lumps
  }
` : ''}  float wetW = smoothstep( 0.02, 0.45, gpfWat.y );
  col *= 1.0 - ${f1(WET_DARKEN)} * wetW * ( 1.0 - soilW * 0.5 );
${NIVAL ? `  { // tundra: lichen and moss patches (large lumps of the detail map, so they show from orbit too), under the snow cover applied below
    float gpfDry = ( 1.0 - wetW ) * ( 1.0 - soilW );
    float gpfLi = smoothstep( 0.58, 0.8, d2.g * 0.7 + d4.g * 0.5 + ( d3.g - 0.5 ) * 0.4 * fadeM ) * fadeB;
    float gpfCr = smoothstep( 0.62, 0.85, d4.g + ( d2.b - 0.5 ) * 0.3 ) * smoothstep( 0.4, 0.7, d2.g );
    float gpfMo = smoothstep( 0.5, 0.72, d4.g * 0.6 + d2.g * 0.4 ) * ( 1.0 - gpfLi );
    col = mix( col, ${glslVec3(AR.TUNDRA_LOOK.MOSS)} * ( 0.8 + 0.4 * d1.g ), gpfMo * ${f1(AR.TUNDRA_LOOK.MOSS_MIX)} * ( 0.35 + 0.65 * wetW ) * ( 1.0 - soilW ) );
    col = mix( col, ${glslVec3(AR.TUNDRA_LOOK.LICHEN)} * ( 0.85 + 0.3 * d1.r ), gpfLi * ${f1(AR.TUNDRA_LOOK.LICHEN_MIX)} * gpfDry );
    col = mix( col, ${glslVec3(AR.TUNDRA_LOOK.CRUST)} * ( 0.8 + 0.4 * d3.g ), gpfCr * ${f1(AR.TUNDRA_LOOK.CRUST_MIX)} * gpfDry * gpfLi );
  }
` : ''}${ARBOREAL ? `  col = mix( col, ${glslVec3(AS.GROUND.MUD)}, wetW * ${f1(AS.GROUND.MUD_MIX * 0.5)} ); // amazon: muddy ground near the oxbow and stream
  col = mix( col, ${glslVec3(AS.GROUND.SEEDLING)}, texture2D( uGpfDetail, vGpfW.xy / ${f1(DETAIL_TILE_M)} ).a * fadeF * ${f1(AS.GROUND.SEEDLING_MIX)} * ( 1.0 - wetW ) ); // scattered seedlings (detail map alpha)` : ''}
  gpfWaterMask = smoothstep( 0.42, 0.58, gpfWat.x );
  float shore = 1.0 - smoothstep( 0.55, 0.95, gpfWat.x );
  vec3 wcol = mix( ${glslVec3(WATER_DEEP)}, ${glslVec3(WATER_SHALLOW)}, shore ) * ( 1.0 + 0.25 * ( d2.r - 0.5 ) );
${ARBOREAL ? `  wcol = mix( wcol, ${glslVec3(AS.WATER_RGB.margin)}, smoothstep( 0.4, 1.0, shore ) * 0.7 ); // muddy margin
  wcol = mix( wcol, ${glslVec3(AS.WATER_RGB.fringe)} * ( 0.8 + 0.5 * d3.g ), shore * smoothstep( 0.5, 0.68, d2.g ) * 0.8 ); // floating leaves and aquatic plants along the edge` : ''}
  col = mix( col, wcol, gpfWaterMask );
  gpfRippleN = gpfRipple( vGpfW.xy, uTime );
${SNOW_F_BLOCK}
${UNDERWATER ? REEF_F_ROCK : ''}
${UNDERWATER ? REEF_F_WATER : ''}
${RIVERINE ? RIV_F_BLOCK : ''}
${TIDAL ? MG.TIDE_GLSL : ''}
${PYRIC ? TE.FIRE_GLSL : ''}
  diffuseColor.rgb = col;
}
`;
const TERRAIN_F_SHEEN = `
${PYRIC ? 'outgoingLight += gpfGlow * vec3( 0.9, 0.3, 0.05 );' : ''}
if ( gpfWaterMask > 0.01 ) {
  vec3 gpfV = normalize( cameraPosition - vGpfW );
  vec3 gpfH = normalize( normalize( uGpfSun ) + gpfV );
  float spec = pow( max( dot( gpfRippleN, gpfH ), 0.0 ), 120.0 );
  float fres = 0.03 + 0.97 * pow( 1.0 - max( dot( gpfRippleN, gpfV ), 0.0 ), 5.0 );
  outgoingLight += gpfWaterMask * ( ${f1(SUN_GLINT)} * spec * getShadowMask() * vec3( 1.0, 0.95, 0.85 ) + ( fres * 0.2 + ${f1(ARBOREAL ? AS.WATER_RGB.sheenBase : 0)} ) * ${glslVec3(SKY_SHEEN)} );
}
#include <envmap_fragment>`;

// Animals: each vertex carries aPart = (PART tag, pivot xyz) from look.js; each instance aAnim = (cycle phase 0-1, leg swing,
// wing flap, head/tail bob) in radians, set per frame from gaitParams(). Legs pitch about the hip with the footfall pattern of the
// gait (walk, trot or gallop; a bird's two legs alternate), wings roll about the root, the tail flicks and the head dips about the neck.
// The in-shader rates 2.1 and 1.3 rad/s (tail, head) and the 0.6 / 0.2 factors are illustrative.
// State pose, per instance, eased on the CPU from look.js poseParams(): aPose = (head pitch, body drop in body lengths, body pitch,
// wing tuck 0-1), aPose2 = (tail raise, pitch pivot height, footfall blend). The head pitches about a shoulder pivot
// (so a lowered head swings down to the ground; the front-top of the body follows by a position weight, a stand-in for the neck), the legs fold toward the hip by the drop, the whole body then pitches about the hip,
// wings sweep back and shorten when tucked, and the tail lifts. Colour and shadow passes run the same function.
const BODY_HEAD = `
uniform float uTime;
attribute vec4 aPart;
attribute vec4 aAnim;
attribute vec4 aPose;
attribute vec3 aPose2;
// Footfall offsets (fraction of a stride) for FL, FR, HL, HR: lateral-sequence walk, trot (diagonal pairs) and transverse gallop
// (hinds then fores), blended by aPose2.z = 0 walk .. 1 trot .. 2 gallop (look.js strideOf; Hildebrand's gait patterns).
float gpfLegOff( float tag, float g ) {
  vec4 o = g < 1.0 ? mix( vec4( 0.25, 0.75, 0.0, 0.5 ), vec4( 0.0, 0.5, 0.5, 0.0 ), g )
                   : mix( vec4( 0.0, 0.5, 0.5, 0.0 ), vec4( 0.5, 0.6, 0.0, 0.1 ), g - 1.0 );
  return tag < 1.5 ? o.x : tag < 2.5 ? o.y : tag < 3.5 ? o.z : o.w;
}
mat3 gpfRy( float a ) { return mat3( cos( a ), 0.0, -sin( a ), 0.0, 1.0, 0.0, sin( a ), 0.0, cos( a ) ); }
mat3 gpfRz( float a ) { return mat3( cos( a ), sin( a ), 0.0, -sin( a ), cos( a ), 0.0, 0.0, 0.0, 1.0 ); }
float gpfSeed() {
  float seed = 0.0;
#ifdef USE_INSTANCING
  seed = dot( instanceMatrix[ 3 ].xy, vec2( 0.37, 0.61 ) );
#endif
  return seed;
}
mat3 gpfRx( float a ) { return mat3( 1.0, 0.0, 0.0, 0.0, cos( a ), sin( a ), 0.0, -sin( a ), cos( a ) ); }
mat3 gpfAnimRot() {
  float tag = aPart.x;
  if ( tag < 0.5 ) return mat3( 1.0 );
  float ph = 6.2831853 * aAnim.x;
  float a;
  if ( tag < 4.5 ) {
    a = aAnim.y * sin( ph - 6.2831853 * gpfLegOff( tag, aPose2.z ) );
    return gpfRy( a );
  }
  if ( tag < 6.5 ) return mat3( 1.0 ); // wings flex per vertex in gpfPosed (gpfWing)
  float seed = gpfSeed();
  if ( tag < 7.5 ) {
    // swimmers (look.js gaitParams flags them with a gait value above 5): the tail beats with the cycle phase, side to side, or up and down above 15 (flukes)
    if ( aPose2.z > 5.0 ) return mat3( 1.0 ); // the travelling body wave (gpfWave, in gpfPosed) carries the tail too, so no seam opens at its root
    a = aAnim.w * 0.6 * sin( uTime * 2.1 + seed );
    return gpfRz( a );
  }
  a = aAnim.w * ( 0.5 + 0.5 * sin( uTime * 1.3 + seed ) ) + aAnim.y * 0.2 * sin( 2.0 * ph );
  return gpfRy( a );
}
// Swimmer body wave (illustrative): displacement across the body at model x (head near +0.5, tail near -0.5), amplitude growing
// toward the tail, travelling tailward; aAnim.w (the tail-beat radians) sets the size. Lateral for fish, vertical for flukes.
float gpfWave( float x, float ph ) {
  float g = clamp( ( 0.3 - x ) / 0.8, 0.0, 1.0 );
  return aAnim.w * 0.22 * g * g * sin( ph + 5.0 * x );
}
vec3 gpfPosed( vec3 pos, out mat3 rn ) {
  float tag = aPart.x;
  vec3 pv = aPart.yzw;
  float ph = 6.2831853 * aAnim.x;
  float swim = aPose2.z > 5.0 ? 1.0 : 0.0;
  mat3 R = gpfAnimRot();
  mat3 Rl = mat3( 1.0 ); // per-vertex local rotation (knee, flexing wing), applied before the part rotation
  vec3 p = pos;
  float rock = 0.0, bobz = 0.0, roll = 0.0;
  if ( swim < 0.5 && aAnim.y > 0.0 && aAnim.z < 0.01 ) {
    // body motion with the gait (illustrative amplitudes): bob at twice the stride rate, a pitch rock in the gallop, a small roll in the walk
    float gs = clamp( aAnim.y / 0.35, 0.0, 1.0 );
    float gm = smoothstep( 1.0, 1.8, aPose2.z ), wm = 1.0 - smoothstep( 0.0, 1.2, aPose2.z );
    bobz = aPose2.y * 0.03 * gs * ( 1.0 - 0.6 * gm ) * sin( 2.0 * ph + 0.6 );
    rock = 0.07 * gs * gm * sin( ph + 0.9 );
    roll = 0.035 * gs * wm * sin( ph );
  }
  if ( tag > 0.5 && tag < 4.5 && aAnim.y > 0.0 && swim < 0.5 ) {
    // two-segment leg: below about the middle of the leg the lower part flexes about a knee, only while the leg swings forward
    // (a foot-back flex for forelegs and birds' heels, foot forward-up for hind hocks); stance stays straight; scales with the swing
    float lo = smoothstep( 0.62 * pv.z, 0.38 * pv.z, pos.z );
    float th = ph - 6.2831853 * gpfLegOff( tag, aPose2.z );
    float sw = max( 0.0, -cos( th ) ) * clamp( aAnim.y / 0.45, 0.0, 1.0 );
    float sgn = ( abs( pv.x ) < 0.12 || pv.x > 0.0 ) ? 1.0 : -1.0;
    float b = sgn * 1.0 * sw * lo; // illustrative: 1.0 rad flex at full swing
    vec3 K = vec3( pv.x, pv.y, 0.5 * pv.z );
    Rl = gpfRy( b );
    p = K + Rl * ( pos - K );
  } else if ( tag > 4.5 && tag < 6.5 ) {
    // flexible flap: the outer wing rotates more and lags the root in phase; a small fold (shortening) on the upstroke
    float side = tag < 5.5 ? 1.0 : -1.0;
    float u = clamp( abs( pos.y - pv.y ) / 0.7, 0.0, 1.0 );
    float flapOn = smoothstep( 0.05, 0.3, aAnim.z );
    float a = side * aAnim.z * ( sin( ph - 0.9 * u * flapOn ) * ( 1.0 + 0.5 * u * flapOn ) ); // illustrative: lag 0.9 rad, outer wing 1.5x
    Rl = gpfRx( a );
    float up = max( 0.0, cos( ph - 0.9 * u * flapOn ) ) * flapOn;
    p = pv + Rl * ( vec3( 1.0, 1.0 - 0.1 * up * u, 1.0 ) * ( pos - pv ) );
  }
  vec3 q = pv + R * ( p - pv );
  rn = R * Rl;
  if ( swim > 0.5 && aAnim.w > 0.0 && tag < 8.5 ) {
    float d0 = gpfWave( pos.x, ph ), d1 = gpfWave( pos.x + 0.06, ph );
    float slope = ( d1 - d0 ) / 0.06;
    if ( aPose2.z > 15.0 ) { q.z += d0; rn = gpfRy( -slope ) * rn; }
    else { q.y += d0; rn = gpfRz( slope ) * rn; }
  }
  if ( tag < 0.5 && swim < 0.5 && aAnim.z < 0.01 && aPose2.y > 0.01 ) {
    // breathing (illustrative): a tiny chest pulse while standing or resting
    float rest = 1.0 - smoothstep( 0.02, 0.12, aAnim.y );
    float chest = smoothstep( -0.1, 0.3, pos.x );
    q.yz += ( q.yz - vec2( 0.0, aPose2.y ) ) * 0.012 * rest * chest * sin( 1.9 * uTime + gpfSeed() );
  }
  q.z += bobz * ( tag > 7.5 ? 0.4 : 1.0 ); // the head follows the bob only partly (head stabilisation)
  vec3 sv = vec3( 0.18, 0.0, aPose2.y * 1.05 + 0.05 );
  if ( tag > 7.5 ) {
    mat3 H = gpfRy( aPose.x - 0.7 * rock ); // illustrative: the head cancels 70% of the body's pitch rock
    q = sv + H * ( q - sv );
    rn = H * rn;
  } else if ( tag > 6.5 ) {
    mat3 T = gpfRy( aPose2.x );
    q = pv + T * ( q - pv );
    rn = T * rn;
  } else if ( tag > 4.5 ) {
    mat3 W = gpfRz( ( tag < 5.5 ? 1.0 : -1.0 ) * aPose.w * 0.9 );
    q = pv + W * ( vec3( 1.0, 1.0 - 0.6 * aPose.w, 1.0 ) * ( q - pv ) );
    rn = W * rn;
  } else if ( tag < 0.5 ) {
    float w = smoothstep( 0.22, 0.42, pos.x ) * smoothstep( 0.95 * aPose2.y, 1.25 * aPose2.y + 0.02, pos.z );
    mat3 N = gpfRy( aPose.x * w );
    q = sv + N * ( q - sv );
    rn = N * rn;
  } else if ( tag > 0.5 ) {
    q.z = pv.z + ( q.z - pv.z ) * clamp( 1.0 - max( aPose.y, 0.0 ) / max( pv.z, 0.05 ), 0.12, 1.0 );
  }
  q.z -= aPose.y;
  vec3 c = vec3( 0.0, 0.0, aPose2.y );
  mat3 B = gpfRx( roll ) * gpfRy( aPose.z + rock );
  rn = B * rn;
  return c + B * ( q - c );
}
`;
const BODY_NORMAL = `
mat3 gpfRn;
vec3 gpfQ = gpfPosed( vec3( position ), gpfRn );
vec3 objectNormal = gpfRn * vec3( normal );
#ifdef USE_TANGENT
  vec3 objectTangent = gpfRn * vec3( tangent.xyz );
#endif
`;
const BODY_BEGIN = `
vec3 transformed = gpfQ;
`;
const DEPTH_BEGIN = `
mat3 gpfRn;
vec3 transformed = gpfPosed( vec3( position ), gpfRn );
`;

/** Height of an animal above ground for a stratum, meters. */
export function stratumHeight(stratum, alt) {
  switch (stratum) {
    case Stratum.BURROW: return 0;
    case Stratum.GROUND: return 0.5;
    case Stratum.GRASS: return 0.3;
    case Stratum.SHRUB_RIPARIAN: return 3;
    case Stratum.AIR: return alt ?? 60;
    default: return 0.5;
  }
}

/**
 * Orbit distance (m) at which the view frames about `mpp` meters per pixel of ground across the container width:
 * dist = (mpp * widthPx / 2) / tan(hfov / 2), hfov from the vertical fov and aspect. Clamped to [DIST_MIN, DIST_MAX].
 */
export function distanceForMpp(mpp, widthPx, heightPx, fovDeg) {
  const aspect = Math.max(1, widthPx) / Math.max(1, heightPx);
  const hfov = 2 * Math.atan(Math.tan((fovDeg * Math.PI) / 360) * aspect);
  const d = (mpp * Math.max(1, widthPx)) / 2 / Math.tan(hfov / 2);
  return Math.min(DIST_MAX, Math.max(DIST_MIN, Number.isFinite(d) ? d : DIST_MIN));
}

/** Inverse of distanceForMpp without the clamp: ground metres per pixel at orbit distance `dist`. */
export function mppForDistance(dist, widthPx, heightPx, fovDeg) {
  const aspect = Math.max(1, widthPx) / Math.max(1, heightPx);
  const hfov = 2 * Math.atan(Math.tan((fovDeg * Math.PI) / 360) * aspect);
  return (2 * dist * Math.tan(hfov / 2)) / Math.max(1, widthPx);
}

/**
 * Fear-gauge size and pool opacity for an animal whose body radius is bodyRad (scene m) seen from dist (scene m).
 * rad: never less than the on-screen floor FEAR_MIN_ANGLE x dist (so it reads from orbit), and never less than FEAR_CLEAR_K x bodyRad (so the track
 * encloses the body instead of lying across it). pool: 0..1 multiplier for the tinted pool and the see-through pass; 0 in a close view (floor well
 * below the body), 1 once the floor radius is 3 x the body, smoothstep between. Both are nondecreasing in dist. Pure.
 */
export function fearRing(bodyRad, dist) {
  const b = Math.max(1e-6, bodyRad), floor = FEAR_MIN_ANGLE * Math.max(0, dist);
  const t = Math.min(1, Math.max(0, (floor / b - FEAR_POOL_FADE[0]) / (FEAR_POOL_FADE[1] - FEAR_POOL_FADE[0])));
  return { rad: Math.max(b * FEAR_CLEAR_K, floor), pool: t * t * (3 - 2 * t) };
}

/** Normalised CHM position in [0, 1]: render.js chmNorm when it exists, else linear over render.js's CHM domain. */
export function chmT(h) {
  const dom = R.domains.CHM;
  if (typeof R.chmNorm === 'function') return R.chmNorm(h, dom);
  return (h - dom[0]) / (dom[1] - dom[0] || 1);
}

/** Colour for t in [0, 1] from render.js's shared ramp. Returns [r, g, b] in 0..1. */
export function colorFor(t) {
  const c = R.colormap(Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)));
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

/** Surface veg: full veg, except tall tree/snag cover which is left to instanced crowns. */
export function surfaceVeg(s) {
  return (s.cover === Cover.RIPARIAN_TREE || s.cover === Cover.SNAG) ? Math.min(s.veg, SURFACE_VEG_CAP_M) : s.veg;
}

const defaultColor = (s) => colorFor(chmT(s.veg));
const defaultSurface = (s) => s.veg;

/**
 * Regular heightfield of (dtm + surfaceVeg) x exaggeration, vertices at x0 + i*cell, y0 + j*cell (inclusive of x1, y1).
 * Colour comes from colorOf(sample) (default: CHM through render.js's ramp, matching the 2-D CHM mode).
 * hole: {x0,y0,x1,y1}: cells lying fully inside are not triangulated (used under the 1 m core).
 * skirtDepth > 0 appends a ring of border vertices dropped by skirtDepth (meters, after exaggeration), joined by
 * triangles. holeSkirtDepth (default skirtDepth) does the same along every edge that faces the hole.
 * Skirt vertices copy the colour of the vertex above them.
 * morph: {x0, y0, cell, band}: geomorphing toward a coarser mesh whose nodes are at x0 + m*cell, y0 + n*cell. Within `band`
 * meters of this grid's edge, height blends from the true sample to the coarse mesh's bilinear value with
 * w = smoothstep(distance / band); at the edge w = 0, so border vertices lie exactly on the coarse mesh.
 * colorBlur > 0: vertex colour is the mean of colorOf over a 3x3 stencil at +-colorBlur*cell (height stays exact), which
 * turns sharp cover-class steps into smooth gradients instead of vertex-aligned squares.
 * colorEdge: {band, blurM}: within `band` meters of this grid's edge the colour blur radius eases from its own to `blurM`, so a sharp
 * fine mesh meets a softer coarse neighbour without a visible step in colour (the geomorph does the same for height).
 * waterFineM (> 0, with waterOf and a colour blur): a coarse mesh (cell at least twice this) gets its water and wet fields from a lattice of waterFineM
 * metres, returned as `fineField` {data (RGBA8: water, wet), cols, rows, x0, y0, cell}; its vertices carry water = wet = -1 (read the field instead).
 * waterOf: optional s -> boolean; when given, the result also carries `water` (2 floats per vertex: smoothed water fraction and
 * nearby-water fraction, see waterFields) for the natural-look terrain shader. Omitted for the data look, which is unchanged.
 * Vertex layout: grid row-major (j * cols + i), then border-skirt vertices in counter-clockwise order, then hole-skirt vertices.
 */
export function buildGrid(opts) {
  const g = buildGridSteps(opts, Infinity);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/**
 * Row ranges [j0, j1) that cover rows 0..rows-1 exactly once, at most perChunk rows each (perChunk Infinity or < 1: one range).
 * Pure. buildGridSteps yields between ranges, so a caller can spread one grid over many frames without changing a single vertex.
 */
export function rowChunks(rows, perChunk) {
  const n = Math.max(0, Math.floor(rows));
  const c = Number.isFinite(perChunk) && perChunk >= 1 ? Math.floor(perChunk) : Math.max(1, n);
  const out = [];
  for (let j = 0; j < n; j += c) out.push([j, Math.min(n, j + c)]);
  return out;
}

/**
 * buildGrid as a generator: the same arithmetic in the same order (the result is byte-identical), but it yields after every perChunk rows of the
 * vertex pass, of the shore-field pass and of the normal pass, so a driver (view3d's terrain job) can run it in slices of a few milliseconds per
 * frame. The generator's return value is buildGrid's result; drive it with next() until done.
 */
export function* buildGridSteps({ x0, y0, x1, y1, cell, sample, exaggeration = 1, skirtDepth = 0, hole = null,
  holeSkirtDepth = skirtDepth, surfaceVeg: surf = defaultSurface, colorOf = defaultColor, morph = null, colorBlur = 0, waterOf = null, colorEdge = null, waterFineM = 0 }, perChunk = 8) {
  const cols = Math.round((x1 - x0) / cell) + 1;
  const rows = Math.round((y1 - y0) / cell) + 1;
  const gridN = cols * rows;
  const border = [];
  if (skirtDepth > 0) {
    for (let i = 0; i < cols; i++) border.push(i); // bottom, left to right
    for (let j = 1; j < rows; j++) border.push(j * cols + cols - 1); // right, going up
    for (let i = cols - 2; i >= 0; i--) border.push((rows - 1) * cols + i); // top, right to left
    for (let j = rows - 2; j >= 1; j--) border.push(j * cols); // left, going down
  }
  const skirtN = border.length;
  const eps = 1e-6;
  const inHole = (i, j) => !!hole && i >= 0 && j >= 0 && i < cols - 1 && j < rows - 1
    && x0 + i * cell >= hole.x0 - eps && x0 + (i + 1) * cell <= hole.x1 + eps
    && y0 + j * cell >= hole.y0 - eps && y0 + (j + 1) * cell <= hole.y1 + eps;

  // Hole-facing edges: [vertex p, vertex q] of each kept cell side whose neighbour cell is in the hole.
  const holeEdges = [];
  if (hole && holeSkirtDepth > 0) {
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        if (inHole(i, j)) continue;
        const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
        if (inHole(i, j - 1)) holeEdges.push([a, b]);
        if (inHole(i + 1, j)) holeEdges.push([b, d]);
        if (inHole(i, j + 1)) holeEdges.push([d, c]);
        if (inHole(i - 1, j)) holeEdges.push([c, a]);
      }
    }
  }
  const holeN = holeEdges.length * 2;
  const total = gridN + skirtN + holeN;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const flags = waterOf ? new Float32Array(gridN) : null;
  let nTri = 0;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) if (!inHole(i, j)) nTri += 2;
  const indices = new Uint32Array(3 * nTri + 6 * skirtN + 6 * holeEdges.length);

  const nodeCache = new Map();
  const nodeZ = (x, y) => {
    const key = x + ',' + y;
    let z = nodeCache.get(key);
    if (z === undefined) { const s = sample(x, y); z = (s.dtm + surf(s)) * exaggeration; nodeCache.set(key, z); }
    return z;
  };
  const coarseZ = (x, y) => {
    const m = morph.cell;
    const fx = (x - morph.x0) / m, fy = (y - morph.y0) / m;
    const ix = Math.min(Math.floor(fx + 1e-9), Math.floor((x1 - morph.x0) / m) ), iy = Math.floor(fy + 1e-9);
    const tx = fx - ix, ty = fy - iy;
    const X = morph.x0 + ix * m, Y = morph.y0 + iy * m;
    const a = nodeZ(X, Y), b = nodeZ(X + m, Y), c = nodeZ(X, Y + m), d = nodeZ(X + m, Y + m);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };

  // Colour lattice. The vertex colour is the mean of colorOf over a 3 x 3 stencil at +-blur metres. For every grid here that radius is a whole number
  // of lattice steps (inner mesh: 2 cells; outer mesh: half a cell, so the lattice is twice as fine as the mesh; core edge: 10 cells), so each stencil
  // point is a lattice node shared by its neighbours: sample() and colorOf() run once per node, not nine times per vertex (it was the whole of the
  // first-switch cost). Nodes are evaluated lazily, so a hole costs nothing. The values are the ones the direct stencil gives.
  const ownBlurM = colorBlur * cell, edgeBlurM = colorEdge ? colorEdge.blurM : 0, rBlurM = Math.max(ownBlurM, edgeBlurM);
  let mm = 1, step = 0, lattice = rBlurM > 0.01 && (ownBlurM < 1e-9 || edgeBlurM < 1e-9 || Math.abs(ownBlurM - edgeBlurM) < 1e-9);
  if (lattice) {
    const q = rBlurM / cell;
    if (q >= 1 - 1e-9) { mm = 1; step = Math.round(q); lattice = Math.abs(q - step) < 1e-6; }
    else { mm = Math.round(1 / q); step = 1; lattice = Math.abs(1 / q - mm) < 1e-6; }
  }
  const hs = cell / mm; // lattice spacing, m
  const fineM = waterFineM > 0 && cell >= 2 * waterFineM && Math.abs(cell / waterFineM - Math.round(cell / waterFineM)) < 1e-6 ? waterFineM : 0; // coarse mesh: shore fields from a finer lattice
  const mg = Math.max(step, fineM ? Math.ceil((fineM * (Math.ceil(WET_SHORE_M / fineM) + 1) + hs) / hs) : 0); // lattice margin beyond the grid, in nodes
  const LW = (cols - 1) * mm + 1 + 2 * mg, LH = (rows - 1) * mm + 1 + 2 * mg;
  const latS = lattice ? new Array(LW * LH) : null; // samples
  const latC = lattice ? new Float32Array(LW * LH * 3) : null; // colours
  const latD = lattice ? new Uint8Array(LW * LH) : null; // colour computed?
  const nodeS = (a, b) => {
    const n = (b + mg) * LW + a + mg;
    let s = latS[n];
    if (s === undefined) s = latS[n] = sample(x0 + a * hs, y0 + b * hs);
    return s;
  };
  const nodeC = (a, b) => {
    const n = (b + mg) * LW + a + mg;
    if (!latD[n]) {
      const x = x0 + a * hs, y = y0 + b * hs;
      const c = colorOf(nodeS(a, b), x, y);
      latC[n * 3] = c[0]; latC[n * 3 + 1] = c[1]; latC[n * 3 + 2] = c[2];
      latD[n] = 1;
    }
    return n * 3;
  };
  // vertices strictly inside the hole are never drawn (and need no colour); every other vertex touches a kept cell
  const vUsed = (i, j) => !hole || !(inHole(i, j) && inHole(i - 1, j) && inHole(i, j - 1) && inHole(i - 1, j - 1));
  const chunks = rowChunks(rows, perChunk);
  for (const [cj0, cj1] of chunks) {
  for (let j = cj0; j < cj1; j++) {
    const y = y0 + j * cell;
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * cell;
      const s = lattice ? nodeS(i * mm, j * mm) : sample(x, y);
      const v = (j * cols + i) * 3;
      positions[v] = x;
      positions[v + 1] = y;
      let z = (s.dtm + surf(s)) * exaggeration;
      if (morph) {
        const dEdge = Math.min(x - x0, x1 - x, y - y0, y1 - y);
        if (dEdge < morph.band) {
          const u = Math.max(0, dEdge / morph.band);
          z = coarseZ(x, y) + (z - coarseZ(x, y)) * u * u * (3 - 2 * u);
        }
      }
      positions[v + 2] = z;
      if (flags) flags[j * cols + i] = waterOf(s) ? 1 : 0;
      if (!vUsed(i, j)) continue;
      if (lattice) {
        const a = i * mm, b = j * mm, o = nodeC(a, b);
        let r = latC[o], g = latC[o + 1], bl = latC[o + 2];
        let w = 1; // share of the blurred colour: the core eases from its own colour at the interior to the blurred one at its edge
        if (ownBlurM < 1e-9) w = blurAtEdge(Math.min(x - x0, x1 - x, y - y0, y1 - y), colorEdge.band, 0, 1);
        if (w > 1e-3) {
          let r9 = 0, g9 = 0, b9 = 0;
          for (let db = -step; db <= step; db += step) for (let da = -step; da <= step; da += step) {
            const p = nodeC(a + da, b + db);
            r9 += latC[p]; g9 += latC[p + 1]; b9 += latC[p + 2];
          }
          r += (r9 / 9 - r) * w; g += (g9 / 9 - g) * w; bl += (b9 / 9 - bl) * w;
        }
        colors[v] = r; colors[v + 1] = g; colors[v + 2] = bl;
        continue;
      }
      let c = colorOf(s, x, y);
      let bd = colorBlur * cell;
      if (colorEdge) bd = blurAtEdge(Math.min(x - x0, x1 - x, y - y0, y1 - y), colorEdge.band, bd, colorEdge.blurM);
      if (bd > 0.01) {
        const d = bd;
        let r = 0, g = 0, b = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const q = colorOf(sample(x + di * d, y + dj * d), x + di * d, y + dj * d);
          r += q[0]; g += q[1]; b += q[2];
        }
        c = [r / 9, g / 9, b / 9];
      }
      colors[v] = c[0];
      colors[v + 1] = c[1];
      colors[v + 2] = c[2];
    }
  }
  if (cj1 < rows) yield;
  }
  // Coarse mesh with a finer water field: the shoreline and the damp-ground width must not depend on the mesh cell, or the 10 m mesh smears every
  // pool and stream (flags are blurred over at least one cell, 10 m) and a hard step appears where it meets the 2.5 m mesh. So the shore fields are
  // computed on a lattice of fineM metres (the same texture.js waterFields as the fine mesh, hence the same shore) and handed back as `fineField`;
  // the caller uploads it as a texture the terrain shader reads (the vertices of such a mesh carry the sentinel -1). Flags are sampled only round
  // cells that have water within reach of the 5 m colour lattice, so the cost follows the shoreline, not the area.
  let fineField = null;
  if (flags && lattice && fineM) {
    const mmF = Math.round(cell / fineM), M = Math.ceil(WET_SHORE_M / fineM) + 1; // M: nodes of margin that the damp-ground blur can reach
    const NW = (cols - 1) * mmF + 1, NH = (rows - 1) * mmF + 1, FW = NW + 2 * M, FH = NH + 2 * M;
    const fflags = new Float32Array(FW * FH), done = new Uint8Array(FW * FH);
    const reach = Math.ceil((M * fineM) / hs) + 1; // lattice nodes round a cell that can see any water the margin could contain
    for (const [cj0, cj1] of rowChunks(rows - 1, perChunk)) {
    for (let j = cj0; j < cj1; j++) for (let i = 0; i < cols - 1; i++) {
      if (inHole(i, j)) continue;
      let near = false;
      for (let db = j * mm - reach; db <= (j + 1) * mm + reach && !near; db++) for (let da = i * mm - reach; da <= (i + 1) * mm + reach; da++) if (waterOf(nodeS(da, db))) { near = true; break; }
      if (!near) continue;
      for (let q = j * mmF - M; q <= (j + 1) * mmF + M; q++) for (let p = i * mmF - M; p <= (i + 1) * mmF + M; p++) {
        const n = (q + M) * FW + p + M;
        if (done[n]) continue;
        done[n] = 1;
        if (p < -M || q < -M || p >= NW + M || q >= NH + M) continue;
        fflags[n] = waterOf(sample(x0 + p * fineM, y0 + q * fineM)) ? 1 : 0;
      }
    }
    if (cj1 < rows - 1) yield;
    }
    const f = waterFields(fflags, FW, FH, fineM);
    const data = new Uint8Array(NW * NH * 4);
    for (let q = 0; q < NH; q++) for (let p = 0; p < NW; p++) {
      const n = ((q + M) * FW + p + M) * 2, o = (q * NW + p) * 4;
      data[o] = Math.round(f[n] * 255); data[o + 1] = Math.round(f[n + 1] * 255); data[o + 3] = 255;
    }
    fineField = { data, cols: NW, rows: NH, x0, y0, cell: fineM };
  }

  let k = 0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      if (inHole(i, j)) continue;
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[k++] = a; indices[k++] = b; indices[k++] = d;
      indices[k++] = a; indices[k++] = d; indices[k++] = c;
    }
  }

  // Normals from central differences of the heightfield (one-sided at the border), not from triangle averages, so
  // vertices along the core/frame boundary get the same smooth normal treatment and no lighting seam appears.
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const im = Math.max(0, i - 1), ip = Math.min(cols - 1, i + 1);
      const jm = Math.max(0, j - 1), jp = Math.min(rows - 1, j + 1);
      const dzdx = (positions[(j * cols + ip) * 3 + 2] - positions[(j * cols + im) * 3 + 2]) / ((ip - im) * cell);
      const dzdy = (positions[(jp * cols + i) * 3 + 2] - positions[(jm * cols + i) * 3 + 2]) / ((jp - jm) * cell);
      const inv = 1 / Math.hypot(dzdx, dzdy, 1);
      const v = (j * cols + i) * 3;
      normals[v] = -dzdx * inv;
      normals[v + 1] = -dzdy * inv;
      normals[v + 2] = inv;
    }
  }
  const water = flags ? new Float32Array(total * 2) : null;
  if (water && fineField) for (let n = 0; n < gridN; n++) water[2 * n] = water[2 * n + 1] = -1; // sentinel: the shader reads the fine field instead
  else if (water) water.set(waterFields(flags, cols, rows, cell));
  const drop = (dst, src, depth) => {
    normals[dst] = normals[src];
    normals[dst + 1] = normals[src + 1];
    normals[dst + 2] = normals[src + 2];
    positions[dst] = positions[src];
    positions[dst + 1] = positions[src + 1];
    positions[dst + 2] = positions[src + 2] - depth;
    colors[dst] = colors[src];
    colors[dst + 1] = colors[src + 1];
    colors[dst + 2] = colors[src + 2];
    if (water) { water[dst / 3 * 2] = water[src / 3 * 2]; water[dst / 3 * 2 + 1] = water[src / 3 * 2 + 1]; }
  };
  for (let n = 0; n < skirtN; n++) drop((gridN + n) * 3, border[n] * 3, skirtDepth);
  for (let n = 0; n < skirtN; n++) {
    const m = (n + 1) % skirtN;
    const p = border[n];
    const q = border[m];
    const pd = gridN + n;
    const qd = gridN + m;
    indices[k++] = p; indices[k++] = qd; indices[k++] = q;
    indices[k++] = p; indices[k++] = pd; indices[k++] = qd;
  }
  for (let n = 0; n < holeEdges.length; n++) {
    const [p, q] = holeEdges[n];
    const pd = gridN + skirtN + 2 * n;
    const qd = pd + 1;
    drop(pd * 3, p * 3, holeSkirtDepth);
    drop(qd * 3, q * 3, holeSkirtDepth);
    indices[k++] = p; indices[k++] = qd; indices[k++] = q;
    indices[k++] = p; indices[k++] = pd; indices[k++] = qd;
  }
  return water ? { positions, colors, normals, indices, cols, rows, water, ...(fineField ? { fineField } : {}) } : { positions, colors, normals, indices, cols, rows };
}

/** Drop every triangle of a grid whose centroid lies beyond radius r of the origin (the round rim of the apron). Returns the grid. */
export function trimToDisc(g, r) {
  const p = g.positions, ix = g.indices, keep = [];
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    if (Math.hypot((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3) <= r) keep.push(ix[t], ix[t + 1], ix[t + 2]);
  }
  g.indices = new Uint32Array(keep);
  return g;
}

/**
 * Tree list for instancing: cottonwood and snag features, plus a crown for every 10 m frame cell of
 * RIPARIAN_TREE cover that no cottonwood feature covers (base-terrain groves). Pure and deterministic.
 * @returns {{x:number, y:number, r:number, h:number, snag:boolean}[]}
 */
export function collectTrees(sample, features) {
  const out = [];
  const cott = [];
  for (const f of features || []) {
    if (f.kind === 'cottonwood' || f.cover === Cover.RIPARIAN_TREE) {
      out.push({ x: f.x, y: f.y, r: f.r, h: f.ch ?? f.veg ?? 15, snag: false }); // amazon emergents carry their crown height in ch
      cott.push(f);
    } else if (f.kind === 'snag' || f.cover === Cover.SNAG) {
      out.push({ x: f.x, y: f.y, r: f.r, h: f.veg ?? 6, snag: true });
    }
  }
  const N = Math.round((FRAME_MAX - FRAME_MIN) / 10);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const cx = FRAME_MIN + (i + 0.5) * 10;
      const cy = FRAME_MIN + (j + 0.5) * 10;
      const s = sample(cx, cy);
      if (s.cover !== Cover.RIPARIAN_TREE || s.veg <= SURFACE_VEG_CAP_M) continue;
      if (cott.some((f) => Math.hypot(f.x - cx, f.y - cy) < f.r)) continue;
      const x = cx + (hash2(i, j, 101) - 0.5) * 2 * BASE_TREE_JITTER_M;
      const y = cy + (hash2(i, j, 202) - 0.5) * 2 * BASE_TREE_JITTER_M;
      out.push({ x, y, r: BASE_TREE_R_M, h: s.veg, snag: false });
    }
  }
  return out;
}

/**
 * Where the creek leaves the frame, and which way it is heading: [{x, y, ux, uy}] (unit vector pointing outward). Found by scanning the
 * frame edge for water and pairing each crossing with the water 60 m further in. Pure; used only to carry the creek's tree line into the apron.
 */
export function creekExits(sample) {
  const ring = (inset) => {
    const lo = FRAME_MIN + inset, hi = FRAME_MAX - inset, hits = [];
    const scan = (fx) => { let run = null; for (let t = lo; t <= hi; t += 2) { const [x, y] = fx(t); if (sample(x, y).cover === Cover.WATER) (run ||= []).push([x, y]); else if (run) { hits.push(run); run = null; } } if (run) hits.push(run); };
    scan((t) => [t, lo]); scan((t) => [t, hi]); scan((t) => [lo, t]); scan((t) => [hi, t]);
    return hits.map((r) => r[r.length >> 1]);
  };
  const inner = ring(60);
  const out = [];
  for (const [x, y] of ring(1)) {
    let best = null, bd = 200;
    for (const [ix, iy] of inner) { const d = Math.hypot(ix - x, iy - y); if (d < bd) { bd = d; best = [ix, iy]; } }
    if (!best) continue;
    if (out.some((e) => Math.hypot(e.x - x, e.y - y) < 40)) continue; // a corner crossing is seen from two sides
    out.push({ x, y, ux: (x - best[0]) / bd, uy: (y - best[1]) / bd });
  }
  return out;
}

/** Signed position of (x, y) along a creek exit: t metres downstream of the frame edge, d metres from the meandering centre line. */
function alongExit(e, x, y) {
  const rx = x - e.x, ry = y - e.y, t = rx * e.ux + ry * e.uy;
  const side = rx * -e.uy + ry * e.ux;
  return { t, d: Math.abs(side - APRON_MEANDER_M * Math.sin(t / APRON_MEANDER_LEN_M) * Math.min(1, t / 200)) };
}

/** Scenery trees along each creek extension out to the apron rim (same list shape as collectTrees). Pure and deterministic. */
export function apronTrees(sample, exits = creekExits(sample)) {
  const out = [];
  exits.forEach((e, n) => {
    for (let i = 1, t = APRON_TREE_STEP_M; t < APRON_R_M; i++, t += APRON_TREE_STEP_M) {
      for (let k = 0; k < 2; k++) {
        if (hash2(i, k, 301 + n) > APRON_TREE_SHARE) continue;
        const off = (hash2(i, k, 311 + n) - 0.5) * 2 * APRON_BAND_M + APRON_MEANDER_M * Math.sin(t / APRON_MEANDER_LEN_M) * Math.min(1, t / 200);
        const x = e.x + e.ux * t - e.uy * off, y = e.y + e.uy * t + e.ux * off;
        if (Math.hypot(x, y) > APRON_R_M - 20 || (x > FRAME_MIN && x < FRAME_MAX && y > FRAME_MIN && y < FRAME_MAX)) continue;
        out.push({ x, y, r: BASE_TREE_R_M * (0.8 + 0.6 * hash2(i, k, 321 + n)), h: 12 + 13 * hash2(i, k, 331 + n), snag: false });
      }
    }
  });
  return out;
}

/** Terrain sample for the apron: the base terrain, with the creek's floodplain (lower, greener ground) carried on from each exit. */
export function apronSampler(sample, exits = creekExits(sample)) {
  return (x, y) => {
    const s = sample(x, y);
    for (const e of exits) {
      const { t, d } = alongExit(e, x, y);
      if (t > 0 && d < APRON_BAND_M) return { dtm: s.dtm - APRON_CUT_M * (1 - d / APRON_BAND_M), veg: s.veg, cover: Cover.RIPARIAN_TREE };
    }
    return s;
  };
}

// ---------- three.js view ----------

function reducedMotion() {
  try { return !!globalThis.matchMedia?.('(prefers-color-scheme: no-preference) and (prefers-reduced-motion: reduce)').matches
    || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/**
 * Screen-space animal picking, pure so it runs without WebGL. `items` are {id, x, y, z, r} in world units (r = drawn radius, m),
 * `vp` the column-major projection x view matrix (THREE Matrix4.elements), `focalPx` = (height / 2) / tan(fov / 2).
 * An animal is a candidate when the point is within max(PICK_MIN_PX, PICK_GROW x its on-screen radius) of its centre; animals
 * behind the camera or off screen are skipped. Where the point is over an animal's drawn body, the nearest to the camera wins;
 * otherwise the candidate closest to the point wins. Returns the id or null.
 */
export function pickAnimal(items, vp, width, height, sx, sy, focalPx) {
  let best = null, bestKey = Infinity, bestOver = false;
  for (const it of items) {
    if (it.taken) continue; // caught animals are not drawn as targets
    const cw =vp[3] * it.x + vp[7] * it.y + vp[11] * it.z + vp[15];
    if (!(cw > 0)) continue; // behind the camera
    const nx = (vp[0] * it.x + vp[4] * it.y + vp[8] * it.z + vp[12]) / cw;
    const ny = (vp[1] * it.x + vp[5] * it.y + vp[9] * it.z + vp[13]) / cw;
    const nz = (vp[2] * it.x + vp[6] * it.y + vp[10] * it.z + vp[14]) / cw;
    if (nx < -1 || nx > 1 || ny < -1 || ny > 1 || nz > 1) continue; // off screen or beyond the far plane
    const px = (nx + 1) * 0.5 * width, py = (1 - ny) * 0.5 * height;
    const rpx = (it.r * focalPx) / cw; // cw is the view-space depth for a perspective matrix
    const d = Math.hypot(px - sx, py - sy);
    if (d > Math.max(PICK_MIN_PX, PICK_GROW * rpx)) continue;
    const over = d <= Math.max(PICK_MIN_PX * 0.5, rpx);
    const key = over ? cw : d;
    if ((over && !bestOver) || (over === bestOver && key < bestKey)) { best = it.id; bestKey = key; bestOver = over; }
  }
  return best;
}

/**
 * @param {HTMLElement} container
 * @param {import('./contracts.js').Sources} sources
 * @param {{exaggeration?: number, target?: {x:number, y:number}, look?: string, getWind?: () => number}} [opts]
 *   getWind: model wind in m/s, read each frame for the grass sway (else setWind()).
 * @returns {import('./contracts.js').View3DAPI}
 */
export function createView3D(container, sources, opts = {}) {
  const THREE = globalThis.THREE;
  if (!THREE) throw new Error('three.js did not load, so the 3-D view is unavailable.');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    if (!renderer.getContext()) throw new Error('no context');
  } catch {
    try { renderer?.dispose(); } catch { /* ignore */ }
    throw new Error(MAX_ERR_MSG);
  }

  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', '3-D view. Arrow keys or W A S D pan, plus and minus zoom, Q and E turn, Page Up and Page Down tilt, 0 fits the frame, F follows the selected animal, Escape stops following, Enter fires its call.');
  container.appendChild(canvas);
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let look = opts.look === 'data' ? 'data' : 'natural';
  let canopyOn = true; // amazon: canopy crowns drawn (setCanopy)

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 9000); // far plane: orbit distance up to DIST_MAX plus the frame diagonal (about 2.8 km), illustrative
  camera.up.set(0, 0, 1);

  // Lights: directional matches 2-D hillshade (azimuth 315 deg from north, altitude 45 deg).
  const az = (315 * Math.PI) / 180;
  const alt = ((NIVAL ? AR.SUN_ALT_DEG : 45) * Math.PI) / 180; // arctic: a low sun
  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt));
  sun.position.copy(sunDir).multiplyScalar(1000);
  scene.add(sun);
  scene.add(sun.target);
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x556070, 0.55);
  scene.add(hemi);
  let shadowHalf = 0;
  /** Natural look: the sun's shadow box follows the orbit target and shrinks as the camera closes in. */
  const lightDir = new THREE.Vector3().copy(sunDir); // desert: the sun by day, the moon by night (updateDesert); elsewhere the fixed sunDir
  const skySun = new THREE.Vector3().copy(sunDir); // desert: where the sun really is, for the glow of the sky dome
  function placeSun() {
    sun.target.position.set(target.x, target.y, target.z);
    sun.position.copy(target).addScaledVector(lightDir, 900);
    const half = Math.min(500, Math.max(40, dist * 0.6));
    if (Math.abs(half - shadowHalf) > shadowHalf * 0.1) {
      shadowHalf = half;
      const c = sun.shadow.camera;
      c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 1; c.far = 2000;
      c.updateProjectionMatrix();
    }
  }
  // Sky gradient and aerial haze for the natural look.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 2; skyCanvas.height = 256;
  {
    const g = skyCanvas.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, SKY.top); grad.addColorStop(0.6, SKY.mid); grad.addColorStop(1, SKY.horizon);
    g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  const fog = new THREE.Fog(FOG_COLOR, 400, 3000);
  // Sky dome (not the reef, which is underwater): a gradient by view elevation that meets the fog colour exactly at the horizon, so far ground fades into the
  // sky whatever the tilt, plus a soft glow round the sun. Follows the camera, drawn first, never fogged. Replaces the screen-space gradient above.
  const skyDome = UNDERWATER ? null : new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(SKY.top) }, uMid: { value: new THREE.Color(SKY.mid) }, uHor: { value: new THREE.Color(FOG_COLOR) }, uSunC: { value: new THREE.Color(PYRIC ? TE.SUN_COLOR : TIDAL ? MG.SUN_COLOR : ARID ? DS.SUN_COLOR : RIVERINE ? RV.SUN_COLOR : NIVAL ? AR.SUN_COLOR : ARBOREAL ? AS.SUN_COLOR : ACACIA ? SV.SUN_COLOR : 0xfff2df) }, uSunDir: { value: ARID ? skySun : sunDir } },
    vertexShader: 'varying vec3 vD;\nvoid main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uSunC; uniform vec3 uSunDir;
varying vec3 vD;
void main() {
  vec3 d = normalize( vD );
  float e = max( d.z, 0.0 );
  vec3 c = mix( uHor, uMid, smoothstep( 0.0, 0.16, e ) );
  c = mix( c, uTop, smoothstep( 0.1, 0.75, e ) );
  c = mix( c, uMid, smoothstep( 0.0, 0.4, -d.z ) ); // looking down past the scenery apron: the haze deepens toward the sky blue instead of staying a flat horizon band
  float s = max( dot( d, normalize( uSunDir ) ), 0.0 );
  c += uSunC * ( 0.16 * pow( s, 6.0 ) + 0.5 * pow( s, 90.0 ) ) * ( 1.0 - 0.6 * e );
  gl_FragColor = vec4( c, 1.0 );
}`,
  }));
  if (skyDome) { skyDome.renderOrder = -100; skyDome.frustumCulled = false; scene.add(skyDome); }
  function applyLook() {
    const nat = look === 'natural';
    if (skyDome) skyDome.visible = nat;
    scene.background = nat && !skyDome ? skyTex : null;
    scene.fog = nat ? fog : null;
    sun.castShadow = nat;
    sun.color.setHex(nat ? (PYRIC ? TE.SUN_COLOR : TIDAL ? MG.SUN_COLOR : ARID ? DS.SUN_COLOR : RIVERINE ? RV.SUN_COLOR : UNDERWATER ? RS.SUN_COLOR : NIVAL ? AR.SUN_COLOR : ARBOREAL ? AS.SUN_COLOR : ACACIA ? SV.SUN_COLOR : 0xfff2df) : 0xffffff);
    sun.intensity = nat ? (NIVAL ? AR.SUN_INTENSITY : 1.0) : 0.9;
    hemi.color.setHex(nat ? (PYRIC ? TE.HEMI_SKY : TIDAL ? MG.HEMI_SKY : ARID ? DS.HEMI_SKY : RIVERINE ? RV.HEMI_SKY : UNDERWATER ? RS.HEMI_SKY : NIVAL ? AR.HEMI_SKY : ARBOREAL ? AS.HEMI_SKY : ACACIA ? SV.HEMI_SKY : 0xcfe0f0) : 0xffffff);
    hemi.groundColor.setHex(nat ? (PYRIC ? TE.HEMI_GROUND : TIDAL ? MG.HEMI_GROUND : ARID ? DS.HEMI_GROUND : RIVERINE ? RV.HEMI_GROUND : UNDERWATER ? RS.HEMI_GROUND : NIVAL ? AR.HEMI_GROUND : ARBOREAL ? AS.HEMI_GROUND : ACACIA ? SV.HEMI_GROUND : 0x6e5f44) : 0x556070);
    if (surfaceMesh) surfaceMesh.visible = nat; // reef: the translucent water surface
    hemi.intensity = nat ? (PYRIC ? TE.HEMI_INTENSITY : TIDAL ? MG.HEMI_INTENSITY : ARID ? DS.HEMI_INTENSITY : RIVERINE ? RV.HEMI_INTENSITY : UNDERWATER ? 0.75 : NIVAL ? AR.HEMI_INTENSITY : 0.6) : 0.55;
  }

  let kUser = opts.exaggeration != null; // once set explicitly, the relief no longer follows the look
  let k = Math.min(10, Math.max(1, opts.exaggeration ?? LOOK_RELIEF[look]));
  const surf = (s) => (look === 'natural' ? 0 : surfaceVeg(s)); // natural: grass, shrubs and trees are drawn as objects, not as a raised surface
  const treeScale = () => 1 + TREE_H_EXAG * (k - 1); // illustrative tree height factor, see TREE_H_EXAG
  // Vertex colour = CHM ramp (same as 2-D CHM mode); MeshLambert applies the sun/hemisphere shading as the hillshade term.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Natural-look ground: same Lambert lighting plus a detail map, slope soil, damp shore and water (see the TERRAIN_* shader
  // strings). Separate from `material` so the data look's shader is never touched.
  const natMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const waterTexOff = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); // placeholder until a build gives the outer mesh a fine shore field
  waterTexOff.needsUpdate = true;
  const terrU = { uGpfDetail: { value: null }, uGpfSun: { value: sunDir }, uGpfWaterTex: { value: waterTexOff }, uGpfWaterT: { value: new THREE.Vector4(0, 0, 1, 1) } }; // uTime is added once animU exists, below
  {
    const tex = new THREE.DataTexture(PYRIC ? detailPixelsTopend(DETAIL_SIZE) : TIDAL ? detailPixelsMangrove(DETAIL_SIZE) : ARID ? detailPixelsDesert(DETAIL_SIZE) : RIVERINE ? detailPixelsRiver(DETAIL_SIZE) : NIVAL ? detailPixelsArctic(DETAIL_SIZE) : ARBOREAL ? detailPixelsAmazon(DETAIL_SIZE) : detailPixels(DETAIL_SIZE), DETAIL_SIZE, DETAIL_SIZE, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
    tex.needsUpdate = true;
    terrU.uGpfDetail.value = tex;
  }
  // Arctic: the snow surface's uniforms. The snow fields are built once, on the first terrain build (about a second), from the sim's own snowpack.
  let snowFrame = null, snowApron = null, melt = 0, meltManual = null, xrayOn = false, snowTexs = [];
  if (NIVAL) {
    terrU.uMelt = { value: 0 }; terrU.uXray = { value: 0 };
    terrU.uSnowTex = { value: null }; terrU.uSnowT = { value: new THREE.Vector4(0, 0, 1, 1) };
    terrU.uSnowTexA = { value: null }; terrU.uSnowTA = { value: new THREE.Vector4(0, 0, 1, 1) };
  }
  let terrainWarned = false;
  /** All-or-nothing: patch both shader stages, or (a chunk is missing) warn once and keep the plain Lambert material. */
  natMaterial.customProgramCacheKey = () => 'gpf-terrain-detail';
  natMaterial.onBeforeCompile = (shader) => {
    const vs = injectChunks(shader.vertexShader, [['#include <common>', '#include <common>\n' + TERRAIN_V_HEAD], ['#include <project_vertex>', TERRAIN_V_POST]]);
    const fs = injectChunks(shader.fragmentShader, [['#include <common>', '#include <common>\n' + TERRAIN_F_HEAD], ['#include <color_fragment>', TERRAIN_F_ALBEDO],
      ['#include <envmap_fragment>', TERRAIN_F_SHEEN]]);
    if (vs === null || fs === null) {
      if (!terrainWarned) console.warn('3-D view: three.js shader chunks not found (gpf-terrain-detail); the ground is drawn without detail texture and water shading.');
      terrainWarned = true;
      return;
    }
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
    Object.assign(shader.uniforms, terrU);
  };
  let terrainGroup = new THREE.Group();
  scene.add(terrainGroup);

  function meshFromGrid(g) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(g.colors, 3));
    geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
    geo.computeBoundingSphere();
    if (g.water) geo.setAttribute('aWater', new THREE.BufferAttribute(g.water, 2));
    const mesh = new THREE.Mesh(geo, look === 'natural' && g.water ? natMaterial : material);
    mesh.receiveShadow = true;
    return mesh;
  }

  // Trees: instanced crowns (ellipsoid) on trunks (cylinder); snags are trunk only. Illustrative, not to scale in height.
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
  trunkGeo.rotateX(Math.PI / 2); // axis along +Z
  trunkGeo.translate(0, 0, 0.5); // base at z = 0, unit height
  // r128 only applies instanceColor when the material has vertexColors, which needs a per-vertex colour attribute (white).
  const whiten = (geo) => {
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  };
  whiten(crownGeo);
  whiten(trunkGeo);
  const crownMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const trunkMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, TREE_CAP);
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_CAP * 2);
  for (const m of [crownMesh, trunkMesh]) { m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; scene.add(m); } // setColorAt sizes instanceColor from count, so call it before zeroing count

  // Natural-look vegetation: lumpy crown lobes (several per tree), tapered trunks, shrub clumps, grass tufts.
  const lumpy = (detail, amp, seed) => {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.attributes.position;
    const nrm = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1 + amp * (hash2(Math.round(x * 50), Math.round(y * 50) + Math.round(z * 50) * 7, seed) - 0.5);
      p.setXYZ(i, x * f, y * f, z * f);
      nrm[i * 3] = x; nrm[i * 3 + 1] = y; nrm[i * 3 + 2] = z; // sphere normals: soft foliage shading, not facets
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    whiten(g);
    return g;
  };
  const lobeGeo = lumpy(2, 0.35, 11); // tier 1 crowns: four of these per tree
  const lobeFineGeo = lumpy(3, 0.35, 11); // tier 0: the same lumps at 4x the faces, for the nearest few trees only (lod.js TREE_TIER_CAP)
  const lobeCoarseGeo = lumpy(1, 0.3, 11); // tiers 2 and 3: a merged canopy of one or two big lumps
  const bushGeo = lumpy(1, 0.45, 12);
  const natTrunkGeo = new THREE.CylinderGeometry(0.55, 1, 1, 8);
  natTrunkGeo.rotateX(Math.PI / 2); natTrunkGeo.translate(0, 0, 0.5); whiten(natTrunkGeo);
  const tuftGeo = (() => { // 7 curved blades of differing height, dark at the base and light at the tip, two with seed heads (texture.js tuftData)
    const d = tuftData();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
    g.computeVertexNormals();
    return g;
  })();
  const vegMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Shared animation uniforms (natural look only; the data-look materials are never patched).
  const animU = { uTime: { value: 0 }, uWind: { value: 0 }, uWindDir: { value: new THREE.Vector2(WIND_DIR[0], WIND_DIR[1]).normalize() }, uClear: { value: new THREE.Vector3(0, 0, 0) } };
  if (RIVERINE) { terrU.uRivSurf = { value: 0 }; terrU.uRivCut = { value: 0 }; }
  if (PYRIC) { const bt = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); bt.needsUpdate = true; terrU.uBurnTex = { value: bt }; terrU.uBurnT = { value: new THREE.Vector4(-1000, -1000, 10, 200) }; terrU.uBurnOn = { value: 0 }; } // the burn raster (topend/scene.js), set when the scenery is built
  if (TIDAL) terrU.uTideZ = { value: MG.waterZ(MG.DEFAULT_TIDE_M, 1) }; // the water surface height (scene units), moved every frame from sim.mangrove().tideM
  terrU.uTime = animU.uTime; // water ripples share the animation clock, which stops under prefers-reduced-motion
  let animWarned = false;
  /** Patch a material's vertex shader at compile time; if a chunk is missing, warn once and keep the plain shader. */
  function animateMaterial(mat, key, pairs, uniforms) {
    mat.customProgramCacheKey = () => key; // r128 otherwise keys programs on onBeforeCompile.toString(), which these closures share
    mat.onBeforeCompile = (shader) => {
      const out = injectChunks(shader.vertexShader, pairs);
      if (out === null) {
        if (!animWarned) console.warn(`3-D view: three.js shader chunks not found (${key}); grass and animals are drawn without animation.`);
        animWarned = true;
        return;
      }
      shader.vertexShader = out;
      for (const u of uniforms) shader.uniforms[u] = animU[u];
    };
  }
  animateMaterial(grassMat, 'gpf-grass-sway', [['#include <common>', '#include <common>\n' + GRASS_HEAD], ['#include <project_vertex>', GRASS_PROJECT]],
    ['uTime', 'uWind', 'uWindDir', 'uClear']);
  // Amazon: fronds, ferns, Heliconia clumps, buttress fins and lianas, built from the flat triangle lists in src/amazon/scene.js. Built only in the amazon.
  const flatGeo = (d) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
    g.computeVertexNormals();
    return g;
  };
  const foliageMat = ARBOREAL ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) : null;
  const arbGeos = ARBOREAL ? { palm: flatGeo(AS.leafFanData(AS.FROND_PALM)), fern: flatGeo(AS.leafFanData(AS.FROND_FERN)), heli: flatGeo(AS.leafFanData(AS.FROND_HELICONIA)),
    buttress: flatGeo(AS.buttressData(6)), liana: flatGeo(AS.lianaData()), sapling: flatGeo(AS.saplingData()),
    log: (() => { const g = new THREE.CylinderGeometry(1, 0.85, 1, 9, 1); g.rotateZ(Math.PI / 2); whiten(g); return g; })() } : null; // fallen log: unit length along x, radius 1 tapering to 0.85
  const arbMeshes = ARBOREAL ? {
    palm: new THREE.InstancedMesh(arbGeos.palm, foliageMat, TREE_CAP), // arborescent palm crowns (one per palm)
    uPalm: new THREE.InstancedMesh(arbGeos.palm, foliageMat, 8192), // understory palms
    heli: new THREE.InstancedMesh(arbGeos.heli, foliageMat, 8192), // Heliconia-like clumps
    sapling: new THREE.InstancedMesh(arbGeos.sapling, foliageMat, 8192), // saplings: a thin stem with a few leaf clusters
    buttress: new THREE.InstancedMesh(arbGeos.buttress, foliageMat, 512),
    liana: new THREE.InstancedMesh(arbGeos.liana, foliageMat, AS.LIANA.CAP),
    log: new THREE.InstancedMesh(arbGeos.log, foliageMat, AS.FALLEN_LOG.CAP), // fallen logs lying on the 'fallen_log' refuge features (1.15.15)
  } : null;
  const natCrown = new THREE.InstancedMesh(lobeGeo, vegMat, TREE_CAP * 4);
  const natCrownFine = new THREE.InstancedMesh(lobeFineGeo, vegMat, TREE_TIER_CAP[0] * (ARBOREAL || RIVERINE || ARID ? 8 : 4)); // amazon crowns have up to 8 lobes
  const natCrownCoarse = new THREE.InstancedMesh(lobeCoarseGeo, vegMat, TREE_CAP * 4); // two lobes for tier 2, one for tier 3; the Amazon's multi-lobe crowns use up to 4 (3 overflowed with most trees at tier 2)
  const natTrunk = new THREE.InstancedMesh(natTrunkGeo, vegMat, TREE_CAP * 2);
  const bushMesh = new THREE.InstancedMesh(bushGeo, vegMat, 8192);
  const grassMesh = new THREE.InstancedMesh(ARBOREAL ? arbGeos.fern : NIVAL ? flatGeo(AR.tussockData()) : tuftGeo, grassMat, GRASS_CAP); // amazon: fern rosettes instead of grass tufts; arctic: sedge tussocks
  // Savanna: red-earth termite spires, drawn over the mound and den features (the features and their positions are unchanged).
  const termiteMesh = ACACIA ? new THREE.InstancedMesh((() => {
    const g = new THREE.CylinderGeometry(SV.TERMITE.topK, 1, 1, 7, 3); // a blunt cone, base radius 1, top radius topK, unit height
    g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); whiten(g);
    return g;
  })(), vegMat, SV.TERMITE.cap) : null;
  const natMeshes = [natCrown, natCrownFine, natCrownCoarse, natTrunk, bushMesh, grassMesh, ...(termiteMesh ? [termiteMesh] : []), ...(arbMeshes ? Object.values(arbMeshes) : [])];
  for (const m of natMeshes) {
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; scene.add(m);
    m.receiveShadow = true;
  }
  if (termiteMesh) termiteMesh.castShadow = true;
  // Reef: coral heads (lumpy domes), branching coral clumps, gorgonian fans and whips, and the water surface. Built only in the reef.
  const REEF_CAP = 1536;
  const mergeGeos = (list) => { // merge non-indexed geometries into one with a white-to-bright vertex colour by height (r128 has no BufferGeometryUtils here)
    let total = 0;
    const gs = list.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of gs) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cols = new Float32Array(total * 3);
    let o = 0;
    for (const g of gs) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let i = 0; i < g.attributes.position.count; i++) { const t = 0.8 + 0.4 * Math.min(1, Math.max(0, g.attributes.position.getZ(i))); cols.set([t, t, t], (o + i) * 3); }
      o += g.attributes.position.count; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    out.computeBoundingSphere();
    return out;
  };
  const limb = (r0, r1, len, m4) => { const g = new THREE.CylinderGeometry(r1, r0, len, 5); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); g.applyMatrix4(m4); return g; };
  const reefGeos = [];
  let reefHeads = null, reefBranches = null, reefFans = null, reefWhips = null, surfaceMesh = null;
  const reefMeshes = [];
  if (UNDERWATER) {
    const headG = lumpy(2, 0.3, 14);
    const branchG = (() => { // staghorn-like clump: golden-angle arms leaning outward, each with a side fork; unit height, about unit spread
      const list = [], m = new THREE.Matrix4(), a = new THREE.Matrix4(), b = new THREE.Matrix4();
      for (let i = 0; i < RS.BRANCHING.arms; i++) {
        const az = i * 2.399963, lean = 0.2 + 0.5 * hash2(i, 1, 71), len = 0.7 + 0.3 * hash2(i, 2, 72);
        m.makeRotationZ(az).multiply(a.makeRotationY(lean));
        list.push(limb(0.1, 0.04, len, m));
        const f = new THREE.Matrix4().copy(m).multiply(b.makeTranslation(0, 0, len * 0.55)).multiply(a.makeRotationY(0.7 + 0.4 * hash2(i, 3, 73)));
        list.push(limb(0.06, 0.025, len * 0.5, f));
      }
      return mergeGeos(list);
    })();
    const fanG = (() => { // gorgonian sea fan: thin in x (metres), width +-1 along y and height 0..1 along z (scaled per instance), on a short stalk
      const f = new THREE.SphereGeometry(1, 12, 8); f.scale(0.035, 1, 0.52); f.translate(0, 0, 0.52 + 0.1);
      const st = new THREE.CylinderGeometry(0.03, 0.045, 0.2, 5); st.rotateX(Math.PI / 2); st.translate(0, 0, 0.1);
      return mergeGeos([f, st]);
    })();
    const whipG = (() => { // sea rod: a slender curved whip, four segments, unit height
      const list = [], m = new THREE.Matrix4(), a = new THREE.Matrix4();
      for (let i = 0; i < 4; i++) {
        m.makeTranslation(0.05 * i * i * 0.4, 0, i * 0.25).multiply(a.makeRotationY(0.1 * i));
        list.push(limb(0.022 - 0.004 * i, 0.02 - 0.004 * i, 0.25, m));
      }
      return mergeGeos(list);
    })();
    reefGeos.push(headG, branchG, fanG, whipG);
    // coral and rock get the world-space noise texture (heads and branches; fans and whips stay plain colour)
    const reefMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    reefMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGpfP;').replace('#include <project_vertex>',
        '#include <project_vertex>\nvGpfP = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGpfP;\n' + REEF_NOISE_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = gpfRock( diffuseColor.rgb, vGpfP );');
    };
    reefGeos.push(reefMat);
    reefHeads = new THREE.InstancedMesh(headG, reefMat, REEF_CAP);
    reefBranches = new THREE.InstancedMesh(branchG, reefMat, REEF_CAP);
    reefFans = new THREE.InstancedMesh(fanG, vegMat, REEF_CAP);
    reefWhips = new THREE.InstancedMesh(whipG, vegMat, REEF_CAP);
    reefMeshes.push(reefHeads, reefBranches, reefFans, reefWhips);
    for (const m of reefMeshes) { m.setColorAt(0, new THREE.Color(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = true; scene.add(m); }
    surfaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshBasicMaterial({ color: RS.SURFACE.color, transparent: true, opacity: RS.SURFACE.opacity,
      depthWrite: false, side: THREE.DoubleSide, fog: false }));
    surfaceMesh.renderOrder = 5; surfaceMesh.frustumCulled = false;
    scene.add(surfaceMesh);
  }
  natCrown.castShadow = natCrownFine.castShadow = natCrownCoarse.castShadow = natTrunk.castShadow = bushMesh.castShadow = true;
  crownMesh.castShadow = trunkMesh.castShadow = true;

  function buildTrees(keepShrubs = false) { // keepShrubs: the canopy toggle changes crowns only, so the shrub scan is not redone
    const nat = look === 'natural';
    if (!(nat && keepShrubs && !UNDERWATER)) shrubJob = null;
    for (const m of [crownMesh, trunkMesh]) m.visible = !nat;
    for (const m of natMeshes) m.visible = nat;
    if (nat && UNDERWATER) { buildReefScenery(); grassAt = null; lodAt = null; return; } // reef: coral and gorgonians instead of trees and shrubs
    if (nat) { buildNaturalTrees(); if (!keepShrubs) { if (ARID || TIDAL || PYRIC) { shrubData = []; bushMesh.count = 0; stats.shrubs = 0; } else buildShrubs(); } buildTermites(); grassAt = null; lodAt = null; return; }
    const trees = [...collectTrees(sources.sample, sources.getFeatures?.() ?? []), ...(look === 'natural' ? apronTrees(sources.sample) : [])].slice(0, TREE_CAP);
    const ts = treeScale();
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let nc = 0, nt = 0;
    for (const t of trees) {
      const s = sources.sample(t.x, t.y);
      const z0 = s.dtm * k;
      const H = t.h * ts;
      const tr = t.snag ? Math.max(0.5, t.r * SNAG_TRUNK_R_FRAC) : TREE_TRUNK_R_M;
      const trunkH = t.snag ? H : H * (TREE_TRUNK_FRAC + 0.2);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(t.x, t.y, z0);
      dummy.scale.set(tr, tr, trunkH);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(nt, dummy.matrix);
      col.setHex(t.snag ? SNAG_COLOR : TRUNK_COLOR);
      trunkMesh.setColorAt(nt, col);
      nt++;
      if (t.snag) continue;
      const crownH = H * (1 - TREE_TRUNK_FRAC) / 2; // semi-axis; crown centre sits at the middle of the upper half
      dummy.position.set(t.x, t.y, z0 + H * TREE_TRUNK_FRAC + crownH);
      dummy.scale.set(t.r, t.r, crownH);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(nc, dummy.matrix);
      const c = colorFor(chmT(t.h)); // same ramp and CHM value as the ground under a tree in 2-D
      col.setRGB(c[0], c[1], c[2]);
      crownMesh.setColorAt(nc, col);
      nc++;
    }
    crownMesh.count = nc;
    trunkMesh.count = nt;
    for (const m of [crownMesh, trunkMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    stats.trees = nc;
    stats.snags = nt - nc;
  }

  const stats = { terrainBuilt: false, apronTreesHeld: 0, apronInstancesHeld: 0, coarseVertices: 0, coreVertices: 0, frameVertices: 0, outerVertices: 0, trees: 0, snags: 0, animals: 0, shrubs: 0, grass: 0, look };

  // Natural trees: positions are fixed at build time; which crown model each one gets is chosen from the CAMERA distance
  // (updateTrees, lod.js assignTreeTiers), so the count of full-detail trees is capped whatever the view faces.
  let treeData = [], treeTier = [];
  let trunkMats = []; // each trunk instance's matrix as built, so a trunk hidden with its crown can be put back
  const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);
  function buildNaturalTrees() {
    let trees = TIDAL || PYRIC ? [] : ARID ? DS.desertTrees(sources.getFeatures?.() ?? [], look === 'natural' ? APRON_R_M : 0) : RIVERINE ? (riverTrees ||= RV.floodplainTrees(sources.sample, riverSample, look === 'natural' ? APRON_R_M : 0)) : [...collectTrees(sources.sample, sources.getFeatures?.() ?? []), ...(ARBOREAL ? AS.canopyTrees(sources.sample, look === 'natural' ? APRON_R_M : 0) : look === 'natural' && !NIVAL ? apronTrees(sources.sample) : [])]; // arctic: no creek tree line on the apron (tundra has no trees)
    trees = trees.slice(0, TREE_CAP);
    const ts = treeScale();
    const col = new THREE.Color();
    treeData = []; trunkMats = [];
    let nt = 0, ntree = 0;
    const arb = ARBOREAL ? { palm: 0, buttress: 0, liana: 0, log: 0 } : {}; // amazon: static instances (fronds, buttress fins, lianas) placed here; crowns are placed per frame by updateTrees
    trees.forEach((t, idx) => {
      const s = RIVERINE ? riverSample(t.x, t.y) : sources.sample(t.x, t.y);
      const z0 = s.dtm * k;
      if (ARID) { // desert: mesquite and desert willow, a short trunk under a low many-lobed crown (desert/scene.js)
        const rnd = (q) => hash2(idx, q, 81);
        const f = DS.treeForm({ ...t, h: t.h * ts }, rnd);
        dummy.rotation.set((rnd(4) - 0.5) * 0.18, (rnd(5) - 0.5) * 0.18, rnd(3) * 6.28);
        dummy.position.set(t.x, t.y, z0);
        dummy.scale.set(f.trunkR, f.trunkR, f.trunkH + f.crownHalf * 0.6);
        dummy.updateMatrix();
        natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
        col.setRGB(f.bark[0] * (0.85 + 0.3 * rnd(8)), f.bark[1] * (0.85 + 0.3 * rnd(8)), f.bark[2] * (0.85 + 0.3 * rnd(8)));
        natTrunk.setColorAt(nt++, col);
        ntree++;
        treeData.push({ idx, x: t.x, y: t.y, ox: 0, oy: 0, r: f.crownR, crownH: f.crownHalf, cz: z0 + f.cz, ti: [nt - 1], gone: false, lobes: DS.crownLobes(t.kind, (q) => hash2(idx, q, 83)), rgb: DS.crownRgb(t.kind, t.u) });
        return;
      }
      if (RIVERINE) { // river: silver maple, cottonwood, willow and bluff oak, each a broad multi-lobe crown (river/scene.js)
        const rnd = (q) => hash2(idx, q, 81);
        const f = RV.treeForm({ ...t, h: t.h * ts }, rnd);
        dummy.rotation.set(0, 0, rnd(3) * 6.28);
        dummy.position.set(t.x, t.y, z0);
        dummy.scale.set(f.trunkR, f.trunkR, f.trunkH + f.crownHalf * 0.6);
        dummy.updateMatrix();
        natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
        col.setRGB(f.bark[0] * (0.85 + 0.3 * rnd(8)), f.bark[1] * (0.85 + 0.3 * rnd(8)), f.bark[2] * (0.85 + 0.3 * rnd(8)));
        natTrunk.setColorAt(nt++, col);
        ntree++;
        treeData.push({ idx, x: t.x, y: t.y, ox: 0, oy: 0, r: f.crownR, crownH: f.crownHalf, cz: z0 + f.cz, ti: [nt - 1], gone: false, lobes: RV.crownLobes(t.kind, (q) => hash2(idx, q, 83)), rgb: RV.crownRgb(t.kind, t.u) });
        return;
      }
      if (ARBOREAL) { // amazon: straight trunks, buttressed emergents with umbrella crowns, palms, snags
        const kind = t.snag ? 'snag' : t.kind ?? (t.h >= AS.TREE.EMERGENT_MIN_H ? 'emergent' : 'canopy');
        const rnd = (q) => hash2(idx, q, 81);
        const f = AS.treeForm({ ...t, h: t.h * ts, kind }, rnd);
        const crownless = !canopyOn && t.h > AS.CANOPY.HIDE_ABOVE_M; // canopy off: crowns and fronds of tall trees go, their trunks stay (the understory flocks show)
        dummy.rotation.set(kind === 'snag' ? (rnd(6) - 0.5) * 0.12 : 0, kind === 'snag' ? (rnd(7) - 0.5) * 0.12 : 0, rnd(3) * 6.28);
        dummy.position.set(t.x, t.y, z0);
        dummy.scale.set(f.trunkR, f.trunkR, kind === 'canopy' || kind === 'emergent' ? f.trunkH + f.crownHalf * 0.6 : f.trunkH);
        dummy.updateMatrix();
        natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
        col.setRGB(f.bark[0] * (0.85 + 0.3 * rnd(8)), f.bark[1] * (0.85 + 0.3 * rnd(8)), f.bark[2] * (0.85 + 0.3 * rnd(8)));
        natTrunk.setColorAt(nt++, col);
        if (kind === 'snag') return;
        ntree++;
        if (f.buttress && arb.buttress < 512) { // buttress fins around the trunk base
          dummy.rotation.set(0, 0, rnd(9) * 6.28);
          dummy.position.set(t.x, t.y, z0 - 0.3);
          dummy.scale.set(f.buttress.flare, f.buttress.flare, f.buttress.h + 0.3);
          dummy.updateMatrix();
          arbMeshes.buttress.setMatrixAt(arb.buttress, dummy.matrix);
          arbMeshes.buttress.setColorAt(arb.buttress++, col);
        }
        if (kind === 'palm') {
          if ((canopyOn || f.H <= AS.TREE.palm.HIDE_ABOVE_M) && arb.palm < TREE_CAP) { // canopy off: only subcanopy palms keep their fronds
            dummy.rotation.set(0, 0, rnd(4) * 6.28);
            dummy.position.set(t.x, t.y, z0 + f.trunkH - f.frondL * 0.12);
            dummy.scale.set(f.frondL, f.frondL, f.frondL);
            dummy.updateMatrix();
            arbMeshes.palm.setMatrixAt(arb.palm, dummy.matrix);
            const gp = 0.85 + 0.3 * rnd(5);
            const pc = t.swamp ? AS.PALM_RGB.mauritia : AS.PALM_RGB.iriartea;
            col.setRGB(pc[0] * gp, pc[1] * gp, pc[2] * gp); // palm fronds: a lighter yellow-green than the crowns
            arbMeshes.palm.setColorAt(arb.palm++, col);
          }
          return;
        }
        if (crownless) return;
        if (hash2(idx, 12, 82) < AS.LIANA.SHARE && arb.liana < AS.LIANA.CAP) { // a liana hangs from the crown rim
          const a = rnd(13) * 6.28, len = Math.min(AS.LIANA.LEN_M[0] + (AS.LIANA.LEN_M[1] - AS.LIANA.LEN_M[0]) * rnd(14), f.cz - 3);
          dummy.rotation.set(0, 0, rnd(15) * 3.14);
          dummy.position.set(t.x + Math.cos(a) * f.crownR * 0.55, t.y + Math.sin(a) * f.crownR * 0.55, z0 + f.cz);
          dummy.scale.set(AS.LIANA.WIDTH_M, AS.LIANA.WIDTH_M, len);
          dummy.updateMatrix();
          arbMeshes.liana.setMatrixAt(arb.liana, dummy.matrix);
          col.setRGB(AS.LIANA.RGB[0], AS.LIANA.RGB[1], AS.LIANA.RGB[2]);
          arbMeshes.liana.setColorAt(arb.liana++, col);
        }
        treeData.push({ idx, x: t.x, y: t.y, ox: 0, oy: 0, r: f.crownR, crownH: f.crownHalf, cz: z0 + f.cz, ti: [nt - 1], gone: false, emergent: kind === 'emergent',
          lobes: AS.crownLobes(kind, (q) => hash2(idx, q, 83)), rgb: AS.crownRgb(t.u ?? hash2(idx, 16, 84)) });
        return;
      }
      if (ACACIA && !t.snag) { // savanna: umbrella-thorn acacia, a tall bare leaning trunk that forks under a flat crown
        const Ha = t.h * ts * SV.ACACIA.heightK;
        const af = SV.acaciaForm(Ha, hash2(idx, 7, 51), hash2(idx, 8, 52), hash2(idx, 9, 53), hash2(idx, 10, 54));
        const tra = SV.ACACIA.trunkR * (0.8 + 0.4 * hash2(idx, 11, 55));
        dummy.rotation.set(af.rx, af.ry, 0);
        dummy.position.set(t.x, t.y, z0);
        dummy.scale.set(tra, tra, af.trunkH);
        dummy.updateMatrix();
        natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
        col.setRGB(SV.ACACIA.barkRgb[0], SV.ACACIA.barkRgb[1], SV.ACACIA.barkRgb[2]);
        natTrunk.setColorAt(nt++, col);
        dummy.rotation.set(af.frx, af.fry, 0); // second limb, leaving the main trunk part way up and leaning the other way
        dummy.position.set(t.x + af.fx, t.y + af.fy, z0 + af.fz);
        dummy.scale.set(tra * SV.ACACIA.forkR, tra * SV.ACACIA.forkR, af.forkH);
        dummy.updateMatrix();
        natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
        natTrunk.setColorAt(nt++, col);
        ntree++;
        const crownHa = Ha * (1 - SV.ACACIA.trunkFrac) * SV.ACACIA.crownK; // crown semi-axis; crown top then lands near the drawn height
        treeData.push({ idx, x: t.x, y: t.y, ox: af.ox, oy: af.oy, r: t.r, crownH: crownHa, cz: z0 + Ha * SV.ACACIA.trunkFrac + crownHa, ti: [nt - 2, nt - 1], gone: false });
        return;
      }
      const H = t.h * ts;
      const tr = t.snag ? Math.max(0.3, t.r * SNAG_TRUNK_R_FRAC * 0.4) : 0.45; // natural: slimmer trunks (illustrative)
      dummy.rotation.set(0, 0, hash2(idx, 3, 5) * 6.28);
      dummy.position.set(t.x, t.y, z0);
      dummy.scale.set(tr, tr, t.snag ? H : H * (TREE_TRUNK_FRAC + 0.25));
      dummy.updateMatrix();
      natTrunk.setMatrixAt(nt, dummy.matrix); trunkMats[nt] = dummy.matrix.clone();
      col.setHex(t.snag ? 0xa39e92 : 0x6e604f);
      natTrunk.setColorAt(nt++, col);
      if (t.snag) return;
      ntree++;
      const crownH = H * (1 - TREE_TRUNK_FRAC) / 2;
      treeData.push({ idx, x: t.x, y: t.y, ox: 0, oy: 0, r: t.r, crownH, cz: z0 + H * TREE_TRUNK_FRAC + crownH, ti: [nt - 1], gone: false });
    });
    natTrunk.count = nt;
    natTrunk.instanceMatrix.needsUpdate = true;
    if (natTrunk.instanceColor) natTrunk.instanceColor.needsUpdate = true;
    if (ARBOREAL) for (const f of sources.getFeatures?.() ?? []) { // fallen logs: a mossy trunk on each refuge log (the feature's moss mound stays under it)
      if (f.kind !== 'fallen_log' || arb.log >= AS.FALLEN_LOG.CAP) continue;
      const lf = AS.fallenLogForm(f, (q) => hash2(Math.round(f.x * 10), Math.round(f.y * 10) + q, 87));
      dummy.rotation.set(0, lf.tilt, lf.rot);
      dummy.position.set(f.x, f.y, sources.sample(f.x, f.y).dtm * k + lf.lift);
      dummy.scale.set(lf.len, lf.r, lf.r);
      dummy.updateMatrix();
      arbMeshes.log.setMatrixAt(arb.log, dummy.matrix);
      col.setRGB(lf.rgb[0], lf.rgb[1], lf.rgb[2]);
      arbMeshes.log.setColorAt(arb.log++, col);
    }
    if (ARBOREAL) for (const [name, n] of Object.entries(arb)) {
      const m = arbMeshes[name];
      m.count = n; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    treeTier = [];
    stats.trees = ntree; stats.snags = nt - ntree * (ACACIA ? 2 : 1); // savanna trees carry two trunk instances each
    lodAt = null;
  }
  /** Reef: coral heads, branching coral and gorgonians from the reef features (static; the counts are a few hundred, so no level of detail). */
  function buildReefScenery() {
    treeData = []; trunkMats = []; treeTier = []; shrubData = [];
    natTrunk.count = 0; natCrown.count = natCrownFine.count = natCrownCoarse.count = 0; bushMesh.count = 0;
    stats.trees = 0; stats.snags = 0; stats.shrubs = 0;
    const col = new THREE.Color();
    const n = { head: 0, branch: 0, fan: 0, whip: 0 };
    const put = (mesh, i, x, y, z, sx, sy, sz, rot, rgb) => {
      dummy.rotation.set(0, 0, rot); dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix); col.setRGB(rgb[0], rgb[1], rgb[2]); mesh.setColorAt(i, col);
    };
    (sources.getFeatures?.() ?? []).forEach((f, idx) => {
      const z0 = sources.sample(f.x, f.y).dtm * k;
      const u = (a, b) => hash2(idx, a, b);
      if (f.kind === 'coral_head' && n.head < REEF_CAP) {
        const h = RS.coralHeadForm(f.r, u(1, 61), u(2, 62), u(3, 63));
        put(reefHeads, n.head++, f.x, f.y, z0 - (f.dh || 0) * k + h.rz * 0.6, h.rx, h.ry, h.rz, h.rot, h.rgb);
      } else if (f.kind === 'branching_coral' && n.branch < REEF_CAP) {
        const b = RS.branchingForm(f.r, f.veg, u(4, 64), u(5, 65));
        put(reefBranches, n.branch++, f.x, f.y, z0 - (f.dh || 0) * k, b.w, b.w, b.h, b.rot, b.rgb);
      } else if (f.kind === 'gorgonian') {
        const g = RS.gorgonianForm(f.veg, u(6, 66), u(7, 67), u(8, 68));
        if (g.kind === 'fan' && n.fan < REEF_CAP) put(reefFans, n.fan++, f.x, f.y, z0, 1, g.w, g.h, g.rot, g.rgb);
        else if (g.kind === 'whip' && n.whip < REEF_CAP) put(reefWhips, n.whip++, f.x, f.y, z0, 1, 1, g.h, g.rot, g.rgb);
      }
    });
    reefHeads.count = n.head; reefBranches.count = n.branch; reefFans.count = n.fan; reefWhips.count = n.whip;
    for (const m of reefMeshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    stats.reef = n;
  }
  /** Savanna: one termite spire per ant-mound feature (termiteSpire sizes it from the feature's radius). */
  function buildTermites() {
    if (!termiteMesh) return;
    const col = new THREE.Color();
    let n = 0;
    for (const f of sources.getFeatures?.() ?? []) {
      if (n >= SV.TERMITE.cap) break;
      if (!SV.isTermiteKind(f.kind)) continue;
      const sp = SV.termiteSpire(f.r, hash2(n, 13, 56));
      dummy.rotation.set(0, 0, hash2(n, 14, 57) * 6.28);
      dummy.position.set(f.x, f.y, sources.sample(f.x, f.y).dtm * k);
      dummy.scale.set(sp.r, sp.r, sp.h);
      dummy.updateMatrix();
      termiteMesh.setMatrixAt(n, dummy.matrix);
      const v = 0.85 + 0.3 * hash2(n, 15, 58);
      col.setRGB(SV.TERMITE.rgb[0] * v, SV.TERMITE.rgb[1] * v, SV.TERMITE.rgb[2] * v);
      termiteMesh.setColorAt(n++, col);
    }
    termiteMesh.count = n;
    termiteMesh.instanceMatrix.needsUpdate = true;
    if (termiteMesh.instanceColor) termiteMesh.instanceColor.needsUpdate = true;
  }
  const crownCol = new THREE.Color();
  function putCrown(mesh, n, x, y, z, sx, sz, rot, g) {
    dummy.rotation.set(0, 0, rot);
    if (ACACIA) { z += sz * (1 - ACACIA_FLAT); sx *= ACACIA_SPREAD; sz *= ACACIA_FLAT; } // savanna: flat-topped umbrella crowns
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sx, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    if (ACACIA) crownCol.setRGB(SV.ACACIA.crownRgb[0] * g, SV.ACACIA.crownRgb[1] * g, SV.ACACIA.crownRgb[2] * g); // dry-season acacia, olive-grey
    else crownCol.setRGB(0.42 * g, 0.53 * g, 0.26 * g); // late-summer cottonwood green, illustrative
    mesh.setColorAt(n, crownCol);
  }
  function updateTrees(cx, cy, cz) {
    const nT = treeData.length;
    const dists = new Array(nT);
    for (let i = 0; i < nT; i++) { const t = treeData[i]; dists[i] = Math.hypot(t.x - cx, t.y - cy, t.cz - cz); }
    treeTier = assignTreeTiers(dists, treeTier);
    let n0 = 0, n1 = 0, nC = 0, trunkDirty = false;
    const tierCount = [0, 0, 0, 0];
    stats.apronTreesHeld = 0;
    const cam = { x: cx, y: cy, z: cz };
    for (let i = 0; i < nT; i++) {
      const t = treeData[i], idx = t.idx, tier = treeTier[i];
      tierCount[tier]++;
      // crown in the line of sight: the whole tree steps aside. Amazon emergents are broad umbrellas that would hide the target whenever it sits in the forest below
      // them, so they test with a tighter radius and, when in the way, stay up as a thinned tuft (trunk kept) instead of vanishing.
      const inWay = blocksView(cam, target, { x: t.x + t.ox, y: t.y + t.oy, z: t.cz }, t.emergent ? t.r * EMERGENT_BLOCK_K : Math.max(t.r, t.crownH));
      const held = !stats.terrainBuilt && (t.x < FRAME_MIN || t.x >= FRAME_MAX || t.y < FRAME_MIN || t.y >= FRAME_MAX); // apron tree: stays down until the apron ground mesh exists (APR-6), then the next pass stands it up with the mesh
      if (held) stats.apronTreesHeld++;
      const gone = held || (inWay && !t.emergent), thin = !held && inWay && t.emergent;
      if (gone !== t.gone) { // its trunk goes and comes back with the crown (no bare pole left standing)
        t.gone = gone; trunkDirty = true;
        for (const i2 of t.ti) natTrunk.setMatrixAt(i2, gone ? ZERO_MAT : trunkMats[i2]);
      }
      if (gone) continue;
      if (t.lobes) { // amazon: broad multi-lobe crowns, all lobes near the camera, fewer and wider ones far off
        const nl = thin ? Math.min(3, t.lobes.length) : tier <= 1 ? t.lobes.length : tier === 2 ? 4 : 3, grow = (tier <= 1 ? 1 : tier === 2 ? 1.3 : 1.5) * (thin ? EMERGENT_THIN_K : 1);
        const mesh = tier === 0 ? natCrownFine : tier === 1 ? natCrown : natCrownCoarse;
        for (let l = 0; l < nl; l++) {
          const lb = t.lobes[l], R = t.r * lb.sr * grow, rr = t.r * lb.rr * (thin ? EMERGENT_THIN_K : 1);
          dummy.rotation.set(0, 0, lb.a);
          dummy.position.set(t.x + Math.cos(lb.a) * rr, t.y + Math.sin(lb.a) * rr, t.cz + t.crownH * lb.dz);
          dummy.scale.set(R, R, Math.max(0.5, t.crownH * lb.sz * (tier <= 1 ? 1 : 1.15)));
          dummy.updateMatrix();
          const idxN = tier === 0 ? n0++ : tier === 1 ? n1++ : nC++;
          mesh.setMatrixAt(idxN, dummy.matrix);
          crownCol.setRGB(t.rgb[0] * lb.g, t.rgb[1] * lb.g, t.rgb[2] * lb.g);
          mesh.setColorAt(idxN, crownCol);
        }
        continue;
      }
      if (tier <= 1) { // four lobes: an irregular, cottonwood-like crown
        for (let l = 0; l < 4; l++) {
          const a = hash2(idx, l, 21) * 6.28, rr = t.r * (0.35 + 0.25 * hash2(idx, l, 22));
          const lr = t.r * (0.55 + 0.2 * hash2(idx, l, 23));
          putCrown(tier === 0 ? natCrownFine : natCrown, tier === 0 ? n0++ : n1++, t.x + t.ox + Math.cos(a) * rr, t.y + t.oy + Math.sin(a) * rr,
            t.cz + t.crownH * (hash2(idx, l, 24) - 0.4) * 0.8, lr, t.crownH * (0.6 + 0.3 * hash2(idx, l, 25)), a, 0.85 + 0.25 * hash2(idx, l, 26));
        }
      } else if (tier === 2) { // two lobes covering the same envelope
        for (let l = 0; l < 2; l++) {
          const a = hash2(idx, l, 21) * 6.28, rr = t.r * 0.3;
          putCrown(natCrownCoarse, nC++, t.x + t.ox + Math.cos(a) * rr, t.y + t.oy + Math.sin(a) * rr, t.cz, t.r * 0.8, t.crownH * 0.85, a, 0.97);
        }
      } else { // one blob
        putCrown(natCrownCoarse, nC++, t.x + t.ox, t.y + t.oy, t.cz, t.r * 0.95, t.crownH * 0.9, hash2(idx, 0, 21) * 6.28, 0.97);
      }
    }
    natCrownFine.count = n0; natCrown.count = n1; natCrownCoarse.count = nC;
    if (trunkDirty) natTrunk.instanceMatrix.needsUpdate = true;
    for (const m of [natCrownFine, natCrown, natCrownCoarse]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    stats.treeTiers = tierCount;
  }

  // Shrub candidates over the whole frame are found once; which of them are drawn, and how big, follows the camera (updateShrubs).
  // The scan (about 445,000 candidates, one terrain sample each) is not on the path to the first picture: it runs a few milliseconds per frame
  // (stepShrubs, from frame()) and the instances are placed when it finishes. A rebuild of the terrain restarts it.
  let shrubData = [], shrubJob = null;
  const SHRUB_SLICE_MS = 5; // illustrative: time budget of the scan per frame
  function buildShrubs() {
    shrubData = [];
    shrubJob = { y: FRAME_MIN + SHRUB_STEP_M / 2 };
    bushMesh.count = 0;
    if (arbMeshes) arbMeshes.uPalm.count = arbMeshes.heli.count = arbMeshes.sapling.count = 0;
    stats.shrubs = 0;
  }
  function stepShrubs(budgetMs) {
    if (!shrubJob) return;
    const t0 = performance.now();
    do { shrubRow(shrubJob.y); shrubJob.y += SHRUB_STEP_M; } while (shrubJob.y < FRAME_MAX && performance.now() - t0 < budgetMs);
    if (shrubJob.y >= FRAME_MAX) { shrubJob = null; lodAt = null; } // done: the next frame assigns them to the camera
  }
  function shrubRow(y) {
      for (let x = FRAME_MIN + SHRUB_STEP_M / 2; x < FRAME_MAX; x += SHRUB_STEP_M) {
        const n = shrubData.length;
        const h39 = hash2(Math.round(x), Math.round(y), 39);
        if (ARBOREAL && h39 > AS.UNDERSTORY.KEEP) continue; // amazon: the densest class keeps the most, so no sample is needed for the rest
        if (ACACIA && h39 > SV.SCRUB.keep) continue; // savanna: sparser thorn scrub
        const jx = x + (hash2(Math.round(x), Math.round(y), 31) - 0.5) * SHRUB_STEP_M;
        const jy = y + (hash2(Math.round(x), Math.round(y), 32) - 0.5) * SHRUB_STEP_M;
        const s = sources.sample(jx, jy);
        if (ARBOREAL) { // amazon: dense understory (and a thin scatter where it is moderate): saplings, understory palms, Heliconia clumps
          const dense = s.cover === Cover.SHRUB, sparse = s.cover === Cover.SHORTGRASS && (s.under ?? 0) > AS.UNDERSTORY.UNDER_SPARSE_AT;
          if ((!dense && !sparse) || h39 > (dense ? AS.UNDERSTORY.KEEP : AS.UNDERSTORY.KEEP * AS.UNDERSTORY.SPARSE_KEEP)) continue;
          const pl = AS.understoryPlant(hash2(n, 1, 33), hash2(n, 2, 34), hash2(n, 3, 35), 0.85 + 0.3 * hash2(n, 5, 37));
          shrubData.push({ x: jx, y: jy, z: s.dtm * k, h: pl.h, r: pl.w, sy: 1, rot: hash2(n, 4, 36) * 6.28, g: 1, u: hash2(n, 6, 38), kind: pl.kind, rgb: pl.rgb });
          continue;
        }
        if (s.cover !== Cover.SHRUB) continue;
        const h = NIVAL ? AR.shrubForm(s.veg, hash2(n, 1, 33)).h : Math.min(2.2, Math.max(0.4, s.veg)) * (0.8 + 0.4 * hash2(n, 1, 33)) * (ACACIA ? SV.SCRUB.heightK : 1); // arctic: knee-high dwarf willow
        shrubData.push({ x: jx, y: jy, z: s.dtm * k, h, r: (NIVAL ? 0.25 + 0.35 * hash2(n, 2, 34) : (0.5 + 0.6 * hash2(n, 2, 34))) * (ACACIA ? SV.SCRUB.widthK : 1), sy: 0.8 + 0.3 * hash2(n, 4, 36), rot: hash2(n, 3, 35) * 6.28,
          g: 0.85 + 0.3 * hash2(n, 5, 37), u: hash2(n, 6, 38) });
      }
  }
  function updateShrubs(cx, cy) {
    const col = new THREE.Color();
    let n = 0, nP = 0, nH = 0, nS = 0;
    for (const sh of shrubData) {
      if (n + nP + nH + nS >= 8192) break;
      const lod = shrubLod(Math.hypot(sh.x - cx, sh.y - cy), sh.u);
      if (!lod) continue;
      const f = lod.fade, w = lod.scale * f, h = sh.h * f;
      if (sh.kind === 'palm' || sh.kind === 'heliconia') { // fan of fronds / upright paddle leaves, scaled to the plant's height
        const pal = sh.kind === 'palm', L = h * (pal ? 1.15 : 1.5) * (0.6 + 0.4 * lod.scale);
        const m = pal ? arbMeshes.uPalm : arbMeshes.heli;
        dummy.rotation.set(0, 0, sh.rot);
        dummy.position.set(sh.x, sh.y, sh.z + (pal ? h * 0.35 : 0));
        dummy.scale.set(L, L, L);
        dummy.updateMatrix();
        const i = pal ? nP++ : nH++;
        m.setMatrixAt(i, dummy.matrix);
        col.setRGB(sh.rgb[0], sh.rgb[1], sh.rgb[2]);
        m.setColorAt(i, col);
        continue;
      }
      if (sh.kind === 'sapling') { // broad-leaved sapling: a thin stem with a few leaf clusters (geometry: amazon/scene.js saplingData, unit height)
        const L = h * (0.7 + 0.3 * lod.scale);
        dummy.rotation.set(0, 0, sh.rot);
        dummy.position.set(sh.x, sh.y, sh.z);
        dummy.scale.set(L, L, L);
        dummy.updateMatrix();
        arbMeshes.sapling.setMatrixAt(nS, dummy.matrix);
        col.setRGB(sh.rgb[0], sh.rgb[1], sh.rgb[2]);
        arbMeshes.sapling.setColorAt(nS++, col);
        continue;
      }
      let hh = h, zz = sh.z;
      if (NIVAL && snowFrame) { // arctic: a willow under the snow is not drawn; one in thin snow shows only what stands above it
        const sd = xrayOn ? 0 : AR.fieldDepthM(snowFrame, snowApron, sh.x, sh.y, melt);
        if (sd >= h * 0.6) continue;
        hh = h - sd; zz = sh.z + sd;
      }
      dummy.rotation.set(0, 0, sh.rot);
      dummy.position.set(sh.x, sh.y, zz + hh * 0.4);
      dummy.scale.set(sh.r * w, sh.r * sh.sy * w, hh * 0.45);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(n, dummy.matrix);
      if (NIVAL) col.setRGB(0.3 * sh.g, 0.3 * sh.g, 0.17 * sh.g);
      else if (RIVERINE) col.setRGB(0.27 * sh.g, 0.38 * sh.g, 0.16 * sh.g); // willow
      else if (ACACIA) col.setRGB(SV.SCRUB.rgb[0] * sh.g, SV.SCRUB.rgb[1] * sh.g, SV.SCRUB.rgb[2] * sh.g); // thorn scrub, olive-grey
      else col.setRGB(0.46 * sh.g, 0.54 * sh.g, 0.36 * sh.g); // sagebrush / snowberry green, illustrative
      bushMesh.setColorAt(n++, col);
    }
    bushMesh.count = n;
    bushMesh.instanceMatrix.needsUpdate = true;
    if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
    if (arbMeshes) for (const [m, c] of [[arbMeshes.uPalm, nP], [arbMeshes.heli, nH], [arbMeshes.sapling, nS]]) {
      m.count = c; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    stats.shrubs = n + nP + nH + nS;
  }

  // Grass tufts around the CAMERA with a density that falls smoothly with distance (lod.js): kept tufts are a fixed subset of a world
  // lattice (hash < keep), so moving the camera only fades tufts in or out at the rim, never reshuffles them. Past the rim the ground
  // colour carries the grass look.
  let grassAt = null;
  let lodAt = null; // camera position the trees and shrubs were last assigned for
  function updateGrass(cx, cy) {
    if (look !== 'natural') return;
    const gp = grassParams(dist);
    if (grassAt && grassAt.level === gp.level && Math.hypot(cx - grassAt.x, cy - grassAt.y) < gp.R * LOD_REBUILD_FRAC && Math.abs(Math.log(gp.d0 / grassAt.d0)) < 0.15 && !(NIVAL && Math.abs(melt - grassAt.melt) > MELT_REBUILD)) return;
    grassAt = { x: cx, y: cy, d0: gp.d0, level: gp.level, melt };
    const col = new THREE.Color();
    const stride = 1 << gp.level, s0 = GRASS_BASE_STEP_M;
    let n = 0;
    const i0 = Math.floor((cx - gp.R) / s0 / stride) * stride, i1 = Math.ceil((cx + gp.R) / s0 / stride) * stride;
    const j0 = Math.floor((cy - gp.R) / s0 / stride) * stride, j1 = Math.ceil((cy + gp.R) / s0 / stride) * stride;
    for (let j = j0; j <= j1 && n < GRASS_CAP; j += stride) {
      for (let i = i0; i <= i1 && n < GRASS_CAP; i += stride) {
        const x = (i + hash2(i, j, 41) * stride) * s0, y = (j + hash2(i, j, 42) * stride) * s0;
        if (x < FRAME_MIN || y < FRAME_MIN || x >= FRAME_MAX || y >= FRAME_MAX) continue;
        const t = grassTuft(Math.hypot(x - cx, y - cy), gp, hash2(i, j, 43));
        if (!t) continue;
        const s = sources.sample(x, y);
        const g = grassFor(s);
        if (!g) continue;
        if ((ARBOREAL || NIVAL || RIVERINE || ARID || TIDAL || PYRIC) && hash2(i, j, 48) > g.keep) continue; // amazon: the forest floor has scattered ferns and seedlings, not a sward; arctic: sparse tussocks
        const hv = 0.7 + 0.6 * hash2(i, j, 44);
        let h = g.h * hv * t.fade, sd = 0;
        if (NIVAL && snowFrame) { // arctic: the tuft stands in the snow, so only what is above the snow shows
          sd = xrayOn ? 0 : AR.fieldDepthM(snowFrame, snowApron, x, y, melt); // X-ray: the snow is ghosted, the tuft stands at full height
          if (sd > 0.55 * h) continue; // buried: only a tuft well above the snow shows, so a snowfield is not dotted with blades
          h -= sd;
          if (h < 0.03) continue;
        }
        const w = NIVAL ? Math.max(0.2, g.h * hv * 2.1) * t.scale * (0.4 + 0.6 * t.fade) : ARBOREAL ? g.h * hv * 2.4 * Math.min(t.scale, 1.6) * (0.4 + 0.6 * t.fade) : Math.max(0.25, g.h * hv * 0.9) * t.scale * (0.4 + 0.6 * t.fade); // amazon: fern rosettes are unit-length fans, so height follows width
        dummy.rotation.set(0, 0, hash2(i, j, 45) * 6.28);
        dummy.position.set(x, y, s.dtm * k - 0.02 + sd);
        dummy.scale.set(w, w, ARBOREAL ? w * t.fade : h);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(n, dummy.matrix);
        const v = 0.85 + 0.3 * hash2(i, j, 46);
        const dry = hash2(i, j, 47) - 0.5; // per-tuft hue: greener to drier straw (illustrative, TUFT_HUE_SWING)
        col.setRGB(g.color[0] * v * (1 + TUFT_HUE_SWING * dry), g.color[1] * v * (1 + 0.3 * TUFT_HUE_SWING * dry), g.color[2] * v * (1 - 1.6 * TUFT_HUE_SWING * dry));
        grassMesh.setColorAt(n++, col);
      }
    }
    grassMesh.count = n;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    stats.grass = n;
  }
  /** Trees and shrubs re-tiered from the camera position once it has moved a little (cheap: a few hundred distances). */
  function updateVegetationLod() {
    if (look !== 'natural') return;
    const c = camera.position;
    if (lodAt && Math.hypot(c.x - lodAt.x, c.y - lodAt.y, c.z - lodAt.z) < Math.max(1, 0.01 * dist) && !(NIVAL && Math.abs(melt - lodAt.melt) > MELT_REBUILD)) return;
    lodAt = { x: c.x, y: c.y, z: c.z, melt };
    updateTrees(c.x, c.y, c.z);
    updateShrubs(c.x, c.y);
  }
  let floorHollow = null;
  /** Arctic: the snow fields (late-winter depth and bare-at melt per texel, src/arctic/scene.js) from the sim's snowpack, uploaded as the shader's textures. */
  function buildSnowFields() {
    const sp = arcticSnowpack();
    const mk = (spec) => {
      const f = AR.snowFieldFor(sp, spec); // memoised (ui.js fills it in idle time after load)
      const t = new THREE.DataTexture(f.data, f.n, f.n, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
      snowTexs.push(t);
      return { f, t };
    };
    const a = mk(AR.SNOW_FIELD.FRAME), b = mk(AR.SNOW_FIELD.APRON);
    snowFrame = a.f; snowApron = b.f;
    terrU.uSnowTex.value = a.t; terrU.uSnowT.value.set(a.f.x0, a.f.y0, a.f.cell, a.f.n);
    terrU.uSnowTexA.value = b.t; terrU.uSnowTA.value.set(b.f.x0, b.f.y0, b.f.cell, b.f.n);
  }
  const desertSample = ARID ? DS.apronSampler(sources.sample) : null; // the frame's terrain plus the distant ranges of the apron (desert/scene.js)
  let desertScene = null;
  const desertView = { signals: true };
  const dLight = { hour: null, moon: null }; // setDesertClock override (debug and screenshots)
  const fogCol = new THREE.Color();
  /** Desert: the hour and moon from sim.desert() (else a fixed dusk) light the scene: sky dome, haze, sun or moon light, hemisphere; then the scenery and signal layer update. */
  function updateDesert() {
    if (!desertScene) return;
    let d = null;
    try { d = sources.getDesert?.() || null; } catch (_) { d = null; }
    const L = DS.lighting(dLight.hour ?? d?.hour, dLight.moon ?? d?.moon);
    const u = skyDome.material.uniforms;
    u.uTop.value.setRGB(...L.sky.top); u.uMid.value.setRGB(...L.sky.mid); u.uHor.value.setRGB(...L.fog); u.uSunC.value.setRGB(...L.skyGlow);
    skySun.set(...L.sunDir);
    fogCol.setRGB(...L.fog); fog.color.copy(fogCol);
    lightDir.set(...L.lightDir);
    sun.color.setRGB(...L.sunColor); sun.intensity = L.sunIntensity;
    hemi.color.setRGB(...L.hemiSky); hemi.groundColor.setRGB(...L.hemiGround); hemi.intensity = L.hemiIntensity;
    desertScene.update({ camera, desert: desertView.signals ? d : null, now: opts.getTime ? Number(opts.getTime()) || 0 : 0, dist, light: L });
  }
  function buildDesert(nat) {
    if (!nat) return;
    desertScene = DS.createDesertScene(THREE, { scene, sample: sources.sample, features: sources.getFeatures?.() ?? [], k });
    stats.shrubs = desertScene.stats.shrubs;
  }
  const topendSample = PYRIC ? TE.apronSampler(sources.sample) : null; // the frame's terrain plus the woodland carried past its edge (topend/scene.js)
  let topendScene = null;
  function buildTopend(nat) {
    if (!nat) return;
    topendScene = TE.createTopendScene(THREE, { scene, sample: sources.sample, apronSample: topendSample, features: sources.getFeatures?.() ?? [], k, apronR: APRON_R_M });
    terrU.uBurnTex.value = topendScene.burnTex; terrU.uBurnT.value.copy(topendScene.uniforms.uBurnT.value); terrU.uBurnOn.value = 0;
    stats.trees = topendScene.stats.trees;
    grassAt = null;
  }
  /** Top End: the fire from sim.topend() drives the ground colour (a data texture, a few updates a second), flames and smoke; the grass is re-placed when the burn has changed. */
  function updateTopend() {
    if (!topendScene) return;
    let te = null;
    try { te = sources.getTopend?.() || null; } catch (_) { te = null; }
    const r = topendScene.update({ camera, te, dist, nowMs: performance.now() });
    terrU.uBurnOn.value = topendScene.uniforms.uBurnOn.value; terrU.uBurnT.value.copy(topendScene.uniforms.uBurnT.value);
    if (r.grassDirty) grassAt = null;
    if (te && te.wind && Number.isFinite(te.wind.dirDeg)) { const w = TE.windVec(te.wind); animU.uWindDir.value.set(w[0], w[1]); }
  }
  const mangroveSample = TIDAL ? MG.apronSampler(sources.sample) : null; // the frame's terrain plus the landward woodland of the apron (mangrove/scene.js)
  let mangroveScene = null, mgState = null;
  const mgCrabs = new Map(); // crab id -> sim.mangrove().crabs entry this frame (escape stage)
  const mangroveView = { tide: true, colonies: true, stages: true, passes: true, fear: false };
  function buildMangrove(nat) {
    if (!nat) return;
    mangroveScene = MG.createMangroveScene(THREE, { scene, sample: sources.sample, apronSample: mangroveSample, k, apronR: APRON_R_M });
    stats.trees = mangroveScene.stats.trees;
  }
  /** Mangrove: the tide height from sim.mangrove() moves the one water disc and the shader's surface; crabs' escape stages are mapped by id for the poses. */
  function updateMangrove() {
    if (!mangroveScene) return;
    try { mgState = sources.getMangrove?.() || null; } catch (_) { mgState = null; }
    mgCrabs.clear();
    for (const c of mgState?.crabs ?? []) mgCrabs.set(c.id, c);
    mangroveScene.update({ camera, mg: mgState, dist });
    terrU.uTideZ.value = mangroveScene.tideZ();
    mgClip.constant = -mangroveScene.tideZ(); // keep what is above the water surface (z >= tideZ)
  }
  const riverSample = RIVERINE ? RV.apronSampler(sources.sample) : null; // the frame's terrain plus the apron's limestone bluffs (river/scene.js)
  let riverScene = null, riverTrees = null;
  const riverView = { flow: true, streaks: true, cut: false }; // river toggles (setRiverView)
  let riverFogUnder = false;
  function buildRiver(nat) {
    if (!nat) return;
    const f = sources.getFeatures?.() ?? [];
    const ids = sources.getRiverGeometry?.() ?? {};
    riverScene = RV.createRiverScene(THREE, { scene, sample: sources.sample, apronSample: riverSample, k, timeU: animU.uTime, sunDir, dams: ids.dams || [], lodge: ids.lodge || null, features: f.filter((q) => q.kind === 'snag' || q.kind === 'log') });
    terrU.uRivSurf.value = riverScene.surfaceZ();
  }
  // The terrain is built in two stages so the first switch to 3-D does not block: buildTerrain() makes a coarse single-mesh placeholder
  // (COARSE_CELL_M, no hole, no blur: about 10,000 samples) and queues the real meshes as a generator (terrainSteps); frame() runs it in slices of
  // TERRAIN_SLICE_MS, and when the last mesh is built the placeholder is swapped for the real group in one step (no overlap, no half-refined frame).
  // A rebuild (look, exaggeration) cancels the job and disposes whatever it had made, so GPU buffers stay flat across rebuilds.
  let terrainJob = null; // { gen, coarse }
  function buildTerrain() {
    terrainJob = null;
    disposeTerrain();
    R.computeDomains?.(sources.sample); // shared CHM domain; identical to what the 2-D renderer computes
    terrainGroup = new THREE.Group();
    const skirt = SKIRT_ERR_M * k;
    const nat = look === 'natural';
    if (ARBOREAL && !floorHollow) floorHollow = AS.hollowField(sources.sample); // amazon: damp-hollow field, cached once on a coarse lattice
    const colorOf = nat ? (PYRIC ? TE.groundColor : TIDAL ? MG.groundColor : ARID ? DS.groundColor : RIVERINE ? RV.bedColor : NIVAL ? AR.groundColor : ARBOREAL ? (s, x, y) => AS.groundColor(naturalColor(s, x, y), s, { tone: AS.litterTone(x, y), hollow: floorHollow(x, y) }) : naturalColor) : undefined; // amazon: dark litter, silty floodplain, muddy wet ground
    const waterOf = nat ? (UNDERWATER || RIVERINE || TIDAL || PYRIC ? () => false : (s) => s.cover === Cover.WATER) : undefined; // reef: Cover.WATER is the emergent crest, not water to draw
    if (NIVAL && nat && !snowFrame) buildSnowFields();
    if (terrU.uGpfWaterTex.value !== waterTexOff) terrU.uGpfWaterTex.value.dispose();
    terrU.uGpfWaterTex.value = waterTexOff;
    stats.look = look;
    stats.terrainBuilt = false;
    applyLook();
    // Stage 1: the placeholder, one 20 m mesh over the whole frame.
    const coarse = meshFromGrid(buildGrid({ x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell: COARSE_CELL_M, sample: sources.sample,
      exaggeration: k, skirtDepth: skirt, surfaceVeg: surf, colorOf, waterOf }));
    terrainGroup.add(coarse);
    stats.coarseVertices = coarse.geometry.attributes.position.count;
    scene.add(terrainGroup);
    // Stage 2: the real meshes, in slices.
    terrainJob = { gen: terrainSteps({ skirt, nat, colorOf, waterOf }), coarse };
    apronHeld = []; stats.apronInstancesHeld = 0;
    if (RIVERINE) buildRiver(nat);
    if (ARID) buildDesert(nat);
    if (TIDAL) buildMangrove(nat);
    if (PYRIC) buildTopend(nat);
    if (nat) for (const sc of [riverScene, desertScene, mangroveScene, topendScene]) holdApronInstances(sc?.group);
    buildTrees();
  }
  function* terrainSteps({ skirt, nat, colorOf, waterOf }) {
    const coreBox = { x0: -CORE_HALF, y0: -CORE_HALF, x1: CORE_HALF, y1: CORE_HALF };
    const innerBox = { x0: -INNER_HALF_M, y0: -INNER_HALF_M, x1: INNER_HALF_M, y1: INNER_HALF_M };
    const ROWS = TERRAIN_CHUNK_ROWS;
    // Outer range: 10 m cells over the whole 2 km frame with a hole under the central 1 km; hole and frame-edge skirts hide cracks.
    const outer = yield* buildGridSteps({ x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX, cell: OUTER_CELL_M,
      sample: sources.sample, exaggeration: k, skirtDepth: skirt, hole: innerBox, surfaceVeg: surf, colorOf, waterOf, colorBlur: 0.5, waterFineM: WATER_FINE_M }, ROWS);
    // Central 1 km at 2.5 m under a hole for the core, geomorphed at its edge onto the 10 m outer mesh (whose nodes are at FRAME_MIN + n * 10).
    const frame = yield* buildGridSteps({ ...innerBox, cell: FRAME_CELL_M,
      sample: sources.sample, exaggeration: k, skirtDepth: skirt, hole: coreBox, surfaceVeg: surf, colorOf, waterOf, colorBlur: nat ? 2 : 0.5,
      morph: { x0: FRAME_MIN, y0: FRAME_MIN, cell: OUTER_CELL_M, band: OUTER_MORPH_BAND_M } }, ROWS);
    const core = yield* buildGridSteps({ ...coreBox, cell: CORE_CELL_M, sample: sources.sample, exaggeration: k, skirtDepth: skirt, surfaceVeg: surf, colorOf, waterOf,
      morph: { x0: innerBox.x0, y0: innerBox.y0, cell: FRAME_CELL_M, band: CORE_MORPH_BAND_M },
      colorEdge: nat ? { band: TERRAIN_COLOR_BAND_M, blurM: TERRAIN_COLOR_BLUR_M } : null }, ROWS);
    let apron = null;
    if (nat) { // apron: the same base terrain carried past the frame edge, trimmed to a disc; scenery only, the model stops at the frame
      const A = Math.ceil(APRON_R_M / APRON_CELL_M) * APRON_CELL_M;
      apron = trimToDisc(yield* buildGridSteps({ x0: -A, y0: -A, x1: A, y1: A, cell: APRON_CELL_M, sample: PYRIC ? topendSample : TIDAL ? mangroveSample : ARID ? desertSample : RIVERINE ? riverSample : UNDERWATER || ARBOREAL || NIVAL ? sources.sample : apronSampler(sources.sample), // reef, amazon and arctic: their own terrain runs on past the frame; no plains creek band exaggeration: k,
        hole: { x0: FRAME_MIN, y0: FRAME_MIN, x1: FRAME_MAX, y1: FRAME_MAX }, holeSkirtDepth: skirt, surfaceVeg: surf, colorOf, waterOf, colorBlur: 0.5 }, ROWS), APRON_R_M);
    }
    return { core, frame, outer, apron };
  }
  // APR-6: the biome scene modules (desert, mangrove, Top End, river) place their apron trees in the same instanced meshes as the frame's, up front, so they would stand
  // on the empty sky-coloured ground until the apron ground mesh is built. Their instances beyond the frame are scaled to zero until finishTerrain puts them back (view only).
  let apronHeld = [];
  function holdApronInstances(group) {
    if (!group) return;
    group.traverse((m) => {
      if (!m.isInstancedMesh || !m.instanceMatrix) return;
      const a = m.instanceMatrix.array, held = [];
      for (let i = 0; i < m.count; i++) {
        const o = i * 16, x = a[o + 12], y = a[o + 13];
        if (x >= FRAME_MIN && x < FRAME_MAX && y >= FRAME_MIN && y < FRAME_MAX) continue;
        held.push(i, ...a.subarray(o, o + 11)); a.fill(0, o, o + 11); // the 3 x 3 part (rotation and scale) to zero, the translation (12..14) kept
      }
      if (held.length) { m.instanceMatrix.needsUpdate = true; apronHeld.push({ m, held }); stats.apronInstancesHeld += held.length / 12; }
    });
  }
  function releaseApronInstances() {
    for (const { m, held } of apronHeld) {
      const a = m.instanceMatrix.array;
      for (let j = 0; j < held.length; j += 12) a.set(held.slice(j + 1, j + 12), held[j] * 16);
      m.instanceMatrix.needsUpdate = true;
    }
    apronHeld = []; stats.apronInstancesHeld = 0;
  }
  /** Swap the placeholder for the real meshes: one step, so no frame shows both. */
  function finishTerrain({ core, frame, outer, apron }, coarse) {
    terrainGroup.remove(coarse); coarse.geometry.dispose();
    if (outer.fineField) { // the outer mesh's shore fields (texture.js waterFields at 2.5 m), read per fragment by the terrain shader
      const f = outer.fineField, t = new THREE.DataTexture(f.data, f.cols, f.rows, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
      terrU.uGpfWaterTex.value = t;
      terrU.uGpfWaterT.value.set(f.x0, f.y0, f.cell, f.cols);
    } else terrU.uGpfWaterTex.value = waterTexOff;
    stats.coreVertices = core.positions.length / 3;
    stats.outerVertices = outer.positions.length / 3;
    stats.frameVertices = frame.positions.length / 3 + stats.outerVertices;
    if (apron) {
      stats.apronVertices = apron.positions.length / 3;
      terrainGroup.add(meshFromGrid(apron));
      // The model stops at the frame: a faint line on the ground marks it, so animals turning back there are not a mystery.
      const pts = [];
      const edge = (x, y) => pts.push(new THREE.Vector3(x, y, sources.sample(x, y).dtm * k + 0.4));
      for (let t = FRAME_MIN; t < FRAME_MAX; t += 10) edge(t, FRAME_MIN);
      for (let t = FRAME_MIN; t < FRAME_MAX; t += 10) edge(FRAME_MAX, t);
      for (let t = FRAME_MAX; t > FRAME_MIN; t -= 10) edge(t, FRAME_MAX);
      for (let t = FRAME_MAX; t > FRAME_MIN; t -= 10) edge(FRAME_MIN, t);
      terrainGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: EDGE_LINE_OPACITY, depthWrite: false })));
    }
    terrainGroup.add(meshFromGrid(outer));
    terrainGroup.add(meshFromGrid(frame));
    terrainGroup.add(meshFromGrid(core));
    stats.terrainBuilt = true;
    releaseApronInstances(); lodAt = null; wake = 3; // the apron trees stand up in the frame the apron ground appears
  }
  /** Run the queued terrain build for about budgetMs (at least one step). Called from frame(); a finished job swaps the meshes in. */
  function stepTerrain(budgetMs) {
    const job = terrainJob;
    if (!job) return;
    const t0 = performance.now();
    let r;
    do { r = job.gen.next(); } while (!r.done && performance.now() - t0 < budgetMs);
    if (r.done) { terrainJob = null; finishTerrain(r.value, job.coarse); }
  }
  function disposeTerrain() {
    if (riverScene) { riverScene.dispose(); riverScene = null; }
    if (desertScene) { desertScene.dispose(); desertScene = null; }
    if (mangroveScene) { mangroveScene.dispose(); mangroveScene = null; }
    if (topendScene) { topendScene.dispose(); topendScene = null; }
    scene.remove(terrainGroup);
    terrainGroup.traverse((o) => { o.geometry?.dispose(); if (o.isLine) o.material.dispose(); }); // the frame-edge line owns its material; the terrain meshes share theirs
  }

  // Orbit state (target is the ground point under the view centre).
  const target = new THREE.Vector3(opts.target?.x ?? 0, opts.target?.y ?? 0, 0);
  let yaw = -Math.PI / 2; // camera south of target, looking north
  let pitch = (40 * Math.PI) / 180;
  let dist = 650;
  const groundZ = (x, y) => {
    const s = RIVERINE ? riverSample(x, y) : sources.sample(x, y);
    if (RIVERINE && look === 'natural' && !riverView.cut && s.depth > 0) return RV_SURF * k; // the camera and the orbit target ride on the water surface unless cut away
    return (s.dtm + surf(s)) * k;
  };
  let lift = 0; // orbit target height above the ground (scene units): the followed animal's body, so a flying bird stays centred
  const fol = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ok: false }; // followed animal's last drawn point and smoothed velocity
  function applyCamera() {
    target.z = groundZ(target.x, target.y) + lift;
    const cp = Math.cos(pitch);
    const cx = target.x + dist * cp * Math.cos(yaw), cy = target.y + dist * cp * Math.sin(yaw);
    // close in, a low orbit could dip under a rise between the camera and the target: keep the camera above the ground
    camera.position.set(cx, cy, Math.max(target.z + dist * Math.sin(pitch), groundZ(cx, cy) + CAM_CLEAR_M));
    camera.lookAt(target);
    const near = Math.min(NEAR_RANGE[1], Math.max(NEAR_RANGE[0], dist * NEAR_K));
    if (Math.abs(camera.near - near) > 1e-3 * near) { camera.near = near; camera.updateProjectionMatrix(); }
  }

  // Animals: markers keep a minimum angular size (radius >= ANIMAL_MIN_ANGLE x distance to camera) so they stay visible
  // from orbit; a dark back-face hull gives the outline. Fear is shown by the gauge disc (fearDisc).
  const animalGeo = new THREE.SphereGeometry(1, 12, 8);
  const animalMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x14110e, side: THREE.BackSide });
  animalGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(animalGeo.attributes.position.count * 3).fill(1), 3));
  const animalMesh = new THREE.InstancedMesh(animalGeo, animalMat, ANIMAL_CAP);
  const outlineMesh = new THREE.InstancedMesh(animalGeo, outlineMat, ANIMAL_CAP);
  animalMesh.setColorAt(0, new THREE.Color(1, 1, 1)); // before count = 0: sizes instanceColor
  for (const m of [animalMesh, outlineMesh]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
  const markerColor = {};
  const mcol = new THREE.Color();

  // Fear gauge (replaces the old additive glow, which washed the animal out and hid how afraid it was): a disc lying on the ground
  // under each frightened animal (level, at body height, under a flier). A faint pool in the fear colour, a ring that fills clockwise
  // from north with F, ticks at the alert and flee levels (render.js FEAR_BANDS), and a slow outward pulse past the flee level.
  // Colour runs amber -> red with F (render.js FEAR_COLORS), the same as the 2-D map. It is depth-tested so hills and bodies hide it,
  // and a faint second pass without the depth test keeps it readable through tall grass.
  const fearGeo = new THREE.PlaneGeometry(2, 2);
  const aFear = new THREE.InstancedBufferAttribute(new Float32Array(ANIMAL_CAP * 3), 3); // F, per-animal pulse seed, pool opacity (fearRing)
  aFear.setUsage(THREE.DynamicDrawUsage);
  fearGeo.setAttribute('aFear', aFear);
  const fearCol = (i) => new THREE.Vector3(...R.FEAR_COLORS[i][1].map((v) => v / 255));
  const fearUniforms = { uTime: { value: 0 }, uMotion: { value: 1 }, uAlert: { value: R.FEAR_BANDS.ALERT }, uFlee: { value: R.FEAR_BANDS.FLEE },
    uC0: { value: fearCol(0) }, uC1: { value: fearCol(1) }, uC2: { value: fearCol(2) }, uC3: { value: fearCol(3) } };
  const FEAR_VS = `
attribute vec3 aFear;
varying vec2 vP;
varying vec3 vFear;
void main() {
  vP = position.xy;
  vFear = aFear;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
}`;
  const fearFs = (xray) => `
uniform float uTime, uMotion, uAlert, uFlee;
uniform vec3 uC0, uC1, uC2, uC3;
varying vec2 vP;
varying vec3 vFear;
vec3 fearCol( float f ) {
  return f < uAlert ? mix( uC0, uC1, f / uAlert ) : f < uFlee ? mix( uC1, uC2, ( f - uAlert ) / ( uFlee - uAlert ) ) : mix( uC2, uC3, ( f - uFlee ) / ( 1.0 - uFlee ) );
}
vec4 over( vec4 acc, vec3 c, float a ) { return vec4( acc.rgb * ( 1.0 - a ) + c * a, acc.a * ( 1.0 - a ) + a ); }
float tickAt( float ang, float t, float w ) { float d = abs( ang - t ); d = min( d, 1.0 - d ); return 1.0 - smoothstep( w, w * 1.8, d ); }
void main() {
  float r = length( vP );
  if ( r > 1.0 ) discard;
  float F = clamp( vFear.x, 0.0, 1.0 );
  vec3 col = fearCol( F );
  vec3 ink = vec3( 0.07, 0.05, 0.04 );
  float aa = max( fwidth( r ), 1e-4 ) * 1.2;
  float r0 = 0.6, r1 = 0.74;
  float band = smoothstep( r0 - aa, r0 + aa, r ) * ( 1.0 - smoothstep( r1 - aa, r1 + aa, r ) );
  float rim = smoothstep( r0 - 0.07 - aa, r0 - 0.07 + aa, r ) * ( 1.0 - smoothstep( r1 + 0.07 - aa, r1 + 0.07 + aa, r ) );
  float ang = fract( atan( vP.x, vP.y ) / 6.2831853 + 1.0 ); // 0 at +y (north), clockwise
  float aw = min( fwidth( ang ), fwidth( fract( ang + 0.5 ) ) ) + 1e-4; // the wrap at north would make fwidth ~1 there
  float filled = 1.0 - smoothstep( F - aw, F + aw, ang );
  if ( F > 0.995 ) filled = 1.0;
  vec4 acc = vec4( 0.0 );
  acc = over( acc, col, 0.3 * F * vFear.z * ( 1.0 - smoothstep( 0.15, r0, r ) ) ); // pool (faded out in a close view, so it never tints the animal)
  acc = over( acc, ink, 0.5 * rim ); // dark backing so the ring reads on pale ground
  acc = over( acc, col * 0.55 + ink * 0.2, 0.45 * band * ( 1.0 - filled ) ); // empty track
  acc = over( acc, col, 0.97 * band * filled ); // filled part
  float tw = 0.006 / max( r, 0.3 );
  float tk = max( tickAt( ang, uAlert, tw ), tickAt( ang, uFlee, tw ) ) * smoothstep( r0 - 0.1, r0 - 0.08, r ) * ( 1.0 - smoothstep( r1 + 0.08, r1 + 0.1, r ) );
  acc = over( acc, vec3( 0.97, 0.95, 0.9 ), 0.9 * tk );
  if ( F >= uFlee ) { // pulse moving outward, faster the more afraid
    float u = uMotion > 0.5 ? fract( uTime * ( 0.6 + 0.9 * F ) + vFear.y ) : 0.5;
    float pr = mix( r1 + 0.04, 0.97, u );
    float p = ( 1.0 - smoothstep( 0.0, 0.03 + aa, abs( r - pr ) ) ) * ( uMotion > 0.5 ? 1.0 - u : 0.6 );
    acc = over( acc, col, 0.85 * p );
  }
  if ( acc.a < 0.003 ) discard;
  gl_FragColor = vec4( acc.rgb / acc.a, acc.a * ${xray ? '0.3' : '1.0'} );
}`;
  const fearMat = new THREE.ShaderMaterial({ uniforms: fearUniforms, vertexShader: FEAR_VS, fragmentShader: fearFs(false),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  const fearXrayMat = new THREE.ShaderMaterial({ uniforms: fearUniforms, vertexShader: FEAR_VS, fragmentShader: fearFs(true),
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  fearMat.extensions.derivatives = fearXrayMat.extensions.derivatives = true;
  const fearMesh = new THREE.InstancedMesh(fearGeo, fearMat, ANIMAL_CAP);
  const fearXray = new THREE.InstancedMesh(fearGeo, fearXrayMat, ANIMAL_CAP);
  fearXray.instanceMatrix = fearMesh.instanceMatrix; // one set of instances, drawn twice
  fearMesh.renderOrder = 10; fearXray.renderOrder = 9;
  for (const m of [fearMesh, fearXray]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
  let fearN = 0;
  const seedOf = new Map(); // animal id -> pulse phase seed in [0, 1)
  function idSeed(id) {
    let v = seedOf.get(id);
    if (v === undefined) {
      let h = 2166136261;
      for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
      v = (h >>> 0) / 4294967296;
      seedOf.set(id, v);
    }
    return v;
  }
  const upZ = new THREE.Vector3(0, 0, 1), fearN3 = new THREE.Vector3();
  /**
   * Queue a fear gauge for animal a this frame: radius rad (scene m) around (a.x, a.y). air: level at height z (a flier); otherwise
   * lying on the ground under the animal, tilted to the slope. Shown when F > 0.02, and always (empty) for the selected animal.
   */
  function fearDisc(a, rad, z, air) {
    const F = Math.min(1, Math.max(0, sources.getFear(a.id) || 0));
    const sel = a.id === selectedId;
    if ((F <= 0.02 && !sel) || a.taken || fearN >= ANIMAL_CAP) return;
    const cp = camera.position;
    const fr = fearRing(rad, Math.hypot(cp.x - a.x, cp.y - a.y, cp.z - z));
    rad = fr.rad;
    if (air) { fearN3.copy(upZ); dummy.position.set(a.x, a.y, z); }
    else {
      const e = Math.max(0.5, rad * 0.7);
      const zx = groundZ(a.x + e, a.y) - groundZ(a.x - e, a.y), zy = groundZ(a.x, a.y + e) - groundZ(a.x, a.y - e);
      fearN3.set(-zx, -zy, 2 * e).normalize();
      dummy.position.set(a.x, a.y, groundZ(a.x, a.y) + 0.03 * rad + 0.02);
    }
    dummy.quaternion.setFromUnitVectors(upZ, fearN3);
    dummy.scale.set(rad, rad, rad);
    dummy.updateMatrix();
    fearMesh.setMatrixAt(fearN, dummy.matrix);
    aFear.setXYZ(fearN, F, idSeed(a.id), fr.pool); // stable per animal, so a running animal's pulse does not jump
    fearN++;
    dummy.quaternion.set(0, 0, 0, 1);
  }
  function finishFearDiscs() {
    fearMesh.count = fearXray.count = fearN;
    fearMesh.instanceMatrix.needsUpdate = true;
    aFear.needsUpdate = true;
    fearUniforms.uTime.value = animClock;
    fearUniforms.uMotion.value = calm ? 0 : 1;
  }
  // Where each animal was drawn this frame (same x, y, z, radius as the renderer used), for picking and the selection ring.
  const drawn = [];
  let drawnN = 0;
  function noteDrawn(a, z, r) {
    const e = drawn[drawnN] || (drawn[drawnN] = { id: null, x: 0, y: 0, z: 0, r: 0 });
    e.id = a.id; e.x = a.x; e.y = a.y; e.z = z; e.r = r;
    drawnIdx.set(a.id, drawnN);
    drawnN++;
  }
  const drawnIdx = new Map(); // animal id -> index into drawn[] (validated on use; entries for animals that left are harmless)

  // Alarm links: one line from caller to listener between the two drawn bodies, from the moment the sound front reaches the listener until it
  // has faded (overlay.js). One shared geometry of LINK.CAP segments; per-vertex RGBA, brighter at the listener end so the direction reads.
  let linksOn = true;
  const linkPos = new Float32Array(LINK.CAP * 6), linkCol = new Float32Array(LINK.CAP * 8);
  const linkGeo = new THREE.BufferGeometry();
  const linkPosAttr = new THREE.BufferAttribute(linkPos, 3).setUsage(THREE.DynamicDrawUsage);
  const linkColAttr = new THREE.BufferAttribute(linkCol, 4).setUsage(THREE.DynamicDrawUsage);
  linkGeo.setAttribute('position', linkPosAttr);
  linkGeo.setAttribute('aCol', linkColAttr);
  linkGeo.setDrawRange(0, 0);
  const linkMat = new THREE.ShaderMaterial({
    vertexShader: 'attribute vec4 aCol; varying vec4 vCol; void main() { vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec4 vCol; void main() { gl_FragColor = vCol; }',
    transparent: true, depthTest: false, depthWrite: false,
  });
  const linkLines = new THREE.LineSegments(linkGeo, linkMat);
  linkLines.frustumCulled = false; linkLines.renderOrder = 11; linkLines.visible = false;
  scene.add(linkLines);
  const linkPh = {};
  const linkRGB = [0, 0, 0];
  function updateLinks() {
    const ring = linksOn && opts.getTime ? sources.getLinks?.() : null;
    if (!ring || !ring.size) { linkLines.visible = false; return; }
    const now = opts.getTime(), calm = !!rmq?.matches;
    let n = 0;
    for (let i = 0; i < ring.size && n < LINK.CAP; i++) {
      const l = ring.at(i);
      if (!linkPhase(l, now, calm, linkPh).visible) continue;
      const ia = l.fromXY ? -1 : drawnIdx.get(l.from), ib = drawnIdx.get(l.to);
      if (ia === undefined || ib === undefined || ia >= drawnN || ib >= drawnN) continue;
      const B = drawn[ib];
      if (B.id !== l.to) continue;
      // a smell link (reef) starts at the drifted puff centre, at the listener's drawn height (scene x, y are world x, y)
      const A = l.fromXY ? { x: l.fromXY.x, y: l.fromXY.y, z: B.z } : drawn[ia];
      if (!l.fromXY && A.id !== l.from) continue;
      const g = linkPh.grow, o = n * 6, c = n * 8;
      linkPos[o] = A.x; linkPos[o + 1] = A.y; linkPos[o + 2] = A.z;
      linkPos[o + 3] = A.x + (B.x - A.x) * g; linkPos[o + 4] = A.y + (B.y - A.y) * g; linkPos[o + 5] = A.z + (B.z - A.z) * g;
      R.fearRGB(linkPh.tone, linkRGB);
      linkCol[c] = linkCol[c + 4] = linkRGB[0] / 255; linkCol[c + 1] = linkCol[c + 5] = linkRGB[1] / 255; linkCol[c + 2] = linkCol[c + 6] = linkRGB[2] / 255;
      linkCol[c + 3] = 0.3 * linkPh.alpha; linkCol[c + 7] = linkPh.alpha;
      n++;
    }
    linkLines.visible = n > 0;
    linkGeo.setDrawRange(0, n * 2);
    linkPosAttr.needsUpdate = linkColAttr.needsUpdate = true;
  }
  let selectedId = null;
  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = ringCanvas.height = 64;
  {
    const g = ringCanvas.getContext('2d');
    g.lineWidth = 5;
    g.strokeStyle = '#ffffff';
    g.beginPath(); g.arc(32, 32, 27, 0, Math.PI * 2); g.stroke();
  }
  const ringTex = new THREE.CanvasTexture(ringCanvas);
  const ringMat = new THREE.SpriteMaterial({ map: ringTex, depthTest: false, depthWrite: false, transparent: true });
  const ring = new THREE.Sprite(ringMat);
  ring.renderOrder = 12;
  ring.visible = false;
  scene.add(ring);
  const dummy = new THREE.Object3D();
  const fishCol = new THREE.Color(); // river: far fish are brightened through the instance colour

  // Natural-look animals: one InstancedMesh per species and pose (look.js body plans), facing the way they move.
  const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Shadow pass uses the same limb motion, so legs and wings cast moving shadows.
  const bodyDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  animateMaterial(bodyMat, 'gpf-body-anim', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <beginnormal_vertex>', BODY_NORMAL],
    ['#include <begin_vertex>', BODY_BEGIN]], ['uTime']);
  animateMaterial(bodyDepthMat, 'gpf-body-anim-depth', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <begin_vertex>', DEPTH_BEGIN]], ['uTime']);
  // Mangrove: amphibious animals (crocodile, rakali) are cut off at the water surface (a clipping plane moved to the tide height each frame), so a crocodile in ambush shows only its eyes and the top of its snout instead of a full body seen through a half-clear plane.
  const mgClip = TIDAL ? new THREE.Plane(new THREE.Vector3(0, 0, 1), 0) : null;
  const mgWaterMat = TIDAL ? new THREE.MeshLambertMaterial({ vertexColors: true, clippingPlanes: [mgClip] }) : null;
  if (TIDAL) {
    renderer.localClippingEnabled = true; // only materials that carry clippingPlanes are affected
    animateMaterial(mgWaterMat, 'gpf-body-anim-clip', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <beginnormal_vertex>', BODY_NORMAL], ['#include <begin_vertex>', BODY_BEGIN]], ['uTime']);
  }
  // Arctic X-ray: an animal under the snow is drawn with this cyan-tinted, translucent copy of its figure.
  const ghostMat = NIVAL ? new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(AR.GHOST.emissive), transparent: true, opacity: AR.GHOST.opacity }) : null;
  if (ghostMat) animateMaterial(ghostMat, 'gpf-body-anim-ghost', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <beginnormal_vertex>', BODY_NORMAL],
    ['#include <begin_vertex>', BODY_BEGIN]], ['uTime']);
  // River: fish meshes carry an instance colour (far fish are brightened), so they need their own program (the shared program key above would clash with the meshes that have none).
  const fishMat = RIVERINE ? new THREE.MeshLambertMaterial({ vertexColors: true }) : null;
  if (fishMat) animateMaterial(fishMat, 'gpf-body-anim-fish', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <beginnormal_vertex>', BODY_NORMAL],
    ['#include <begin_vertex>', BODY_BEGIN]], ['uTime']);
  // River: the northern map turtle draws its shell's map lines in the shader (river/scene.js TURTLE_LINES), so it has its own program too.
  const turtleMat = RIVERINE ? new THREE.MeshLambertMaterial({ vertexColors: true }) : null;
  if (turtleMat) {
    animateMaterial(turtleMat, 'gpf-body-anim-turtle', [['#include <common>', '#include <common>\n' + BODY_HEAD], ['#include <beginnormal_vertex>', BODY_NORMAL],
      ['#include <begin_vertex>', BODY_BEGIN]], ['uTime']);
    const animCompile = turtleMat.onBeforeCompile;
    turtleMat.onBeforeCompile = (shader) => {
      animCompile(shader);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + RV.TURTLE_GLSL.VS_HEAD).replace('void main() {', 'void main() {\n' + RV.TURTLE_GLSL.VS_MAIN);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + RV.TURTLE_GLSL.FS_HEAD).replace('#include <color_fragment>', '#include <color_fragment>\n' + RV.TURTLE_GLSL.FS_MAIN);
    };
  }
  const bodyMeshes = new Map(); // key 'species|pose' (+ '|ghost') -> InstancedMesh
  const heading = new Map(); // animal id -> {x, y, h, and gait state: px, py, spd, ph, sw, fl, bob, seed, seen}
  let animClock = 0; // s; animation time, stopped under prefers-reduced-motion
  let gaitClock = 0; // sim seconds; the gait's own clock (flap-bound bursts, raptor flap-or-glide), stopped when the sim is paused
  let timeScale = 1; // sim seconds per real second this frame (opts.getTimeScale: 0 paused, 1, 4)
  let frameDt = 0; // s since the last drawn frame (0 on the first frame after show)
  let calm = false; // prefers-reduced-motion: no sway, no gait
  let animStamp = 0; // frame counter, to drop gait state of animals that left the map
  let windMs = 0; // setWind() fallback when opts.getWind is not given
  const rmq = (() => { try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null; } catch { return null; } })();
  function bodyMesh(speciesId, pose, ghost = false) {
    const key = speciesId + '|' + pose + (ghost ? '|ghost' : '');
    let m = bodyMeshes.get(key);
    if (!m) {
      const model = MODELS[speciesId]?.[pose]; // Blender-built figure when there is one, else the primitive body plan
      const geo = model ? buildModelGeometry(THREE, model) : buildBodyGeometry(THREE, bodyParts(speciesId, pose));
      const aAnim = new THREE.InstancedBufferAttribute(new Float32Array(BODY_CAP * 4), 4);
      aAnim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', aAnim);
      const aPose = new THREE.InstancedBufferAttribute(new Float32Array(BODY_CAP * 4), 4);
      aPose.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aPose', aPose);
      const aPose2 = new THREE.InstancedBufferAttribute(new Float32Array(BODY_CAP * 3), 3);
      aPose2.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aPose2', aPose2);
      const turtle = RIVERINE && speciesId === 'northern-map-turtle' && !!model;
      if (turtle) { const d = decodeModel(model); geo.setAttribute('aMap', new THREE.BufferAttribute(RV.turtleMapFlags(d.positions, d.normals, d.part), 1)); }
      m = new THREE.InstancedMesh(geo, ghost ? ghostMat : turtle ? turtleMat : RIVERINE && MEDIUM_OF[speciesId] === RMedium.WATER ? fishMat : TIDAL && MG_MEDIUM_OF[speciesId] === MG_MEDIUM.AMPHIBIOUS ? mgWaterMat : bodyMat, BODY_CAP);
      m.userData.hip = hipHeight(speciesId, pose); // body lengths; the legs fold from here
      if (RIVERINE && MEDIUM_OF[speciesId] === RMedium.WATER) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BODY_CAP * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); } // far fish are brightened per instance (updateNaturalAnimals); made here because setColorAt sizes it by the count, which is 0 between frames
      m.customDepthMaterial = bodyDepthMat;
      m.count = 0; m.frustumCulled = false; m.castShadow = !ghost;
      scene.add(m);
      bodyMeshes.set(key, m);
    }
    return m;
  }
  function motionOf(a) {
    let h = heading.get(a.id);
    if (!h) {
      h = { x: a.x, y: a.y, h: Number.isFinite(a.hd) ? a.hd : hash2(a.x | 0, a.y | 0, 51) * 6.28, px: a.x, py: a.y, spd: 0, ph: 0, sw: 0, fl: 0, bob: 0, gait: 0, bound: 0,
        pHead: 0, pDrop: 0, pPitch: 0, pTuck: 0, pTail: 0, pInit: false, seed: hash2(a.x | 0, a.y | 0, 52), seen: animStamp };
      heading.set(a.id, h);
      return h;
    }
    if (Number.isFinite(a.hd)) { // the sim's own (turn-limited) heading: a drinker faces the water, a bedded animal keeps its way round
      let da = a.hd - h.h;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      h.h += da * (1 - Math.exp(-HEADING_EASE_HZ * frameDt));
      h.x = a.x; h.y = a.y;
      return h;
    }
    const dx = a.x - h.x, dy = a.y - h.y;
    if (dx * dx + dy * dy > 1e-4) {
      const want = Math.atan2(dy, dx);
      let da = want - h.h;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      h.h += da * (1 - Math.exp(-HEADING_EASE_HZ * frameDt)); // smooth turns
      h.x = a.x; h.y = a.y;
    }
    return h;
  }
  /** Gait state for one animal this frame, written to instance `idx` of mesh m's aAnim. */
  function stepGait(m, idx, a, h, pose, st = a.state, sizeK = 1) {
    h.seen = animStamp;
    const dt = frameDt;
    if (dt > 0) {
      const d = Math.hypot(a.x - h.px, a.y - h.py);
      if (timeScale > 0) { // smoothed in sim units (m per sim second), so a change of sim speed does not jolt the gait; held while paused
        const v = d > MOTION_JUMP_M ? 0 : d / (dt * timeScale);
        h.spd += (v - h.spd) * Math.min(1, dt * SPEED_SMOOTH_HZ);
      }
    }
    h.px = a.x; h.py = a.y;
    const gone = a.state === 'hidden' || a.taken;
    const vTrue = h.spd; // the animal's own pace in sim time, which picks its gait and stride
    const pp = gone ? null : poseParams(a.speciesId, st, vTrue, animClock, h.seed, { flight: pose === 'flight', strike: !!a.strike, calm, sizeK });
    if (calm || gone) {
      h.sw = h.fl = h.bob = 0; // reduced motion, down a burrow, or caught: rest pose
    } else {
      const g = gaitParams(a.speciesId, vTrue, pose, gaitClock, h.seed, { timeScale, massKg: sources.getSpecies?.(a.speciesId)?.massKg, drop: pp.drop, sizeK });
      const e = Math.min(1, dt * AMP_SMOOTH_HZ);
      h.ph = (h.ph + g.rate * pp.rateK * dt) % 1;
      h.sw += (g.swing * pp.swingK - h.sw) * e; h.fl += (g.flap * pp.flapK - h.fl) * e; h.bob += (g.bob * pp.bobK - h.bob) * e;
      if (g.gait > 5) h.gait = g.gait; else h.gait += (g.gait - h.gait) * e; // swimmers' flag (> 5) is set outright: it picks the tail-beat branch in the shader
      h.bound = g.tuck;
    }
    // State pose, eased toward the target so a change of state never pops (calm keeps the posture but drops every oscillation)
    const hip = m.userData.hip || 0;
    const bound = !calm && !gone && h.bound > 0; // a flap-bounding bird folds its wings between bursts
    const tHead = pp ? pp.head : 0, tDrop = pp ? pp.drop * hip : 0, tPitch = pp ? pp.pitch : 0, tTuck = pp ? Math.max(pp.tuck, bound ? 1 : 0) : 0, tTail = pp ? pp.tail : 0;
    if (!h.pInit) { h.pHead = tHead; h.pDrop = tDrop; h.pPitch = tPitch; h.pTuck = tTuck; h.pTail = tTail; h.pInit = true; } else if (dt > 0) {
      const fast = a.strike ? POSE_STRIKE_HZ : POSE_SMOOTH_HZ;
      const e = Math.min(1, dt * fast), ed = Math.min(1, dt * (a.strike ? POSE_STRIKE_HZ : POSE_DROP_HZ));
      const et = pose === 'flight' && !a.strike ? Math.min(1, dt * BOUND_TUCK_HZ) : e; // bounds are a tenth of a second long
      h.pHead += (tHead - h.pHead) * e; h.pPitch += (tPitch - h.pPitch) * e; h.pTuck += (tTuck - h.pTuck) * et; h.pTail += (tTail - h.pTail) * e;
      h.pDrop += (tDrop - h.pDrop) * ed;
    }
    m.geometry.attributes.aAnim.setXYZW(idx, h.ph, h.sw, h.fl, h.bob);
    m.geometry.attributes.aPose.setXYZW(idx, h.pHead, h.pDrop - (pp ? pp.bounce * hip : 0), h.pPitch, h.pTuck); // bounce is added after easing so a 2-3 Hz leap is not smoothed away
    m.geometry.attributes.aPose2.setXYZ(idx, h.pTail, hip, h.gait);
  }
  function updateNaturalAnimals(animals, n) {
    animStamp++;
    drawnN = 0;
    for (const m of bodyMeshes.values()) m.count = 0;
    const ts = treeScale();
    const cp = camera.position;
    for (let i = 0; i < n; i++) {
      const a = animals[i];
      const sp = sources.getSpecies?.(a.speciesId);
      const stratum = sp?.stratum ?? Stratum.GROUND;
      const A = APPEARANCE[a.speciesId];
      const len = A ? A.len : 0.5;
      const sm = sources.sample(a.x, a.y);
      const air = stratum === Stratum.AIR || a.alt != null;
      const mgMed = TIDAL ? MG_MEDIUM_OF[a.speciesId] : null, mgc = TIDAL ? mgCrabs.get(a.id) : null;
      const mgDep = TIDAL ? (mgState && Number.isFinite(mgState.tideM) ? MG.depthOver(sm.elev, mgState.tideM) : sm.depth) : 0;
      if (TIDAL && mgMed === MG_MEDIUM.FLAT && mgDep > (a.speciesId === MG_ID.MUDSKIPPER && a.state === 'transit' ? 0.1 : MG_WET_M)) continue; // (a mudskipper skipping to the water line is drawn in its last few cm of water) // a crab or mudskipper on flooded ground is plugged down its burrow: not drawn
      let z = TIDAL && (mgMed === MG_MEDIUM.WATER || mgMed === MG_MEDIUM.FLAT) ? sm.dtm * k + (a.alt || 0) : // mangrove: fish swim at their altitude over the bed; a mudskipper (alt 0) stands on the mud, not at the ground stratum's 0.5 m air height
         UNDERWATER || RIVERINE ? sm.dtm * k + (a.alt || 0) : ARBOREAL ? sm.dtm * k + (a.alt || 0) * ts : air ? sm.dtm * k + stratumHeight(stratum, a.alt) * ts : sm.dtm * k; // reef: alt is the height above the seabed, never airborne
      const d = Math.hypot(cp.x - a.x, cp.y - a.y, cp.z - z);
      let sc = UNDERWATER || RIVERINE ? RS.figureLen(len, d) : Math.max(len, NAT_MIN_LEN_ANGLE * d); // reef: a larger on-screen minimum, capped (reef/scene.js)
      const sizeK = sources.getSizeScale?.(a.id) ?? 1; // young pronghorn and impala (young.js sizeScale)
      sc *= sizeK; // after the on-screen minimum, so a fawn stays smaller than the adults beside it at any distance
      if (TIDAL) {
        sc = MG.displayLen(len, d, sc); // rendering aid: crabs and mudskippers keep a readable on-screen size
        if (mgc) z -= MG.crabSink(mgc.stage, sc); // mid-escape crab: at the burrow mouth, or down with only the eye stalks showing
        if (mgMed === MG_MEDIUM.AMPHIBIOUS && mgDep > 0.1) z = mangroveScene ? mangroveScene.tideZ() - sc * (a.speciesId === MG_ID.CROCODILE ? (MG.crocLurks(a.state) ? MG.AMBUSH_SINK_UNITS : 0.03) : MG.RAKALI_SWIM_SINK_UNITS) : z; // swimming rakali and crocodile ride the water surface; a crocodile in ambush sinks until only the eyes and snout break it
      }
      if (a.state === 'hidden' && sp?.refuge === 'burrow') { if (!mgc) z -= sc * 0.35; } // (a mangrove crab's sink is crabSink's alone, so its eye stalks stay out) // down the burrow, head showing
      else if (a.state === 'hidden' || (PYRIC && a.state === 'down')) { // hidden in cover (Top End: a burrower gone down as the front passes) (grass, coral, foliage): no figure, only its fear gauge, like the 2-D map's faint marker (render.js stateCue)
        fearDisc(a, sc * 0.85, z - sc * 0.1, UNDERWATER || RIVERINE ? (a.alt || 0) > 0.3 : air && (a.alt || 0) > 1);
        noteDrawn(a, z + sc * 0.3, sc * 0.5); // still pickable
        continue;
      }
      let hAbove = a.alt, fishBright = 1; // river: a bird flies when it is clearly above the water surface, not when it floats in deep water
      if (RIVERINE) {
        hAbove = (a.alt || 0) - sm.depth;
        const sink = RV_SINK[a.speciesId];
        fishBright = 1;
        if (a.alt > 0 && sm.depth > 0 && !riverView.cut && cp.z > RV_SURF * k) { // far view: a fish is drawn bigger and brighter and rides up to the waterline, so the water does not hide it (river/scene.js FISH_FAR)
          const ff = RV.fishFar(a.speciesId, d);
          if (ff.lift > 0) { sc = Math.max(sc, ff.len); z += (RV_SURF * k - sc * RV.FISH_FAR.SURFACE_DROP - z) * ff.lift; fishBright = ff.bright; }
        }
        if (a.speciesId === 'northern-map-turtle' && a.state === 'bask') z = RV_SURF * k + 0.14; // on the log
        else if (sink && sm.depth > 0 && hAbove > -0.1 && hAbove < 0.6) z -= sc * sink; // swimming: only head and back above the water
      }
      const pose = PYRIC && a.state === 'frill' && MODELS[a.speciesId]?.display ? 'display' : flightPose(a.speciesId, hAbove, a.state) ? 'flight' : coilPose(a.speciesId, a.state, heading.get(a.id)?.spd || 0) ? 'coil' : 'ground'; // 1.19.6: a waiting pit viper is drawn coiled
      const m = bodyMesh(a.speciesId, pose, NIVAL && !!a.sub && xrayOn);
      if (m.count >= BODY_CAP) continue;
      const h = motionOf(a);
      dummy.rotation.set(0, 0, TIDAL && MG.CRAB_IDS.has(a.speciesId) ? h.h + MG.SIDEWAYS_RAD : h.h); // crabs scuttle sideways: the body turned a quarter relative to the heading
      dummy.position.set(a.x, a.y, z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      stepGait(m, m.count, a, h, pose, mgc && mgc.stage && mgc.stage !== 'none' ? mgc.stage : TIDAL && a.state === 'forage' && (a.speciesId === MG_ID.FIDDLER || a.speciesId === MG_ID.SAND_FIDDLER) ? 'wave' : a.state, sizeK);
      if (RIVERINE && MEDIUM_OF[a.speciesId] === RMedium.WATER) { fishCol.setScalar(fishBright); m.setColorAt(m.count, fishCol); m.instanceColor.needsUpdate = true; } // every instance of a fish mesh is written each frame (an unwritten one would be black)
      m.setMatrixAt(m.count++, dummy.matrix);
      fearDisc(a, sc * 0.85, z - sc * 0.1, UNDERWATER || RIVERINE ? (a.alt || 0) > 0.3 : air && (a.alt || 0) > 1); // reef: a swimmer's gauge lies level at its own depth
      if (!a.taken) noteDrawn(a, z + sc * 0.3, sc * 0.5);
    }
    for (const m of bodyMeshes.values()) {
      m.instanceMatrix.needsUpdate = true;
      const at = m.geometry.attributes;
      at.aAnim.needsUpdate = true; at.aPose.needsUpdate = true; at.aPose2.needsUpdate = true;
    }
    for (const [id, h] of heading) if (h.seen !== animStamp) heading.delete(id); // animals gone from the map
  }
  function updateRing() {
    let e = null;
    if (selectedId) for (let i = 0; i < drawnN; i++) if (drawn[i].id === selectedId) { e = drawn[i]; break; }
    ring.visible = !!e;
    if (e) {
      const s = e.r * RING_SCALE;
      ring.scale.set(s, s, 1);
      ring.position.set(e.x, e.y, e.z);
    }
  }
  // Reef smell puffs (sim.plume(): drifted centres { x, y, r, pot }): faint additive spheres, brightness by potency. Built only in the reef.
  const PUFF_CAP = 96; // illustrative
  let puffMesh = null;
  if (UNDERWATER) {
    puffMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true }), PUFF_CAP);
    puffMesh.setColorAt(0, new THREE.Color(1, 1, 1)); puffMesh.count = 0; puffMesh.frustumCulled = false; puffMesh.renderOrder = 6;
    scene.add(puffMesh);
  }
  const puffCol = new THREE.Color(), puffObj = new THREE.Object3D();
  function updatePlume() {
    if (!puffMesh) return;
    const list = sources.getPlume?.() || [];
    const col = puffCol, pd = puffObj, rgb = RS.PLUME_RGB;
    let n = 0;
    for (const p of list) {
      if (n >= PUFF_CAP) break;
      const z = sources.sample(p.x, p.y).dtm * k + RS.PUFF_LIFT_M, r = Math.max(0.3, p.r || 1);
      pd.position.set(p.x, p.y, z); pd.scale.set(r, r, r * RS.PUFF_FLAT); pd.rotation.set(0, 0, 0); pd.updateMatrix();
      puffMesh.setMatrixAt(n, pd.matrix);
      const e = Math.min(1, Math.max(0.15, p.pot ?? 0.5));
      col.setRGB(rgb[0] / 255 * e, rgb[1] / 255 * e, rgb[2] / 255 * e); puffMesh.setColorAt(n, col);
      n++;
    }
    stats.puffs = n;
    puffMesh.count = n;
    puffMesh.instanceMatrix.needsUpdate = true;
    if (puffMesh.instanceColor) puffMesh.instanceColor.needsUpdate = true;
  }
  function updateAnimals() {
    drawAnimals();
    updateLinks();
    updatePlume();
    updateRing();
  }
  function drawAnimals() {
    let animals = sources.getAnimals() || []; // may change length and mutate x, y, alt between frames
    if (NIVAL) animals = animals.filter((a) => !a.away && (!a.sub || xrayOn)); // arctic: migrants not yet arrived are not drawn; animals under the snow only in the X-ray view
    if (look === 'natural') {
      const n = Math.min(animals.length, ANIMAL_CAP);
      animalMesh.count = outlineMesh.count = 0;
      fearN = 0;
      updateNaturalAnimals(animals, n);
      finishFearDiscs();
      stats.animals = n;
      return;
    }
    drawnN = 0;
    fearN = 0;
    for (const m of bodyMeshes.values()) m.count = 0;
    const n = Math.min(animals.length, ANIMAL_CAP);
    const ts = treeScale();
    const cp = camera.position;
    for (let i = 0; i < n; i++) {
      const a = animals[i];
      const sp = sources.getSpecies?.(a.speciesId);
      const stratum = sp?.stratum ?? Stratum.GROUND;
      const sm = sources.sample(a.x, a.y);
      const z = UNDERWATER ? sm.dtm * k + (a.alt || 0) : ARBOREAL ? sm.dtm * k + (a.alt || 0) * ts : stratum === Stratum.AIR || a.alt != null
        ? sm.dtm * k + stratumHeight(stratum, a.alt) * ts
        : (sm.dtm + surfaceVeg(sm)) * k + stratumHeight(stratum);
      const mass = sp?.massKg;
      const real = mass ? Math.min(1.1, Math.max(0.35, 0.3 * Math.cbrt(mass))) : 0.5; // meters
      const d = Math.hypot(cp.x - a.x, cp.y - a.y, cp.z - z);
      const r = Math.max(real, ANIMAL_MIN_ANGLE * d) * (sources.getSizeScale?.(a.id) ?? 1); // young: a smaller marker
      dummy.position.set(a.x, a.y, z);
      if (!a.taken) noteDrawn(a, z, r);
      dummy.scale.set(r, r, r);
      dummy.updateMatrix();
      animalMesh.setMatrixAt(i, dummy.matrix);
      dummy.scale.set(r * OUTLINE_SCALE, r * OUTLINE_SCALE, r * OUTLINE_SCALE);
      dummy.updateMatrix();
      outlineMesh.setMatrixAt(i, dummy.matrix);
      const hex = MARKER_COLORS[stratum] ?? 0xf2efe6;
      animalMesh.setColorAt(i, markerColor[hex] ?? (markerColor[hex] = new THREE.Color(hex)));

      fearDisc(a, r * 2.4, z, true);
    }
    finishFearDiscs();
    animalMesh.count = outlineMesh.count = n;
    animalMesh.instanceMatrix.needsUpdate = outlineMesh.instanceMatrix.needsUpdate = true;
    if (animalMesh.instanceColor) animalMesh.instanceColor.needsUpdate = true;
    stats.animals = n;
  }

  // Background follows the page theme.
  let bgTick = 0;
  function readBackground() {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
      if (v) renderer.setClearColor(new THREE.Color(v), 1);
    } catch { /* keep previous clear colour */ }
  }

  let wake = 3, renders = 0; // render on demand: frames still owed after the last change; frames actually drawn (debug)
  const poke = () => { wake = 3; };
  function resize() {
    wake = 3;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  const vpMat = new THREE.Matrix4();
  /** Id of the animal drawn under a screen point (clientX/Y), or null. Uses the positions of the last drawn frame. */
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    vpMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const focalPx = r.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    return pickAnimal(drawn.slice(0, drawnN), vpMat.elements, r.width, r.height, clientX - r.left, clientY - r.top, focalPx);
  }
  let hover = null; // last pointer position over the canvas while no button is down, picked once per frame
  function updateHover() {
    if (!hover) return;
    const id = pickAt(hover.x, hover.y);
    hover = null;
    canvas.style.cursor = id ? 'pointer' : '';
  }

  // Hand-written orbit controller.
  const pointers = new Map();
  let lastPinch = 0;
  let lastMid = null;
  function panBy(dx, dy) {
    const wpp = (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.clientHeight);
    const rx = Math.sin(yaw), ry = -Math.cos(yaw); // screen right on the ground plane
    const fx = -Math.cos(yaw), fy = -Math.sin(yaw); // screen up = toward the look direction
    target.x -= (rx * dx - fx * dy) * wpp;
    target.y -= (ry * dx - fy * dy) * wpp;
    target.x = Math.min(FRAME_MAX, Math.max(FRAME_MIN, target.x));
    target.y = Math.min(FRAME_MAX, Math.max(FRAME_MIN, target.y));
    if (followId && (dx || dy)) { followId = null; followCbs.forEach((cb) => cb(null)); } // panning away ends follow
  }
  function dolly(factor) {
    dist = Math.min(DIST_MAX, Math.max(DIST_MIN, dist * factor));
    notifyView();
  }
  const onDown = (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    hover = null;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      lastMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    focusAnim = null;
  };
  const onMove = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { if (e.pointerType !== 'touch') hover = { x: e.clientX, y: e.clientY }; return; }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      if (p.button === 2 || (e.buttons & 2) || e.shiftKey) panBy(dx, dy);
      else {
        yaw -= dx * 0.006;
        pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch + dy * 0.005));
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (lastPinch > 0 && d > 0) dolly(lastPinch / d);
      if (lastMid) panBy(mid.x - lastMid.x, mid.y - lastMid.y);
      lastPinch = d;
      lastMid = mid;
    }
    if (visible) drawSoon();
  };
  const onUp = (e) => {
    pointers.delete(e.pointerId);
    canvas.releasePointerCapture?.(e.pointerId);
    lastMid = null;
    lastPinch = 0;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      lastMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  };
  const onWheel = (e) => {
    e.preventDefault();
    const f = wheelZoomFactor(e); // pinch (ctrlKey), trackpad scroll and mouse wheel each get their own gain
    if (f === 1) return;
    focusAnim = null;
    dolly(1 / f); // zooms toward the orbit target
  };
  // Safari reports a trackpad pinch as gesture events instead of ctrlKey wheel events.
  let gScale = 1;
  const onGestureStart = (e) => { e.preventDefault(); gScale = 1; };
  const onGestureChange = (e) => {
    e.preventDefault();
    const f = gestureZoomFactor(e.scale, gScale);
    gScale = e.scale;
    if (f === 1) return;
    focusAnim = null;
    dolly(1 / f);
  };
  const onCtx = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('gesturestart', onGestureStart);
  canvas.addEventListener('gesturechange', onGestureChange);
  canvas.addEventListener('contextmenu', onCtx);
  const onLeave = () => { hover = null; canvas.style.cursor = ''; };
  canvas.addEventListener('pointerleave', onLeave);
  // Keyboard (v1.11.1): the same keys as the 2-D map, plus turn and tilt. Enter (fire the call) is handled by ui.js on the container.
  const KEY_PAN_PX = 60, KEY_ZOOM = 1.25, KEY_TURN = (10 * Math.PI) / 180, KEY_TILT = (5 * Math.PI) / 180; // illustrative step sizes
  const PAN3 = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (PAN3[k]) { const [dx, dy] = PAN3[k]; panBy(-dx * KEY_PAN_PX, -dy * KEY_PAN_PX); focusAnim = null; notifyView(); }
    else if (k === '+' || k === '=') dolly(1 / KEY_ZOOM);
    else if (k === '-' || k === '_') dolly(KEY_ZOOM);
    else if (k === 'q') { yaw += KEY_TURN; notifyView(); }
    else if (k === 'e') { yaw -= KEY_TURN; notifyView(); }
    else if (k === 'PageUp') { pitch = Math.min(PITCH_MAX, pitch + KEY_TILT); notifyView(); }
    else if (k === 'PageDown') { pitch = Math.max(PITCH_MIN, pitch - KEY_TILT); notifyView(); }
    else if (k === '0') {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      if (followId) { followId = null; followCbs.forEach((cb) => cb(null)); }
      focusAnim = null;
      target.x = target.y = (FRAME_MIN + FRAME_MAX) / 2;
      dist = Math.min(DIST_MAX, Math.max(DIST_MIN, distanceForMpp(R.fitMpp(w, h), w, h, camera.fov)));
      notifyView();
    } else if (k === 'f') { if (selectedId) { followId = selectedId; followCbs.forEach((cb) => cb(followId)); } }
    else if (k === 'Escape') { if (followId) { followId = null; followCbs.forEach((cb) => cb(null)); } }
    else return;
    e.preventDefault();
    poke();
  };
  canvas.addEventListener('keydown', onKey);

  // Render loop: only runs while visible.
  let visible = false;
  let raf = 0;
  let focusAnim = null;
  let followId = null;
  const followCbs = []; // animal the orbit target tracks (Follow / follow-selected); a user pan stops it
  const viewCbs = [];
  let notedDist = NaN, notedX = NaN, notedY = NaN;
  function notifyView() {
    if (!viewCbs.length || (dist === notedDist && target.x === notedX && target.y === notedY)) return;
    notedDist = dist; notedX = target.x; notedY = target.y;
    for (const cb of viewCbs) cb();
  }
  let destroyed = false;
  let bench = null;
  let lastFrame = 0; // rAF time of the last drawn frame, 0 after hide()

  function finishBench(ok, err) {
    const b = bench;
    bench = null;
    yaw = b.yaw0; pitch = b.pitch0; dist = b.dist0;
    if (ok) b.resolve(b.result()); else b.reject(err);
  }

  // Render on demand: while the sim is paused and nothing has changed (no input, no camera animation, no API call), frames are skipped.
  const POKE_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'gesturechange', 'pointerleave'];
  for (const ev of POKE_EVENTS) canvas.addEventListener(ev, poke, { passive: true });
  /** Arctic: read the melt fraction (setMelt override, else sources.getMelt) and the X-ray flag into the shader uniforms. */
  function updateMelt() {
    // setMelt override, else sources.getMelt() (ui.js: sim.arctic().melt), else the same melt clock from the run time (snow.js meltAt over tables.js RUN_S)
    const m = meltManual ?? Number(sources.getMelt ? sources.getMelt() : opts.getTime ? meltAt(Number(opts.getTime()) || 0, ARCTIC_RUN_S) : 0);
    melt = Number.isFinite(m) ? Math.min(1, Math.max(0, m)) : 0;
    terrU.uMelt.value = melt;
    terrU.uXray.value = xrayOn ? 1 : 0;
  }
  /** River: shared per-frame update of the water, cue streaks, tows and the underwater fog. */
  function updateRiver() {
    if (!riverScene) return;
    const r = sources.getRiver?.();
    let boats = [];
    try { boats = sources.getRiverBoats?.() || []; } catch (_) { boats = []; }
    const cz = camera.position.z, below = riverView.cut && cz < riverScene.surfaceZ() && sources.sample(camera.position.x, camera.position.y).depth > 0;
    terrU.uRivCut.value = riverView.cut ? 1 : 0;
    riverScene.update({ camera, stage: r?.stage?.() ?? 1, ntu: r?.turbidity?.(), flow: riverView.flow, streaks: riverView.streaks, cut: riverView.cut, blobs: riverView.streaks && r ? rivCueBlobs(r) : [], boats });
    if (below) { fog.color.setHex(RV.WATER_RGB.underFog); fog.near = 0.5; fog.far = 40 + dist * 0.6; riverFogUnder = true; }
    else if (riverFogUnder) { fog.color.setHex(RV.FOG_COLOR); riverFogUnder = false; }
  }
  function frame(now) {
    raf = 0;
    if (!visible || destroyed) { if (bench) finishBench(false, new Error('view hidden or destroyed during benchmark')); return; }
    if (wake <= 0 && !bench && !focusAnim && !followId && !lift && !terrainJob && !shrubJob && opts.getTimeScale && Number(opts.getTimeScale()) === 0) {
      if (bgTick++ % 60 === 0) wake = 1; // about once a second, so a theme change still shows
      lastFrame = now;
      raf = requestAnimationFrame(frame);
      return;
    }
    if (wake > 0) wake--;
    if (bench) {
      try {
        if (bench.t0 === null) bench.t0 = now;
        else bench.times.push(performance.now() - bench.last);
        bench.last = performance.now();
        const u = (now - bench.t0) / (bench.seconds * 1000);
        if (u >= 1) { finishBench(true); } else { yaw = bench.yaw0 + 2 * Math.PI * u; }
      } catch (e) { finishBench(false, e); }
    }
    const fdt = Math.min(0.1, Math.max(0, (now - (lastFrame || now)) / 1000));
    if (followId) {
      const a = (sources.getAnimals() || []).find((q) => q.id === followId);
      if (!a || a.taken) { followId = null; fol.ok = false; followCbs.forEach((cb) => cb(null)); }
      else {
        // Aim at the body as drawn last frame (a soaring bird is tens of metres up), led by its velocity so a fast flier stays centred.
        let e = null;
        for (let i = 0; i < drawnN; i++) if (drawn[i].id === followId) { e = drawn[i]; break; }
        const h = e ? Math.max(0, e.z - groundZ(a.x, a.y)) : lift;
        if (fol.ok && fdt > 0 && Math.hypot(a.x - fol.x, a.y - fol.y) < MOTION_JUMP_M) {
          const ev = Math.min(1, fdt * FOLLOW_VEL_HZ);
          fol.vx += ((a.x - fol.x) / fdt - fol.vx) * ev; fol.vy += ((a.y - fol.y) / fdt - fol.vy) * ev; fol.vz += ((h - fol.z) / fdt - fol.vz) * ev;
        } else { fol.vx = fol.vy = fol.vz = 0; }
        fol.x = a.x; fol.y = a.y; fol.z = h; fol.ok = true;
        const lead = reducedMotion() ? 0 : 1 / FOLLOW_HZ;
        const k = 1 - Math.exp(-FOLLOW_HZ * fdt);
        lift += (Math.max(0, h + fol.vz * lead) - lift) * k;
        if (focusAnim) { focusAnim.x1 = a.x; focusAnim.y1 = a.y; } // the fly-in lands on where the animal is now
        else {
          target.x += (a.x + fol.vx * lead - target.x) * k;
          target.y += (a.y + fol.vy * lead - target.y) * k;
        }
      }
    } else {
      fol.ok = false;
      if (lift) { lift *= Math.exp(-LIFT_SETTLE_HZ * fdt); if (lift < 0.01) lift = 0; }
    }
    if (focusAnim) {
      const t = Math.min(1, (now - focusAnim.t0) / FOCUS_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // easeInOutCubic
      target.x = focusAnim.x0 + (focusAnim.x1 - focusAnim.x0) * e;
      target.y = focusAnim.y0 + (focusAnim.y1 - focusAnim.y0) * e;
      dist = focusAnim.d0 + (focusAnim.d1 - focusAnim.d0) * e;
      if (t >= 1) focusAnim = null;
    }
    if (bgTick++ % 60 === 0) readBackground();
    applyCamera();
    notifyView();
    frameDt = lastFrame ? Math.min(0.1, Math.max(0, (now - lastFrame) / 1000)) : 0;
    lastFrame = now;
    if (skyDome) skyDome.position.copy(camera.position);
    if (look === 'natural') {
      calm = !!rmq?.matches;
      const tsRaw = opts.getTimeScale ? Number(opts.getTimeScale()) : 1;
      timeScale = Number.isFinite(tsRaw) && tsRaw >= 0 ? tsRaw : 1;
      if (!calm) { animClock += frameDt; gaitClock += frameDt * timeScale; }
      animU.uTime.value = animClock;
      const fa = followId && dist < GRASS_CLEAR_DIST_M ? sources.getAnimals().find((a) => a.id === followId) : null;
      if (fa && !(fa.alt > 1)) animU.uClear.value.set(fa.x, fa.y, 1); else animU.uClear.value.z = 0;
      const w = Number(opts.getWind ? opts.getWind() : windMs);
      animU.uWind.value = calm ? 0 : Math.min(GRASS_SWAY_MAX, GRASS_SWAY_BASE + GRASS_SWAY_PER_MS * (Number.isFinite(w) ? Math.max(0, w) : 0));
      if (ARID) updateDesert();
      if (TIDAL) updateMangrove();
      if (PYRIC) updateTopend();
      placeSun();
      if (NIVAL) updateMelt();
      if (UNDERWATER) { const fr = RS.fogRange(dist); fog.near = fr.near; fog.far = fr.far; } // reef: water visibility about 28 m up close, scaled with the orbit from far
      else { fog.near = dist * 1.3; fog.far = dist * 1.3 + 2600; }
      updateGrass(camera.position.x, camera.position.y);
      updateVegetationLod();
      if (RIVERINE) updateRiver();
    }
    updateAnimals();
    updateHover();
    renderer.render(scene, camera);
    if (terrainJob) stepTerrain(terrainSliceMs(frameDt));
    else if (shrubJob) stepShrubs(SHRUB_SLICE_MS);
    renders++;
    raf = requestAnimationFrame(frame);
  }
  function drawSoon() { /* the running loop redraws every frame */ }

  buildTerrain();
  readBackground();
  resize();
  applyCamera();

  const api = {
    show() {
      if (destroyed || visible) return;
      visible = true;
      resize();
      readBackground();
      raf = requestAnimationFrame(frame);
    },
    hide() {
      visible = false;
      lastFrame = 0;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    /** 'natural' (sky, haze, shadows, grass, shrubs, animal meshes; look.js) or 'data' (the CHM ramp and markers). */
    setLook(l) {
      const next = l === 'data' ? 'data' : 'natural';
      if (next === look) return;
      look = next;
      if (!kUser) k = LOOK_RELIEF[look];
      buildTerrain();
      applyCamera();
    },
    getLook: () => look,
    /** Amazon: show or hide the canopy crowns (trees above AS.CANOPY.HIDE_ABOVE_M), so the understory flocks can be seen. */
    setCanopy(on) { canopyOn = !!on; if (ARBOREAL) buildTrees(true); },
    getCanopy: () => canopyOn,
    /** Arctic: the snow X-ray view. On: the snow is ghosted (the ground shows through, with depth contours) and animals under the snow are drawn, cyan. Off by default. */
    setXray(on) { xrayOn = !!on; if (NIVAL) { updateMelt(); grassAt = null; lodAt = null; } }, // the ground layer and willows are re-placed: buried under the snow, or standing free in the X-ray view
    getXray: () => xrayOn,
    /** Arctic: force the melt fraction 0-1 (null returns to sources.getMelt). Debug and screenshots. */
    setMelt(v) { meltManual = v == null ? null : Math.min(1, Math.max(0, Number(v) || 0)); if (NIVAL) updateMelt(); },
    getMelt: () => melt,
    /** River: { flow: animated flow lines, streaks: cue streaks, cut: underwater cut-away }. Each key optional. */
    setRiverView(v = {}) {
      if ('flow' in v) riverView.flow = !!v.flow;
      if ('streaks' in v) riverView.streaks = !!v.streaks;
      if ('cut' in v) { riverView.cut = !!v.cut; applyCamera(); }
    },
    getRiverView: () => ({ ...riverView }),
    /** Desert: { signals } draws the drum ripples, flag markers and ambush rings (default on). */
    /** Mangrove: { tide, colonies, stages, passes, fear } are 2-D map layers (stored here so the two views share one settings object; the 3-D view draws the water itself). */
    setMangroveView(v = {}) { for (const q of Object.keys(mangroveView)) if (q in v) mangroveView[q] = !!v[q]; },
    getMangroveView: () => ({ ...mangroveView }),
    setDesertView(v = {}) { if ('signals' in v) desertView.signals = !!v.signals; },
    getDesertView: () => ({ ...desertView }),
    /** Desert: force the hour and moon phase (null returns to sim.desert()). Debug and screenshots. */
    setDesertClock(hour, moon) { dLight.hour = hour == null ? null : Number(hour); dLight.moon = moon == null ? null : Number(moon); },
    /** River: the water-surface point under a screen point (clientX, clientY) as { x, y }, or null (sky, land). */
    waterPoint(clientX, clientY) {
      if (!RIVERINE) return null;
      const r = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const zs = RV_SURF * k, o = ray.ray.origin, d = ray.ray.direction;
      if (Math.abs(d.z) < 1e-6) return null;
      const t = (zs - o.z) / d.z;
      if (!(t > 0)) return null;
      const x = o.x + d.x * t, y = o.y + d.y * t;
      return sources.sample(x, y).depth > 0 ? { x, y } : null;
    },
    /** Top End: the ground point under a pointer (a ray marched onto the terrain), for Shift-click ignition; null off the frame. */
    groundPoint(clientX, clientY) {
      if (!PYRIC) return null;
      const r = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1)), camera);
      const o = ray.ray.origin, d = ray.ray.direction;
      if (d.z > -1e-4) return null;
      let z = target.z, x = 0, y = 0;
      for (let i = 0; i < 4; i++) { const t = (z - o.z) / d.z; x = o.x + d.x * t; y = o.y + d.y * t; z = groundZ(x, y); }
      return Math.abs(x) < FRAME_MAX && Math.abs(y) < FRAME_MAX ? { x, y } : null;
    },
    /** Show or hide the alarm links (default on). */
    setLinks(on) { linksOn = !!on; },
    getLinks: () => linksOn,
    /** Id of the animal drawn under a screen point (clientX, clientY), or null. */
    pick: pickAt,
    /** Highlight the selected animal with a ring (null clears it). */
    setSelected(id) { selectedId = id || null; },
    /** The canvas, for wiring click handling in ui.js. */
    get element() { return canvas; },
    /** Model wind in m/s for the grass sway, when opts.getWind was not given (natural look only). */
    setWind(ms) { windMs = Number(ms) || 0; },
    getExaggeration: () => k,
    setExaggeration(v) {
      kUser = true;
      k = Math.min(10, Math.max(1, Number(v) || 3));
      buildTerrain();
      applyCamera();
      if (!visible && !destroyed) { /* next show() redraws */ }
    },
    /** Zoom-slider range and current scale, metres per pixel (same units as the 2-D view). */
    getZoom() {
      const w = container.clientWidth, h = container.clientHeight;
      return {
        mpp: mppForDistance(dist, w, h, camera.fov),
        min: mppForDistance(DIST_MIN, w, h, camera.fov),
        max: R.fitMpp(w, h), // the whole-frame fit, as in 2-D
      };
    },
    /** Set the scale immediately, optionally moving the orbit target to (x, y). Never animated. */
    setZoom(mpp, x, y) {
      focusAnim = null;
      if (x != null) target.x = Math.min(FRAME_MAX, Math.max(FRAME_MIN, x));
      if (y != null) target.y = Math.min(FRAME_MAX, Math.max(FRAME_MIN, y));
      dist = distanceForMpp(mpp, container.clientWidth, container.clientHeight, camera.fov);
      applyCamera();
      if (visible) drawSoon();
    },
    /** Called after a frame whose camera target or distance changed (wheel, drag, focus fly), for the zoom slider. */
    onViewChange(cb) { viewCbs.push(cb); },
    /** Keep the orbit target on animal `id` (null stops); orbit and zoom keep working, a pan stops following. */
    follow(id) { followId = id || null; followCbs.forEach((cb) => cb(followId)); },
    getFollow() { return followId; },
    /** Ground point the orbit camera looks at, m. */
    getTarget() { return { x: target.x, y: target.y }; },
    /** Called with the followed id (or null) whenever following starts or stops. */
    onFollowChange(cb) { followCbs.push(cb); },
    /** Move the orbit target; with mpp, also set the distance to frame about mpp m/px (matches the 2-D view). */
    focus(x, y, mpp) {
      const x1 = Math.min(FRAME_MAX, Math.max(FRAME_MIN, x));
      const y1 = Math.min(FRAME_MAX, Math.max(FRAME_MIN, y));
      const d1 = mpp > 0 ? distanceForMpp(mpp, container.clientWidth, container.clientHeight, camera.fov) : dist;
      if (reducedMotion() || !visible) {
        target.x = x1;
        target.y = y1;
        dist = d1;
        focusAnim = null;
        applyCamera();
      } else {
        focusAnim = { t0: performance.now(), x0: target.x, y0: target.y, x1, y1, d0: dist, d1 };
      }
    },
    /**
     * Scripted 360 deg orbit around the current target for `seconds`, timing every real frame.
     * Rejects if the view is not shown. Restores the camera afterwards.
     */
    benchmark(seconds = 8) {
      return new Promise((resolve, reject) => {
        try {
          if (!visible || destroyed) throw new Error('3-D view must be shown to benchmark');
          if (bench) throw new Error('benchmark already running');
          const gl = renderer.getContext();
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const rend = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
          const vend = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
          const b = { seconds, yaw0: yaw, pitch0: pitch, dist0: dist, t0: null, last: 0, times: [], resolve, reject };
          focusAnim = null;
          b.result = () => {
            const t = b.times.slice().sort((p, q) => p - q);
            const q = (f) => (t.length ? t[Math.min(t.length - 1, Math.floor(f * t.length))] : 0);
            const sum = b.times.reduce((p, c) => p + c, 0);
            return {
              fps: sum > 0 ? (1000 * b.times.length) / sum : 0, p50Ms: q(0.5), p95Ms: q(0.95),
              frames: b.times.length, seconds, renderer: String(rend), vendor: String(vend),
              webgl: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 2 : 1, // WebGL1-only browsers have no such global
              width: canvas.width, height: canvas.height, dpr: globalThis.devicePixelRatio || 1,
              pixelRatioUsed: renderer.getPixelRatio(), trees: stats.trees, animals: stats.animals,
            };
          };
          bench = b;
        } catch (e) { reject(e); }
      });
    },
    destroy() {
      if (destroyed) return;
      this.hide();
      destroyed = true;
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('contextmenu', onCtx);
      canvas.removeEventListener('pointerleave', onLeave);
      for (const ev of POKE_EVENTS) canvas.removeEventListener(ev, poke);
      terrainJob = null;
      disposeTerrain();
      material.dispose();
      for (const o of [crownGeo, trunkGeo, crownMat, trunkMat, crownMesh, trunkMesh, animalGeo, animalMat, outlineMat, animalMesh, outlineMesh,
        lobeGeo, lobeFineGeo, lobeCoarseGeo, bushGeo, natTrunkGeo, tuftGeo, grassMesh.geometry, vegMat, grassMat, natCrown, natCrownFine, natCrownCoarse, natTrunk, bushMesh, grassMesh, ...(termiteMesh ? [termiteMesh.geometry, termiteMesh] : []), ...(arbMeshes ? [foliageMat, ...Object.values(arbGeos), ...Object.values(arbMeshes)] : []), bodyMat, bodyDepthMat, ...(mgWaterMat ? [mgWaterMat] : []), ...(ghostMat ? [ghostMat] : []), ...(fishMat ? [fishMat] : []), ...(turtleMat ? [turtleMat] : []), ...snowTexs, skyTex, ...(skyDome ? [skyDome.geometry, skyDome.material] : []), ringTex, ringMat, ...reefGeos, ...reefMeshes, ...(puffMesh ? [puffMesh.geometry, puffMesh.material] : []), ...(surfaceMesh ? [surfaceMesh.geometry, surfaceMesh.material] : [])]) o.dispose?.();
      for (const m of bodyMeshes.values()) { m.geometry.dispose(); m.dispose?.(); }
      for (const o of [fearGeo, fearMat, fearXrayMat, fearMesh, fearXray, linkGeo, linkMat]) o.dispose?.();
      scene.remove(linkLines);
      renderer.dispose();
      canvas.remove();
    },
    /** Draw again now (a paused view otherwise refreshes about once a second): after a Reset or a scenario run. */
    redraw() {},
    /** Debug: vertex counts of the last built meshes. */
    get stats() { return { ...stats, renders }; },
  };
  // Any call that can change the picture wakes the renderer (getters do not).
  for (const k of Object.keys(api)) {
    const d = Object.getOwnPropertyDescriptor(api, k);
    if (typeof d.value !== 'function' || /^(get|is|has|pick|on)/.test(k)) continue;
    const fn = d.value;
    api[k] = function (...args) { wake = 3; return fn.apply(this, args); };
  }
  return api;
}
