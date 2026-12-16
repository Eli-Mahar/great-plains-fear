// Wheel / pinch zoom normalisation and the zoom-slider mapping, shared by the 2-D and 3-D views. Pure, no DOM.

// Per-event gains are ln(zoom factor) per unit of deltaY, so zoom is exponential and symmetric (in then out returns to start).
export const WHEEL_GAIN_PIXEL = 0.0010; // illustrative: two-finger trackpad scroll sends many small pixel-mode events (about 1-30 px each); a 100 px mouse notch is about 1.1x
export const WHEEL_GAIN_PINCH = 0.010; // illustrative: macOS pinch arrives as ctrlKey wheel events with deltaY of about 1-10; 5 is about 1.05x per event
export const WHEEL_GAIN_LINE = 0.05; // illustrative: line-mode mouse wheels report about 3 lines per notch, about 1.16x
export const WHEEL_PAGE_LINES = 10; // illustrative: a page-mode delta counts as this many lines
export const WHEEL_MAX_FACTOR = 1.25; // illustrative: no single wheel event zooms by more than this either way
export const ZOOM_BUTTON_FACTOR = 1.25; // illustrative: one click of the + / - buttons, same step as the + / - keys
export const ZOOM_MPP_MIN = 0.002; // illustrative: closest useful zoom of the slider, metres per pixel (about the 3-D view's closest orbit, 1.5 m)
export const ZOOM_SELECTED_MPP = 0.05; // illustrative: widest scale the follow (target) button flies to, metres per pixel
export const ZOOM_SELECTED_PX = 100; // illustrative: the follow button frames the animal's largest dimension (length or wingspan) at about this many pixels
export const ZOOM_AIR_ROOM = 3; // illustrative: a flier gets this many body sizes of room, so it can turn and climb without leaving the frame
export const ZOOM_SLIDER_STEPS = 1000; // illustrative: resolution of the range input

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Zoom factor for one wheel event: > 1 zooms in (deltaY < 0), < 1 zooms out, clamped to [1/MAX, MAX].
 * ctrlKey events are a macOS trackpad pinch (or ctrl + wheel) and use the pinch gain; line and page modes use the
 * mouse-wheel gain; ordinary pixel-mode deltas (trackpad scroll) use the lowest gain.
 */
export function wheelZoomFactor(e) {
  const dy = Number(e && e.deltaY);
  if (!Number.isFinite(dy) || dy === 0) return 1;
  let gain = e.ctrlKey ? WHEEL_GAIN_PINCH : WHEEL_GAIN_PIXEL;
  let d = dy;
  if (e.deltaMode === 1) gain = WHEEL_GAIN_LINE;
  else if (e.deltaMode === 2) { gain = WHEEL_GAIN_LINE; d = dy * WHEEL_PAGE_LINES; }
  return clamp(Math.exp(-d * gain), 1 / WHEEL_MAX_FACTOR, WHEEL_MAX_FACTOR);
}

/** Safari gesturechange: factor for the change from the previous event's scale (> 1 zooms in), clamped like a wheel event. */
export function gestureZoomFactor(scale, prevScale) {
  if (!(scale > 0) || !(prevScale > 0)) return 1;
  return clamp(scale / prevScale, 1 / WHEEL_MAX_FACTOR, WHEEL_MAX_FACTOR);
}

/** Slider position in [0, 1] (0 = whole frame, 1 = closest) to metres per pixel, logarithmic between hi and lo. */
export function sliderToMpp(t, lo, hi) {
  if (!(lo > 0) || !(hi > lo)) return hi > 0 ? hi : lo;
  return hi * Math.pow(lo / hi, clamp(Number.isFinite(t) ? t : 0, 0, 1));
}

/** Inverse of sliderToMpp: metres per pixel to a position in [0, 1]. */
export function mppToSlider(mpp, lo, hi) {
  if (!(lo > 0) || !(hi > lo) || !(mpp > 0)) return 0;
  return clamp(Math.log(hi / mpp) / Math.log(hi / lo), 0, 1);
}

/**
 * Metres per pixel for the follow (target) button: frames an animal `sizeM` metres across (its length, or wingspan in flight) at
 * about ZOOM_SELECTED_PX pixels, never wider than ZOOM_SELECTED_MPP nor closer than ZOOM_MPP_MIN. The 3-D orbit target rides at the
 * followed animal's height, so a soaring bird is framed like any other; `airborne` only leaves it room to manoeuvre.
 */
export function selectedZoomMpp(sizeM = 0, airborne = false) {
  const s = Number(sizeM) > 0 ? Number(sizeM) * (airborne ? ZOOM_AIR_ROOM : 1) : Infinity;
  return clamp(s / ZOOM_SELECTED_PX, ZOOM_MPP_MIN, ZOOM_SELECTED_MPP);
}
