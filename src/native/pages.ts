import type { Position } from '../engine/types';

export type { Position };

/** How many pages are mounted on each side of the current one. */
const SIDE = 2;

/** How many pages the strip can be behind the photo it heads for, while an arrow key is held. */
const BEHIND = 4;

export interface MountedPhoto {
  key: string;
  index: number;
}

/** A photo, by its index in the list of its time. */
interface Place {
  readonly keys: readonly string[];
  readonly index: number;
}

/** What React said with one revision. */
interface Revision {
  readonly keys: readonly string[];
  readonly focus: number;
}

/** The list and the pages React mounts. A change makes a new object, and mounted stays the same array while the pages are the same. */
export interface Pages {
  /** The keys of the photos. No two are the same, see uniqueKeys. */
  readonly keys: readonly string[];
  readonly revision: number;
  /** The revision that last changed the list. */
  readonly listRevision: number;
  /** The photo the viewer shows or moves to, as far as React knows. */
  readonly center: number;
  /** The center when the revision was made. Native gets this one, so a position alone never changes a prop. */
  readonly focus: number;
  readonly jumpRevision: number;
  readonly jumpAnimated: boolean;
  readonly mounted: readonly MountedPhoto[];
  /** Where a list that was empty starts. */
  readonly initialIndex: number;
  /** Where native was when React last heard of it, the revision it had, and the first and the last photo that were on the screen. */
  readonly heard: Place & {
    readonly revision: number;
    readonly shown: readonly [first: number, last: number];
  };
  /** The revision native was last heard at, and every newer one. */
  readonly revisions: ReadonlyMap<number, Revision>;
}

/** A place in a list from any number the app gives: a fraction is cut off and NaN counts as 0. */
const clampTo = (count: number, index: number) =>
  Math.max(0, Math.min(Math.trunc(index) || 0, count - 1));

