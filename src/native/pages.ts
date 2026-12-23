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
  readonly isJump: boolean;
}

/** The list and the pages React mounts. A change makes a new object, and mounted stays the same array while the pages are the same. */
export interface Pages {
  /** The keys of the photos. No two are the same, see uniqueKeys. */
  readonly keys: readonly string[];
  readonly revision: number;
  /** The photo the viewer shows or moves to, as far as React knows. */
  readonly center: number;
  /** The center when the revision was made. Native gets this one, so a position alone never changes a prop. */
  readonly focus: number;
  readonly jumpRevision: number;
  readonly jumpAnimated: boolean;
  readonly mounted: readonly MountedPhoto[];
  /** Where a list that was empty starts. */
  readonly initialIndex: number;
  /** Where native was when React last heard of it, and the revision it had. */
  readonly heard: Place & { readonly revision: number };
  /** Where native was before the last jump it took. The strip can show that until native rests. */
  readonly jumpedFrom: Place | null;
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

/** The photos native may still show: around where it was last heard, where a jump left it, and where each revision on its way can take it. */
function mayShow(pages: Pages): Place[] {
  const { heard, jumpedFrom, mounted, revisions } = pages;
  const isMounted = ({ keys, index }: Place) =>
    mounted.some((page) => page.key === keys[index]);
  const photos = [
    ...around(heard),
    ...around(heard, BEHIND).filter(isMounted),
    ...(jumpedFrom ? around(jumpedFrom) : []),
  ];
  for (const [revision, { keys, focus }] of revisions) {
    if (revision <= heard.revision) continue;
    const photo = { keys, index: focus };
    if (revision < pages.jumpRevision) {
      // Native leaves this photo with the last jump, unless a finger holds it, so it needs no neighbours.
      photos.push(...around(photo, 0));
    } else {
      const index = placeIn(keys, heard);
      photos.push(...around(photo));
      if (index >= 0) photos.push(...around({ keys, index }));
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

/** Makes a new revision. It is a jump when the pages say that the last jump is this one. */
function revise(pages: Pages, keys: readonly string[], center: number): Pages {
  const revision = pages.revision + 1;
  const isJump = revision === pages.jumpRevision;
  const revisions = new Map(pages.revisions);
  revisions.set(revision, { keys, focus: center, isJump });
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
    center,
    focus: center,
    jumpRevision: 0,
    jumpAnimated: false,
    mounted: [],
    initialIndex,
    heard: { keys: list, index: center, revision: 1 },
    jumpedFrom: null,
    revisions: new Map([[1, { keys: list, focus: center, isJump: false }]]),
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
  return revise(pages, next, center);
}

/** Asks native to go to a photo. */
export function goTo(pages: Pages, index: number, animated: boolean): Pages {
  const { keys } = pages;
  if (keys.length === 0) return pages;
  const jumpRevision = pages.revision + 1;
  const jump = { ...pages, jumpRevision, jumpAnimated: animated };
  return revise(jump, keys, clampTo(keys.length, index));
}

/** Where a photo is now that native counted in the list of a revision. */
export function indexNow(
  pages: Pages,
  index: number,
  revision: number
): number {
  const { keys } = pages.revisions.get(revision) ?? pages;
  return followPhoto(keys, pages.keys, index);
}

/** Follows native to where it is. */
export function takePosition(pages: Pages, position: Position): Pages {
  const { index, revision, settled } = position;
  const { heard, mounted } = pages;
  const { keys } = pages.revisions.get(revision) ?? pages;
  // A jump that native refused leaves it at the same photo.
  const hasMoved = keys[index] !== heard.keys[heard.index];
  const tookJump =
    hasMoved &&
    [...pages.revisions].some(
      ([made, { isJump }]) =>
        isJump && made > heard.revision && made <= revision
    );
  const jumpedFrom = tookJump ? heard : pages.jumpedFrom;
  const next: Pages = {
    ...pages,
    heard: { keys, index, revision },
    jumpedFrom: settled ? null : jumpedFrom,
    revisions: new Map(
      [...pages.revisions].filter(([made]) => made >= revision)
    ),
  };
  // Before the last jump native was somewhere it is about to leave.
  if (revision < pages.jumpRevision) return next;
  const moved = { ...next, center: indexNow(pages, index, revision) };
  if (settled && revision === pages.revision) return mount(moved, []);
  const near = pagesAround(pages.keys.length, moved.center, 1);
  const isMounted = (page: number) =>
    mounted.some((photo) => photo.index === page);
  return near.every(isMounted) ? moved : mount(moved, mayShow(moved));
}
