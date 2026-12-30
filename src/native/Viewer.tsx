import {
  memo,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Dimensions,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';

import NativeChrome from '../specs/ImagePreviewChromeViewNativeComponent';
import NativePage from '../specs/ImagePreviewPageViewNativeComponent';
import NativeStrip from '../specs/ImagePreviewStripViewNativeComponent';
import NativeViewer, {
  Commands,
  type NativeProps,
} from '../specs/ImagePreviewViewerViewNativeComponent';
import type { Position, Rect, Size } from '../engine/types';
import { fitRect, isKnown } from './layout';
import {
  changeList,
  createPages,
  goTo,
  indexNow,
  takePosition,
  type Pages,
} from './pages';

/** The gap of the native viewer when the app gives none. */
const PAGE_GAP = 20;

/** A photo or a custom page. */
export interface ViewerItem {
  /** Its name in the list, which no other photo has. The thumbnail of the photo has the same one. */
  key: string;
  /** The photo's own size, null while it is unknown. */
  size: Size | null;
  /** Whether the content has no shape of its own and fills the page, as a custom page does. */
  fillsPage?: boolean;
  zoomable: boolean;
  /** Whether the content has drawn. Until then the picture of the thumbnail shows. Native finds out by itself for an image view, and a custom page counts as drawn from the start. */
  contentReady?: boolean;
  /** What a screen reader says when the page comes to rest. */
  announcement?: string;
  /** Draws the content into the place of the photo, or into the whole page when there is no size. */
  render: () => ReactNode;
}

export interface ViewerHandle {
  close: () => void;
  /** Waits for the next render and counts in its list, so an app can add a photo and go to it in one handler. */
  goTo: (index: number, animated: boolean) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  /** The native view. Reanimated asks for it when a worklet listens to the events of the viewer. */
  getAnimatableRef: () => ComponentRef<typeof NativeViewer> | null;
}

/** The native props that the viewer sets itself, and the events in which it changes the number of the photo. */
type OwnProps =
  | 'revision'
  | 'listRevision'
  | 'itemCount'
  | 'focusIndex'
  | 'jumpRevision'
  | 'jumpAnimated'
  | 'onPosition'
  | 'onIndexChange'
  | 'onZoomSettled'
  | 'onCloseRequest'
  | 'onClosed'
  | 'onLongPress'
  | 'children';

/** Every index counts in the newest list of the app, and is -1 when that has no photos. */
export interface ViewerProps extends Omit<NativeProps, OwnProps> {
  ref?: Ref<ViewerHandle>;
  pages: readonly ViewerItem[];
  /** The photo to start at, also when the photos come later or come back. */
  initialIndex?: number;
  /** Lies above the photos. It fades when a person zooms or closes. */
  chrome?: ReactNode;
  onIndexChange?: (index: number) => void;
  onZoomSettled?: (event: { index: number; scale: number }) => void;
  onCloseRequest?: (event: { index: number; reason: string }) => void;
  onClosed?: (index: number) => void;
  onLongPress?: (event: { index: number; x: number; y: number }) => void;
}

/** How a native event names a photo: by its index in the list of a revision. */
type Named = Pick<Position, 'index' | 'revision'>;

/** What goTo asked for. */
interface Jump {
  readonly index: number;
  readonly animated: boolean;
}

/** What a render asks for. */
interface Asked {
  readonly items: readonly ViewerItem[];
  readonly initialIndex: number;
  readonly jump: Jump | null;
}

/** The pages, and the items of the list they count in. */
interface Drawn {
  readonly pages: Pages;
  readonly items: readonly ViewerItem[];
}

/** What the viewer has taken from the app and from native. */
interface Taken extends Drawn {
  readonly jump: Jump | null;
  /** What stays from the request to close until it has closed, because mounting other pages could cost the flight a frame. */
  readonly closing: Drawn | null;
}

/** The handlers of the app that get the number of a photo. */
type Handlers = Pick<
  ViewerProps,
  | 'onIndexChange'
  | 'onZoomSettled'
  | 'onCloseRequest'
  | 'onClosed'
  | 'onLongPress'
>;

/** What React has committed last. */
interface Committed {
  readonly drawn: Drawn;
  readonly asked: Asked;
  readonly handlers: Handlers;
}

const keysOf = (items: readonly ViewerItem[]) => items.map(({ key }) => key);

/** The pages with the list of a render. */
const withList = (pages: Pages, { items, initialIndex }: Asked) =>
  changeList({ ...pages, initialIndex }, keysOf(items));

const toDraw = (taken: Taken): Drawn => taken.closing ?? taken;

/** Keeps what React has drawn until the viewer has closed. */
const startClosing = (taken: Taken, { drawn }: Committed): Taken => ({
  ...taken,
  closing: taken.closing ?? drawn,
});

/** Takes the list and the jump of a render. The jump counts in this list, so that comes first. */
function take(taken: Taken, asked: Asked): Taken {
  const { items, jump } = asked;
  // With another list or a jump, another photo would fly into the thumbnail.
  if (taken.closing) return { ...taken, jump };
  const pages = withList(taken.pages, asked);
  const isNew = jump !== null && jump !== taken.jump;
  return {
    ...taken,
    pages: isNew ? goTo(pages, jump.index, jump.animated) : pages,
    items,
    jump,
  };
}

const styleOf = ({ x, y, width, height }: Rect): ViewStyle => ({
  position: 'absolute',
  left: x,
  top: y,
  width,
  height,
});

interface PageProps {
  photo: string;
  index: number;
  item: ViewerItem;
  /** The size of the viewer, which every page has. */
  viewerSize: Size;
  gap: number;
}

function Page({ photo, index, item, viewerSize, gap }: PageProps) {
  const size = !item.fillsPage && isKnown(item.size) ? item.size : null;
  return (
    <NativePage
      photo={photo}
      index={index}
      contentWidth={size?.width ?? 0}
      contentHeight={size?.height ?? 0}
      zoomable={item.zoomable}
      fillsPage={item.fillsPage}
      contentReady={item.contentReady ?? item.fillsPage}
      announcement={item.announcement}
      style={[
        styles.page,
        { start: `${index * 100}%`, marginStart: index * gap },
      ]}
    >
      <View
        collapsable={false}
        style={size ? styleOf(fitRect(viewerSize, size)) : styles.fill}
      >
        {item.render()}
      </View>
    </NativePage>
  );
}

/** Draws again only when its photo, its place or the size of the viewer changes. */
const MemoPage = memo(Page);

/** Shows photos and custom pages side by side. Native moves them and says where it is, and React mounts the pages around that place. */
export function Viewer({
  ref,
  pages: items,
  initialIndex = 0,
  chrome,
  onIndexChange,
  onZoomSettled,
  onCloseRequest,
  onClosed,
  onLongPress,
  onLayout,
  style,
  ...props
}: ViewerProps) {
  const view = useRef<ComponentRef<typeof NativeViewer>>(null);
  const [size, setSize] = useState<Size>(() => Dimensions.get('window'));
  const [jump, setJump] = useState<Jump | null>(null);
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const [first] = useState<Taken>(() => ({
    pages: createPages(keysOf(items), initialIndex),
    items,
    jump: null,
    closing: null,
  }));
  const taken = useRef(first);
  /** The photo the app was last told, and before that the one it asked for when its photos came. */
  const told = useRef<{ index: number; key: string | undefined }>(null);

  const asked: Asked = { items, initialIndex, jump };
  const handlers: Handlers = {
    onIndexChange,
    onZoomSettled,
    onCloseRequest,
    onClosed,
    onLongPress,
  };
  // Read in the render on purpose: as state, every position would be a commit in the middle of a page turn.
  const before = taken.current;
  const next = take(before, asked);
  const drawn = toDraw(next);
  const { pages } = drawn;
  /** For the events, because React Native gives a view its new handlers while React renders, before the commit. */
  const committed = useRef<Committed>({ drawn, asked, handlers });

  /** Draws again when the pages or the list are not the ones that native has. */
  const drawIfNew = () => {
    const { mounted, revision } = toDraw(taken.current).pages;
    const last = committed.current.drawn.pages;
    const isDrawn = mounted === last.mounted && revision === last.revision;
    if (!isDrawn) drawAgain();
  };

  // Not in a layout effect, because React leaves those out while it hides the viewer.
  useInsertionEffect(() => {
    committed.current = { drawn, asked, handlers };
    if (pages.keys.length > 0) {
      told.current ??= { index: initialIndex, key: pages.keys[initialIndex] };
    }
    // React can pause a render, and native or the app can say something before it goes on.
    const isNewest = taken.current === before;
    taken.current = isNewest ? next : take(taken.current, asked);
  });

  useLayoutEffect(drawIfNew);

  useImperativeHandle(ref, () => {
    const send = (command: 'close' | 'zoomIn' | 'zoomOut' | 'resetZoom') => {
      if (view.current) Commands[command](view.current);
    };
    return {
      close: () => {
        if (!view.current) return;
        taken.current = startClosing(taken.current, committed.current);
        send('close');
      },
      goTo: (index, animated) => {
        if (!taken.current.closing) setJump({ index, animated });
      },
      zoomIn: () => send('zoomIn'),
      zoomOut: () => send('zoomOut'),
      resetZoom: () => send('resetZoom'),
      getAnimatableRef: () => view.current,
    };
  }, []);

  /** The photo of a native event in the newest list of the app, also while a close keeps an older one. */
  const find = (event: Named) => {
    const newest = withList(taken.current.pages, committed.current.asked);
    const { keys } = newest;
    if (keys.length === 0) return { index: -1, key: undefined };
    const index = indexNow(newest, event.index, event.revision);
    return { index, key: keys[index] };
  };

  /** Tells the app which photo shows, when it does not know that yet. */
  const tell = (event: Named) => {
    const { index, key } = find(event);
    const last = told.current;
    const isTold = index === last?.index && key === last.key;
    if (index < 0 || isTold) return;
    told.current = { index, key };
    committed.current.handlers.onIndexChange?.(index);
  };

  /** Tells the app that the viewer has closed. */
  const endClose = (event: Named) => {
    // Native answers every close, also one from before the app heard that the viewer has closed.
    if (!taken.current.closing) return;
    const { index } = find(event);
    // The list that came during the close counts from now on.
    const kept = { ...taken.current, closing: null };
    taken.current = take(kept, committed.current.asked);
    drawIfNew();
    committed.current.handlers.onClosed?.(index);
  };

  // React takes the native view away when it hides or unmounts the viewer, and then native never says that it has closed.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- endClose reads nothing but refs.
  useLayoutEffect(() => () => endClose(taken.current.pages.heard), []);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const isSame = width === size.width && height === size.height;
    if (!isSame) setSize({ width, height });
    onLayout?.(event);
  };

  return (
    <NativeViewer
      {...props}
      ref={view}
      style={[styles.viewer, style]}
      revision={pages.revision}
      listRevision={pages.listRevision}
      itemCount={pages.keys.length}
      focusIndex={pages.focus}
      jumpRevision={pages.jumpRevision}
      jumpAnimated={pages.jumpAnimated}
      onLayout={handleLayout}
      onPosition={({ nativeEvent }) => {
        const moved = takePosition(taken.current.pages, nativeEvent);
        taken.current = { ...taken.current, pages: moved };
        drawIfNew();
        // Native reports no index change for the photo that a list starts at.
        if (nativeEvent.settled) tell(nativeEvent);
      }}
      onIndexChange={({ nativeEvent }) => tell(nativeEvent)}
      onZoomSettled={({ nativeEvent }) => {
        const { index } = find(nativeEvent);
        const { scale } = nativeEvent;
        committed.current.handlers.onZoomSettled?.({ index, scale });
      }}
      onCloseRequest={({ nativeEvent }) => {
        taken.current = startClosing(taken.current, committed.current);
        const { index } = find(nativeEvent);
        const { reason } = nativeEvent;
        committed.current.handlers.onCloseRequest?.({ index, reason });
      }}
      onClosed={({ nativeEvent }) => endClose(nativeEvent)}
      onLongPress={({ nativeEvent }) => {
        const { index } = find(nativeEvent);
        const { x, y } = nativeEvent;
        committed.current.handlers.onLongPress?.({ index, x, y });
      }}
    >
      <NativeStrip pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {pages.mounted.map(({ key, index }) => (
          <MemoPage
            key={key}
            photo={key}
            index={index}
            item={drawn.items[index]!}
            viewerSize={size}
            gap={props.pageGap ?? PAGE_GAP}
          />
        ))}
      </NativeStrip>
      <NativeChrome pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {chrome}
      </NativeChrome>
    </NativeViewer>
  );
}

const styles = StyleSheet.create({
  viewer: {
    flex: 1,
  },
  page: {
    position: 'absolute',
    top: 0,
    width: '100%',
    height: '100%',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
});