/** The page itself and up to side pages before and after it. */
function pagesAround(count: number, index: number, side: number): number[] {
  const center = clampTo(count, index);
  const first = Math.max(0, center - side);
  const last = Math.min(count - 1, center + side);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** The page itself and two on each side. */
export function pageWindow(count: number, index: number): number[] {
  return pagesAround(count, index, SIDE);
}

/** Gives the second photo with the same key a key of its own, and so on. */
function uniqueKeys(keys: readonly string[]): readonly string[] {
  const given = new Set(keys);
  if (given.size === keys.length) return keys;
  const counts = new Map<string, number>();
  return keys.map((key) => {
    let count = (counts.get(key) ?? 0) + 1;
    while (count > 1 && given.has(`${key} (${count})`)) count++;
    counts.set(key, count);
    return count > 1 ? `${key} (${count})` : key;
  });
}

const placesOf = (keys: readonly string[]): ReadonlyMap<string, number> =>
  new Map(keys.map((key, index) => [key, index]));

const isSameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

/** Where to be after a list change: the same photo by its key, a new one in its place, else the next one that stayed, else the one before. */
export function followPhoto(
  previous: readonly string[],
  next: readonly string[],
  index: number
): number {
  if (previous.length === 0 || next.length === 0) return 0;
  const from = clampTo(previous.length, index);
  if (previous === next) return from;
  const places = placesOf(next);
  const placeOf = (i: number) => places.get(previous[i]!);
  const own = placeOf(from);
  if (own !== undefined) return own;
  let before = from - 1;
  while (before >= 0 && placeOf(before) === undefined) before--;
  let after = from + 1;
  while (after < previous.length && placeOf(after) === undefined) after++;
  // New photos between the two that stayed have taken the place of those that left.
  const first = before >= 0 ? placeOf(before)! + 1 : 0;
  const end = after < previous.length ? placeOf(after)! : next.length;
  if (first < end) return Math.min(first + from - before - 1, end - 1);
  return after < previous.length ? end : first - 1;
}

/** Where a photo is in another list, or -1. */
const placeIn = (keys: readonly string[], photo: Place) =>
  photo.keys === keys ? photo.index : keys.indexOf(photo.keys[photo.index]!);

/** The photos around one, in its own list. */
const around = ({ keys, index }: Place, side = SIDE): Place[] =>
  pagesAround(keys.length, index, side).map((page) => ({ keys, index: page }));

/** The photos on the screen that have others left out beside them: two that are no neighbours in the list, or one that is far from where native heads for. */
function besideLeftOut({ index, shown }: Pages['heard']): readonly number[] {
  const [first, last] = shown;
  if (last - first > 1) return shown;
  // With one photo alone on the screen, a held arrow key is never this far ahead of the strip.
  const far = first === last ? BEHIND : BEHIND + 1;
  return shown.filter((photo) => Math.abs(photo - index) >= far);
}

/** The photos native may still show: those it said are on the screen, around where it was last heard, and where each revision on its way can take it. */
function mayShow(pages: Pages): Place[] {
  const { heard, mounted, revisions } = pages;
  const isMounted = ({ keys, index }: Place) =>
    mounted.some((page) => page.key === keys[index]);
  const beside = (photo: Place) => around(photo, 1).filter(isMounted);
  // As long as nothing near the photo native heads for shows, a newer jump comes before the strip gets to those beside it.
  const isThere = heard.shown.some(
    (photo) => Math.abs(photo - heard.index) <= BEHIND
  );
  const side = isThere ? SIDE : 0;
  const inHeard = (index: number): Place => ({ keys: heard.keys, index });
  const photos = [
    ...around(heard, side),
    ...around(heard, BEHIND).filter(isMounted),
    ...heard.shown.map(inHeard),
    // The strip can swing past a photo that it leaves, and a finger can pull it there.
    ...besideLeftOut(heard).flatMap((index) => beside(inHeard(index))),
  ];
  for (const [revision, { keys, focus }] of revisions) {
    if (revision <= heard.revision) continue;
    const photo = { keys, index: focus };
    if (revision < pages.jumpRevision) {
      // Native leaves this photo with the last jump, so only a turn or a finger that moves it needs its neighbours. Keeping those of every jump would pile pages up.
      photos.push(...around(photo, 0));
      // A slide shows until its end what was on the screen before it, and that can be a neighbour of this photo.
      const isLast = revision === pages.jumpRevision - 1;
      if (isLast && pages.jumpAnimated) photos.push(...beside(photo));
    } else {
      const index = placeIn(keys, heard);
      photos.push(...around(photo));
      if (index >= 0) photos.push(...around({ keys, index }, side));
    }
  }
  return photos;
}

/** Mounts the window around the center and other photos, as long as they are in the list. */
function mount(pages: Pages, others: readonly Place[]): Pages {
  const { keys, center, mounted } = pages;
  const isNewest = (photo: Place) => photo.keys === keys;
  const places = others.every(isNewest) ? null : placesOf(keys);
  const indexes = new Set(pageWindow(keys.length, center));
  for (const photo of others) {
    const key = photo.keys[photo.index]!;
    const index = isNewest(photo) ? photo.index : places?.get(key);
    if (index !== undefined) indexes.add(index);
  }
  const next = [...indexes]
    .sort((a, b) => a - b)
    .map((index) => ({ key: keys[index]!, index }));
  const isSame =
    next.length === mounted.length &&
    next.every(
      ({ key, index }, i) =>
        key === mounted[i]!.key && index === mounted[i]!.index
    );
  return isSame ? pages : { ...pages, mounted: next };
}

/** Makes a new revision. */
function revise(pages: Pages, keys: readonly string[], center: number): Pages {
  const revision = pages.revision + 1;
  const revisions = new Map(pages.revisions);
  revisions.set(revision, { keys, focus: center });
  const next = { ...pages, keys, revision, center, focus: center, revisions };
  return mount(next, mayShow(next));
}

/** The first list, with the viewer at a photo of it. */
export function createPages(
  keys: readonly string[],
  initialIndex: number
): Pages {
  const list = uniqueKeys(keys);
  const center = clampTo(list.length, initialIndex);
  const pages: Pages = {
    keys: list,
    revision: 1,
    listRevision: 1,
    center,
    focus: center,
    jumpRevision: 0,
    jumpAnimated: false,
    mounted: [],
    initialIndex,
    heard: { keys: list, index: center, revision: 1, shown: [center, center] },
    revisions: new Map([[1, { keys: list, focus: center }]]),
  };
  return mount(pages, []);
}

/** The same object when the keys are the same. */
export function changeList(pages: Pages, keys: readonly string[]): Pages {
  if (isSameList(pages.keys, keys)) return pages;
  const next = uniqueKeys(keys);
  if (isSameList(pages.keys, next)) return pages;
  const center =
    pages.keys.length === 0
      ? clampTo(next.length, pages.initialIndex)
      : followPhoto(pages.keys, next, pages.center);
  const listRevision = pages.revision + 1;
  return revise({ ...pages, listRevision }, next, center);
}

/** Asks native to go to a photo. */
export function goTo(pages: Pages, index: number, animated: boolean): Pages {
  const { keys } = pages;
  if (keys.length === 0) return pages;
  const jumpRevision = pages.revision + 1;
  const jump = { ...pages, jumpRevision, jumpAnimated: animated };
  return revise(jump, keys, clampTo(keys.length, index));
}

/** Where a photo is now that native counted in the list of a revision. From a list without photos, it is the one the next list starts at. */
export function indexNow(
  pages: Pages,
  index: number,
  revision: number
): number {
  const { keys } = pages.revisions.get(revision) ?? pages;
  if (keys.length === 0) return pages.center;
  return followPhoto(keys, pages.keys, index);
}

/** Follows native to where it is. */
export function takePosition(pages: Pages, position: Position): Pages {
  const { index, revision, settled, firstShown, lastShown } = position;
  const { mounted } = pages;
  const { keys } = pages.revisions.get(revision) ?? pages;
  const next: Pages = {
    ...pages,
    heard: { keys, index, revision, shown: [firstShown, lastShown] },
    revisions: new Map(
      [...pages.revisions].filter(([made]) => made >= revision)
    ),
  };
  // Before the last jump native was somewhere it is about to leave.
  if (revision < pages.jumpRevision) return next;
  const moved = { ...next, center: indexNow(pages, index, revision) };
  if (settled && revision === pages.revision) return mount(moved, []);
  // Where the strip leaves photos out, a turn shows its photo at once, so the one after the next has to be ready too.
  const side = besideLeftOut(next.heard).length > 0 ? SIDE : 1;
  const near = pagesAround(pages.keys.length, moved.center, side);
  const isMounted = (page: number) =>
    mounted.some((photo) => photo.index === page);
  return near.every(isMounted) ? moved : mount(moved, mayShow(moved));
}
