export enum Platform {
  IOS = 0,
  Android = 1,
  Web = 2,
}

export enum PointerPhase {
  Down = 0,
  Move = 1,
  Up = 2,
  Cancel = 3,
}

export enum Command {
  Next = 0,
  Previous = 1,
  GoTo = 2,
  ZoomIn = 3,
  ZoomOut = 4,
  ResetZoom = 5,
  Close = 6,
  JumpTo = 7,
}

export enum BackPhase {
  Start = 0,
  Progress = 1,
  Cancel = 2,
  Commit = 3,
}

export enum EventType {
  IndexChanged = 1,
  ZoomSettled = 2,
  CloseRequested = 3,
  Opened = 4,
  Closed = 5,
  SingleTap = 6,
  LongPress = 7,
  ZoomLimit = 8,
  CloseThreshold = 9,
}

export enum CloseReason {
  None = 0,
  Swipe = 1,
  Pinch = 2,
  Back = 3,
  // Mirrors the C++ name, no initializer here refers to the Command enum.
  // eslint-disable-next-line @typescript-eslint/no-shadow
  Command = 4,
}

export enum TransitionPhase {
  None = 0,
  Opening = 1,
  Closing = 2,
}

export enum Claim {
  Undecided = 0,
  Claimed = 1,
  Declined = 2,
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Insets {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** Rects in viewport coordinates. */
export interface TriggerRect {
  drawn: Rect;
  clip: Rect;
  cornerRadius: number;
}

/** A fit point p shows at (translateX, translateY) + p * scale in page coordinates. */
export interface PageTransform {
  index: number;
  scale: number;
  translateX: number;
  translateY: number;
}

export interface EngineOutput {
  /** The index of the photo on the screen. Between two photos it runs evenly from one index to the other, also when a slide leaves out those in between, so only PageBox.pageX says where a page shows. */
  pagerPosition: number;
  currentIndex: number;
  mountedCount: number;
  /** Always three entries, only the first `mountedCount` are in use. */
  pages: PageTransform[];
  dismissProgress: number;
  backdropOpacity: number;
  chromeVisibility: number;
  contentOpacity: number;
  transitionPhase: TransitionPhase;
  transitionProgress: number;
  clipRect: Rect;
  cornerRadius: number;
  claim: Claim;
  needsFrame: boolean;
}

export interface EngineEvent {
  type: EventType;
  index: number;
  reason: CloseReason;
  value: number;
  x: number;
  y: number;
}

export interface FitInfo {
  fit: Rect;
  fillScale: number;
  maxScale: number;
  doubleTapScale: number;
}

/** Time in seconds on the same clock as frame times. */
export interface PointerSample {
  id: number;
  x: number;
  y: number;
  time: number;
}

/** One page React has mounted. */
export interface MountedPage {
  /** The number the shell gave the photo's key. It stays the same for as long as the viewer is open, also when React unmounts the page and mounts it again. */
  id: number;
  index: number;
  /** The photo's own size, 0 while unknown. */
  content: Size;
  zoomable: boolean;
  /** Whether the content has no shape of its own and fills the page, as a custom page does. A photo whose size is not known yet does not. */
  fillsPage: boolean;
  /** Where React laid the content out in the page. */
  contentFrame: Rect;
}

/** What a commit of React says about the list. */
export interface Commit {
  /** Starts at 1 and grows with every change of the list and with every jump. A first commit with 0 counts as taken, and the viewer stays empty. */
  revision: number;
  /** The revision that last changed the list. The first list counts too, so it is never below 1. */
  listRevision: number;
  itemCount: number;
  /** The photo to show first, the one to go to when the photo on screen has left the list, and where a jump goes. */
  focusIndex: number;
  /** The revision that asked for the last jump, 0 for none. */
  jumpRevision: number;
  jumpAnimated: boolean;
}

/** Where the viewer is. React chooses the pages it mounts from it. */
export interface Position {
  /** The photo the viewer shows or moves to. */
  index: number;
  /** The last revision the viewer has taken. */
  revision: number;
  /** Whether the strip rests on that photo. */
  settled: boolean;
  /** The first and the last photo on the screen, in the list of that revision. Nothing between them shows, because a slide to a far photo leaves those out. Both are the same one at rest, and index when nothing shows. */
  firstShown: number;
  lastShown: number;
}

/** A thumbnail on the screen. Both rects are in viewport coordinates. It counts as none when a rect has no area, a number is not finite, or nothing of the picture shows. */
export interface Thumbnail {
  /** Where its whole picture is drawn, also the parts that its view cuts off. */
  picture: Rect;
  /** What shows of that view, which can be more than the picture. */
  visible: Rect;
  /** Of the visible part. */
  cornerRadius: number;
}

/** Where a page's container goes. */
export interface PageBox {
  index: number;
  /** Where the page's left edge shows on the screen. */
  pageX: number;
  /** The part that shows, in the coordinates React laid the content out in. */
  bounds: Rect;
  /** Where the top left corner of bounds shows in the page. */
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  /** In bounds coordinates. */
  cornerRadius: number;
  /** Whether content outside bounds must not show. */
  clips: boolean;
}

/** Everything a shell draws for one frame. */
export interface ShellFrame {
  currentIndex: number;
  pageCount: number;
  /** Always three entries, only the first `pageCount` are in use. A shell hides every mounted page that is not one of them, and cuts each page off at its own edges. */
  pages: PageBox[];
  backdropOpacity: number;
  chromeOpacity: number;
  contentOpacity: number;
  /** For a page indicator. Between two photos it runs evenly from one index to the other, also when a slide leaves out those in between. */
  pagerPosition: number;
  /** The scale and translation of the current page. */
  scale: number;
  translateX: number;
  translateY: number;
  dismissProgress: number;
  transitionProgress: number;
  transitionPhase: TransitionPhase;
  claim: Claim;
  needsFrame: boolean;
}

export interface EngineConfig {
  touchSlop: number;
  tapSlop: number;
  doubleTapTimeout: number;
  longPressDuration: number;
  pageGap: number;
  pagerCommitFraction: number;
  pagerCommitVelocity: number;
  pagerSpringResponse: number;
  zoomSpringResponse: number;
  doubleTapFillRatio: number;
  doubleTapScale: number;
  maxScaleFit: number;
  maxScaleFill: number;
  zoomRubberLimit: number;
  rubberBandConstant: number;
  decelerationRate: number;
  pinchCloseScale: number;
  pinchCloseVelocity: number;
  nearFitSnap: number;
  dismissCommitFraction: number;
  dismissCommitVelocity: number;
  dismissDirectionVelocity: number;
  dismissShrink: number;
  dismissFlySpeed: number;
  dismissSpringResponse: number;
  dismissSpringDamping: number;
  chromeFadeDistance: number;
  backdropFadeFactor: number;
  transitionSpringResponse: number;
  chromeDelayFraction: number;
  reduceMotionFadeDuration: number;
  backShrink: number;
  oneFingerZoomRate: number;
  chromeAnimationDuration: number;
  swipeToCloseEnabled: number;
  pinchToCloseEnabled: number;
  velocityWindow: number;
  velocityStaleTime: number;
  wheelZoomRate: number;
  tapTogglesChrome: number;
}

/** Keys follow the field order of the C++ Config struct. */
export const CONFIG_KEYS: Record<keyof EngineConfig, number> = {
  touchSlop: 0,
  tapSlop: 1,
  doubleTapTimeout: 2,
  longPressDuration: 3,
  pageGap: 4,
  pagerCommitFraction: 5,
  pagerCommitVelocity: 6,
  pagerSpringResponse: 7,
  zoomSpringResponse: 8,
  doubleTapFillRatio: 9,
  doubleTapScale: 10,
  maxScaleFit: 11,
  maxScaleFill: 12,
  zoomRubberLimit: 13,
  rubberBandConstant: 14,
  decelerationRate: 15,
  pinchCloseScale: 16,
  pinchCloseVelocity: 17,
  nearFitSnap: 18,
  dismissCommitFraction: 19,
  dismissCommitVelocity: 20,
  dismissDirectionVelocity: 21,
  dismissShrink: 22,
  dismissFlySpeed: 23,
  dismissSpringResponse: 24,
  dismissSpringDamping: 25,
  chromeFadeDistance: 26,
  backdropFadeFactor: 27,
  transitionSpringResponse: 28,
  chromeDelayFraction: 29,
  reduceMotionFadeDuration: 30,
  backShrink: 31,
  oneFingerZoomRate: 32,
  chromeAnimationDuration: 33,
  swipeToCloseEnabled: 34,
  pinchToCloseEnabled: 35,
  velocityWindow: 36,
  velocityStaleTime: 37,
  wheelZoomRate: 38,
  tapTogglesChrome: 39,
};

export const OUTPUT_SIZE = 112;
export const EVENT_SIZE = 24;
export const SHELL_FRAME_SIZE = 200;
