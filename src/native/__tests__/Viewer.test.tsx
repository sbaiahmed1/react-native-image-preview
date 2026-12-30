import {
  Activity,
  createRef,
  startTransition,
  StrictMode,
  use,
  useState,
  type ComponentProps,
} from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';

import NativeViewer, {
  Commands,
} from '../../specs/ImagePreviewViewerViewNativeComponent';
import type { Position } from '../../engine/types';
import { Presenter } from '../Presenter';
import { Viewer, type ViewerHandle, type ViewerItem } from '../Viewer';

/** The props of the native view from every render, also from one that React has not committed. */
const mockRendered: ComponentProps<typeof NativeViewer>[] = [];

jest.mock('../../specs/ImagePreviewViewerViewNativeComponent', () => ({
  __esModule: true,
  default: (props: ComponentProps<typeof NativeViewer>) => {
    mockRendered.push(props);
    return jest
      .requireActual<typeof import('react')>('react')
      .createElement('ImagePreviewViewerView', props);
  },
  Commands: {
    close: jest.fn(),
    zoomIn: jest.fn(),
    zoomOut: jest.fn(),
    resetZoom: jest.fn(),
  },
}));

/** The keys of the pages React has drawn, one for each time. */
const drawn: string[] = [];

/** Runs once, while React draws a page: after the viewer has rendered and before its layout effect. */
let whileDrawing: (() => void) | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  drawn.length = 0;
  mockRendered.length = 0;
  whileDrawing = undefined;
});

const photo = (key: string): ViewerItem => ({
  key,
  size: { width: 4000, height: 3000 },
  zoomable: true,
  render: () => {
    drawn.push(key);
    const run = whileDrawing;
    whileDrawing = undefined;
    run?.();
    return <Text>{key}</Text>;
  },
});

/** One photo for each letter. */
const photos = (keys: string) => [...keys].map(photo);

/** A viewer with one photo for each letter. */
const viewerOf = (
  keys: string,
  props?: Partial<ComponentProps<typeof Viewer>>
) => <Viewer testID="viewer" pages={photos(keys)} {...props} />;

const viewer = () => screen.getByTestId('viewer');

/** Not an expect with both views: when that fails in a worker, Jest cannot send them to its report. */
const isViewer = (view: unknown) => view === viewer();

const pages = () =>
  viewer().queryAll(({ type }) => type === 'ImagePreviewPageView');

const mounted = () => pages().map(({ props }) => props.photo);

/** The view that React lays out in a page. */
const contentOf = (page: TestInstance) => page.children[0] as TestInstance;

/** The text that each page shows. */
const texts = () =>
  pages().map(
    (page) => (contentOf(page).children[0] as TestInstance).children[0]
  );

/** Sends an event as native does. */
const send = (name: string, nativeEvent: object) =>
  fireEvent(viewer(), name, { nativeEvent });

/** Calls a handler of the native view that need not be the one React has committed. */
const callNative = (handler: unknown, nativeEvent: object) =>
  act(() => (handler as (event: object) => void)({ nativeEvent }));

/** Native at a photo, with nothing else on the screen. */
const at = (index: number, revision: number, settled: boolean): Position => ({
  index,
  revision,
  settled,
  firstShown: index,
  lastShown: index,
});

it('mounts the pages around the photo it starts at, each at its place in the strip', async () => {
  await render(viewerOf('abcdefghi', { initialIndex: 4, pageGap: 10 }));
  expect(viewer().props).toMatchObject({
    revision: 1,
    listRevision: 1,
    itemCount: 9,
    focusIndex: 4,
    jumpRevision: 0,
    pageGap: 10,
  });
  expect(mounted()).toEqual([...'cdefg']);
  const { index, style } = pages()[1]!.props;
  expect(index).toBe(3);
  expect(StyleSheet.flatten(style)).toMatchObject({
    start: '300%',
    marginStart: 30,
    width: '100%',
    height: '100%',
  });
});

it('puts the gap of the native viewer between the pages when the app gives none', async () => {
  await render(viewerOf('ab', { style: { opacity: 0.5 } }));
  const { style } = pages()[1]!.props;
  expect(StyleSheet.flatten(style).marginStart).toBe(20);
  const own = StyleSheet.flatten(viewer().props.style);
  expect(own).toEqual({ flex: 1, opacity: 0.5 });
});

it('tells native which pages are custom and what a screen reader says', async () => {
  const custom = { ...photo('a'), fillsPage: true, announcement: '1 of 2' };
  const list = [custom, photo('b')];
  await render(<Viewer testID="viewer" pages={list} />);
  const told = pages().map(({ props }) => [
    !!props.fillsPage,
    props.announcement,
  ]);
  expect(told).toEqual([
    [true, '1 of 2'],
    [false, undefined],
  ]);
});

it('puts the pages into a strip that fills the viewer and takes no touches itself', async () => {
  await render(viewerOf('abc'));
  const strip = viewer().children[0] as TestInstance;
  expect(strip.type).toBe('ImagePreviewStripView');
  const inStrip = strip.children as TestInstance[];
  expect(inStrip.map(({ props }) => props.photo)).toEqual([...'abc']);
  expect(strip.props).toMatchObject({
    pointerEvents: 'box-none',
    style: StyleSheet.absoluteFill,
  });
});

it('puts the chrome beside the strip, above the pages, and lets touches through beside it', async () => {
  await render(viewerOf('abc', { chrome: <Text>Close</Text> }));
  const layers = viewer().children as TestInstance[];
  expect(layers.map(({ type }) => type)).toEqual([
    'ImagePreviewStripView',
    'ImagePreviewChromeView',
  ]);
  const chrome = layers[1]!;
  expect(chrome.props).toMatchObject({
    pointerEvents: 'box-none',
    style: StyleSheet.absoluteFill,
  });
  expect(screen.getByText('Close').parent).toBe(chrome);
});

it('lays a photo out where the engine shows it, once it knows its own size', async () => {
  const onLayout = jest.fn();
  await render(viewerOf('a', { onLayout }));
  await fireEvent.layout(viewer(), { width: 390, height: 844 });
  const page = pages()[0]!;
  expect(page.props).toMatchObject({
    contentWidth: 4000,
    contentHeight: 3000,
    zoomable: true,
  });
  const { collapsable, style } = contentOf(page).props;
  expect(StyleSheet.flatten(style)).toMatchObject({
    left: 0,
    top: 275.75,
    width: 390,
    height: 292.5,
  });
  // Native reads the place of this view, so React Native must not leave it out.
  expect(collapsable).toBe(false);
  drawn.length = 0;
  await fireEvent.layout(viewer(), { width: 390, height: 844 });
  expect(drawn).toEqual([]);
  expect(onLayout).toHaveBeenCalledTimes(2);
});

it.each<[string, Partial<ViewerItem>]>([
  ['a photo of unknown size', { size: null }],
  ['a photo with a size of 0', { size: { width: 0, height: 0 } }],
  ['a custom page', { fillsPage: true }],
])('lays %s out over the page, whatever size that has', async (_, item) => {
  const list = [{ ...photo('a'), ...item }];
  await render(<Viewer testID="viewer" pages={list} />);
  const page = pages()[0]!;
  expect(page.props).toMatchObject({ contentWidth: 0, contentHeight: 0 });
  expect(StyleSheet.flatten(contentOf(page).props.style)).toEqual({
    width: '100%',
    height: '100%',
  });
});

it('counts a custom page as drawn from the start, and a photo when the app says so', async () => {
  const custom = { ...photo('b'), fillsPage: true };
  const list = [
    photo('a'),
    custom,
    { ...custom, key: 'c', contentReady: false },
    { ...photo('d'), contentReady: true },
  ];
  await render(<Viewer testID="viewer" pages={list} initialIndex={1} />);
  const ready = pages().map(({ props }) => !!props.contentReady);
  expect(ready).toEqual([false, true, false, true]);
});

it('gives two photos with the same key a page each', async () => {
  await render(viewerOf('aba'));
  expect(mounted()).toEqual(['a', 'b', 'a (2)']);
  expect(screen.getAllByText('a')).toHaveLength(2);
});

it('ends at a photo that the app adds and goes to in one handler', async () => {
  const handle = createRef<ViewerHandle>();
  function App() {
    const [list, setList] = useState(() => photos('abcde'));
    const addFirst = () => {
      setList([photo('x'), ...list]);
      handle.current!.goTo(0, true);
    };
    return (
      <Viewer
        ref={handle}
        testID="viewer"
        pages={list}
        initialIndex={3}
        chrome={<Text onPress={addFirst}>Add</Text>}
      />
    );
  }
  await render(<App />);
  await fireEvent.press(screen.getByText('Add'));
  expect(viewer().props).toMatchObject({
    revision: 3,
    listRevision: 2,
    itemCount: 6,
    focusIndex: 0,
    jumpRevision: 3,
    jumpAnimated: true,
  });
  expect(mounted()).toEqual([...'xabcde']);
});

it('takes a jump once, also when React renders twice', async () => {
  const handle = createRef<ViewerHandle>();
  await render(<StrictMode>{viewerOf('abcde', { ref: handle })}</StrictMode>);
  await act(() => handle.current!.goTo(3, false));
  const jumped = { revision: 2, jumpRevision: 2, focusIndex: 3 };
  expect(viewer().props).toMatchObject(jumped);
  await screen.rerender(
    <StrictMode>{viewerOf('abcde', { ref: handle })}</StrictMode>
  );
  expect(viewer().props).toMatchObject(jumped);
});

it('draws nothing for a page turn until it lands, and then only the new page', async () => {
  await render(viewerOf('abcdefghi', { initialIndex: 4 }));
  drawn.length = 0;
  const renders = mockRendered.length;
  await send('position', at(5, 1, false));
  expect(mockRendered.length).toBe(renders);
  await send('position', at(5, 1, true));
  expect(mounted()).toEqual([...'defgh']);
  expect(drawn).toEqual(['h']);
  expect(viewer().props).toMatchObject({ revision: 1, focusIndex: 4 });
});

it('tells the app the number in the newest list, and no photo twice', async () => {
  const onIndexChange = jest.fn();
  const props = { initialIndex: 2, onIndexChange };
  await render(viewerOf('abcde', props));
  await screen.rerender(viewerOf('xyzabcde', props));
  await send('indexChange', { index: 3, revision: 1 });
  expect(onIndexChange.mock.calls).toEqual([[6]]);
  await send('indexChange', { index: 6, revision: 2 });
  expect(onIndexChange).toHaveBeenCalledTimes(1);
  // The same photo gets another number, and then another photo gets its number.
  await screen.rerender(viewerOf('wxyzabcde', props));
  await send('indexChange', { index: 7, revision: 3 });
  await screen.rerender(viewerOf('wxyzabce', props));
  await send('indexChange', { index: 7, revision: 4 });
  expect(onIndexChange.mock.calls).toEqual([[6], [7], [7]]);
});

it('tells the app no number while there are no photos', async () => {
  const onIndexChange = jest.fn();
  await render(viewerOf('ab', { initialIndex: 1, onIndexChange }));
  await screen.rerender(viewerOf('', { onIndexChange }));
  await send('indexChange', { index: 0, revision: 2 });
  expect(onIndexChange).not.toHaveBeenCalled();
});

it.each<[string, number, number, number[][]]>([
  ['nothing when it starts at the photo the app asked for', 1, 1, []],
  ['where it starts when the app asked for one past the end', 9, 2, [[2]]],
])('tells the app %s', async (_, initialIndex, index, calls) => {
  const onIndexChange = jest.fn();
  await render(viewerOf('abc', { initialIndex, onIndexChange }));
  await send('position', at(index, 1, false));
  expect(onIndexChange).not.toHaveBeenCalled();
  await send('position', at(index, 1, true));
  expect(onIndexChange.mock.calls).toEqual(calls);
});

it('tells the app once where it starts again after a list without photos', async () => {
  const onIndexChange = jest.fn();
  const props = { initialIndex: 3, onIndexChange };
  await render(viewerOf('abcde', props));
  await send('indexChange', { index: 4, revision: 1 });
  await screen.rerender(viewerOf('', props));
  await screen.rerender(viewerOf('abcde', props));
  // This one is from the list without photos, and native reports none for the list after it.
  await send('indexChange', { index: 0, revision: 2 });
  await send('position', at(3, 3, true));
  expect(onIndexChange.mock.calls).toEqual([[4], [3]]);
});

it('starts at the photo the app wants when the photos come, and tells it nothing', async () => {
  const onIndexChange = jest.fn();
  await render(viewerOf('', { initialIndex: -1, onIndexChange }));
  await screen.rerender(viewerOf('abcde', { initialIndex: 3, onIndexChange }));
  expect(viewer().props.focusIndex).toBe(3);
  await send('position', at(3, 2, true));
  expect(onIndexChange).not.toHaveBeenCalled();
});

it('gives the app the number of a photo with every event that has one', async () => {
  const onZoomSettled = jest.fn();
  const onLongPress = jest.fn();
  const props = { onZoomSettled, onLongPress };
  await render(viewerOf('abc', props));
  await screen.rerender(viewerOf('xabc', props));
  await send('zoomSettled', { index: 1, revision: 1, scale: 2 });
  expect(onZoomSettled).toHaveBeenCalledWith({ index: 2, scale: 2 });
  await send('longPress', { index: 1, revision: 1, x: 5, y: 6 });
  expect(onLongPress).toHaveBeenCalledWith({ index: 2, x: 5, y: 6 });
});

it.each<[string, (handle: ViewerHandle) => Promise<unknown>]>([
  ['the app closes it', (handle) => act(() => handle.close())],
  [
    'a person closes it',
    () => send('closeRequest', { index: 1, revision: 1, reason: 'swipe' }),
  ],
])('keeps its photos from when %s until it has closed', async (_, close) => {
  const handle = createRef<ViewerHandle>();
  const props = { ref: handle, initialIndex: 1 };
  await render(viewerOf('abc', props));
  await close(handle.current!);
  await screen.rerender(viewerOf('ac', props));
  const renders = mockRendered.length;
  await act(() => handle.current!.goTo(0, false));
  expect(mockRendered.length).toBe(renders);
  expect(viewer().props).toMatchObject({
    revision: 1,
    itemCount: 3,
    focusIndex: 1,
  });
  expect(mounted()).toEqual([...'abc']);
  await send('closed', { index: 1, revision: 1 });
  expect(viewer().props).toMatchObject({
    revision: 2,
    itemCount: 2,
    jumpRevision: 0,
  });
  expect(mounted()).toEqual([...'ac']);
});

it('closes at a photo that the app deletes in the same handler', async () => {
  const handle = createRef<ViewerHandle>();
  function App() {
    const [list, setList] = useState(() => photos('abc'));
    const deleteAndClose = () => {
      setList(list.filter(({ key }) => key !== 'b'));
      handle.current!.close();
    };
    return (
      <Viewer
        ref={handle}
        testID="viewer"
        pages={list}
        initialIndex={1}
        chrome={<Text onPress={deleteAndClose}>Delete</Text>}
      />
    );
  }
  await render(<App />);
  await fireEvent.press(screen.getByText('Delete'));
  expect(Commands.close).toHaveBeenCalledTimes(1);
  expect(isViewer(jest.mocked(Commands.close).mock.lastCall![0])).toBe(true);
  expect(viewer().props).toMatchObject({ revision: 1, itemCount: 3 });
  expect(mounted()).toEqual([...'abc']);
});

it('closes at no photo when the app has deleted the only one', async () => {
  const onCloseRequest = jest.fn();
  const onClosed = jest.fn();
  const props = { onCloseRequest, onClosed };
  await render(viewerOf('a', props));
  await screen.rerender(viewerOf('', props));
  await send('closeRequest', { index: 0, revision: 1, reason: 'command' });
  expect(onCloseRequest).toHaveBeenCalledWith({ index: -1, reason: 'command' });
  await send('closed', { index: 0, revision: 1 });
  expect(onClosed).toHaveBeenCalledWith(-1);
});

it('tells the app once for each close, also when native answers one that came too late', async () => {
  const handle = createRef<ViewerHandle>();
  const onClosed = jest.fn();
  await render(viewerOf('abc', { ref: handle, onClosed }));
  const closed = { index: 0, revision: 1 };
  await act(() => handle.current!.close());
  await send('closed', closed);
  await send('closed', closed);
  expect(onClosed).toHaveBeenCalledTimes(1);
  await act(() => handle.current!.close());
  await send('closed', closed);
  expect(onClosed).toHaveBeenCalledTimes(2);
});

it('drops a jump that has not been drawn when it closes', async () => {
  const handle = createRef<ViewerHandle>();
  await render(viewerOf('abc', { ref: handle }));
  await act(() => {
    handle.current!.goTo(2, false);
    handle.current!.close();
  });
  expect(viewer().props).toMatchObject({ revision: 1, focusIndex: 0 });
  await send('closed', { index: 0, revision: 1 });
  expect(viewer().props).toMatchObject({ revision: 1, jumpRevision: 0 });
});

it('tells the app the number in its own list while it closes with the one before', async () => {
  const handle = createRef<ViewerHandle>();
  const onCloseRequest = jest.fn();
  const onClosed = jest.fn();
  const props = { ref: handle, onCloseRequest, onClosed };
  await render(viewerOf('abc', props));
  await act(() => handle.current!.close());
  await screen.rerender(viewerOf('xyabc', props));
  const event = { index: 1, revision: 1, reason: 'command' };
  await send('closeRequest', event);
  expect(onCloseRequest).toHaveBeenCalledWith({ index: 3, reason: 'command' });
  await send('closed', { index: 1, revision: 1 });
  expect(onClosed).toHaveBeenCalledWith(3);
});

it('draws nothing during a close, and the pages around the last photo after it', async () => {
  const handle = createRef<ViewerHandle>();
  await render(viewerOf('abcdefghi', { ref: handle, initialIndex: 4 }));
  await send('position', at(5, 1, false));
  await act(() => handle.current!.close());
  const renders = mockRendered.length;
  await send('position', at(5, 1, true));
  expect(mockRendered.length).toBe(renders);
  await send('closed', { index: 5, revision: 1 });
  expect(mounted()).toEqual([...'defgh']);
});

it.each<[string, (close: () => void) => Promise<unknown>]>([
  [
    'lands after it',
    async (close) => {
      await act(close);
      await send('position', at(5, 1, true));
    },
  ],
  [
    'lands right before it',
    (close) =>
      act(() => {
        viewer().props.onPosition({ nativeEvent: at(5, 1, true) });
        close();
      }),
  ],
])(
  'mounts the same pages while it closes and the app draws, when a page turn %s',
  async (_, land) => {
    const handle = createRef<ViewerHandle>();
    const props = { ref: handle, initialIndex: 4 };
    await render(viewerOf('abcdefghi', props));
    await land(() => handle.current!.close());
    expect(mounted()).toEqual([...'cdefg']);
    await screen.rerender(viewerOf('abcdefghi', props));
    expect(mounted()).toEqual([...'cdefg']);
    await send('closed', { index: 5, revision: 1 });
    expect(mounted()).toEqual([...'defgh']);
  }
);

it.each([
  ['a shorter one', 'ab'],
  ['one with photos added before', 'xyzabcde'],
])(
  'shows its photos to the end when it closes again before React draws the next list, %s',
  async (_, keys) => {
    const handle = createRef<ViewerHandle>();
    const props = { ref: handle, initialIndex: 3 };
    await render(viewerOf('abcde', props));
    await act(() => handle.current!.close());
    await screen.rerender(viewerOf(keys, props));
    const closed = { index: 3, revision: 1 };
    await act(() => {
      viewer().props.onClosed({ nativeEvent: closed });
      handle.current!.close();
    });
    expect(mounted()).toEqual([...'bcde']);
    expect(texts()).toEqual([...'bcde']);
    await send('closed', closed);
    expect(viewer().props.itemCount).toBe(keys.length);
    expect(texts()).toEqual(mounted());
  }
);

it('keeps count of the lists while React hides it', async () => {
  const onIndexChange = jest.fn();
  const show = (mode: 'visible' | 'hidden', keys: string) => (
    <Activity mode={mode}>{viewerOf(keys, { onIndexChange })}</Activity>
  );
  await render(show('visible', 'abcde'));
  await screen.rerender(show('hidden', 'abcde'));
  await screen.rerender(show('hidden', 'xyabcde'));
  await screen.rerender(show('hidden', 'xyzabcde'));
  const { revision, itemCount, onIndexChange: tell } = mockRendered.at(-1)!;
  expect({ revision, itemCount }).toEqual({ revision: 3, itemCount: 8 });
  await callNative(tell, { index: 7, revision: 3 });
  expect(onIndexChange.mock.calls).toEqual([[7]]);
});

it.each<[string, (handle: ViewerHandle) => Promise<unknown>]>([
  ['the app closes it', (handle) => act(() => handle.close())],
  [
    'a person closes it',
    () => send('closeRequest', { index: 3, revision: 1, reason: 'swipe' }),
  ],
])(
  'has closed when React hides it while %s, and goes on when it is back',
  async (_, close) => {
    const handle = createRef<ViewerHandle>();
    const onClosed = jest.fn();
    const props = { ref: handle, onClosed, initialIndex: 2 };
    const show = (mode: 'visible' | 'hidden', keys: string) => (
      <Activity mode={mode}>{viewerOf(keys, props)}</Activity>
    );
    await render(show('visible', 'abcde'));
    await send('position', at(3, 1, true));
    await close(handle.current!);
    const { onClosed: late } = mockRendered.at(-1)!;
    await screen.rerender(show('hidden', 'xyzabcde'));
    // The number in the last list that showed.
    expect(onClosed.mock.calls).toEqual([[3]]);
    await callNative(late, { index: 3, revision: 1 });
    await screen.rerender(show('visible', 'xyzabcde'));
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(viewer().props).toMatchObject({ revision: 2, itemCount: 8 });
    await act(() => handle.current!.goTo(1, false));
    expect(viewer().props).toMatchObject({ revision: 3, focusIndex: 1 });
  }
);

it('has closed when the app takes it away in the middle of a close', async () => {
  const onClosed = jest.fn();
  const App = ({ visible }: { visible: boolean }) => (
    <Text>{visible && viewerOf('abc', { initialIndex: 1, onClosed })}</Text>
  );
  await render(<App visible />);
  await send('closeRequest', { index: 1, revision: 1, reason: 'swipe' });
  await screen.rerender(<App visible={false} />);
  expect(onClosed.mock.calls).toEqual([[1]]);
});

it('says nothing about a close when React hides an open viewer, renders twice or takes it away', async () => {
  const onClosed = jest.fn();
  const show = (mode: 'visible' | 'hidden') => (
    <StrictMode>
      <Activity mode={mode}>{viewerOf('abc', { onClosed })}</Activity>
    </StrictMode>
  );
  await render(show('visible'));
  await screen.rerender(show('hidden'));
  await screen.rerender(show('visible'));
  await screen.unmount();
  expect(onClosed).not.toHaveBeenCalled();
});

it('keeps where native says it is while React draws another list', async () => {
  await render(viewerOf('abcdefghi', { initialIndex: 2 }));
  whileDrawing = () => {
    viewer().props.onPosition({ nativeEvent: at(3, 1, false) });
  };
  await screen.rerender(viewerOf('abcdefghij'));
  expect(mounted()).toEqual([...'abcdef']);
  // The photo that native went to leaves the list, so the one after it comes next.
  await screen.rerender(viewerOf('abcefghij'));
  expect(viewer().props.focusIndex).toBe(3);
});

it.each([
  ['without the current photo', 'acdefg', 6],
  ['with one more photo far away', 'abcdefgh', 8],
])(
  'keeps its photos when it closes while React draws a list %s',
  async (_, keys, count) => {
    const handle = createRef<ViewerHandle>();
    const props = { ref: handle, initialIndex: 1 };
    await render(viewerOf('abcdefg', props));
    whileDrawing = () => handle.current!.close();
    await screen.rerender(viewerOf(keys, props));
    expect(viewer().props).toMatchObject({ revision: 1, itemCount: 7 });
    expect(mounted()).toEqual([...'abcd']);
    await send('closed', { index: 1, revision: 1 });
    expect(viewer().props).toMatchObject({ revision: 2, itemCount: count });
  }
);

/** A viewer with the photos a to e whose app adds one that React has to wait for. Each call says how many photos the render of its handler has. */
async function renderWaiting() {
  let load!: (text: string) => void;
  const loading = new Promise<string>((resolve) => {
    load = resolve;
  });
  const Loading = () => <Text>{use(loading)}</Text>;
  const slow = { ...photo('x'), render: () => <Loading /> };
  const calls: [count: number, name: string, value: unknown][] = [];
  function App() {
    const [list, setList] = useState(() => photos('abcde'));
    // The slow photo stays beside the current one, so React needs its page all the time.
    const add = () =>
      startTransition(() => setList(list.toSpliced(2, 0, slow)));
    const log = (name: string) => (value: unknown) => {
      calls.push([list.length, name, value]);
    };
    return (
      <Viewer
        testID="viewer"
        pages={list}
        initialIndex={1}
        onIndexChange={log('index')}
        onZoomSettled={log('zoom')}
        onLongPress={log('press')}
        onCloseRequest={log('request')}
        onClosed={log('closed')}
        chrome={<Text onPress={add}>Add</Text>}
      />
    );
  }
  await render(<App />);
  await fireEvent.press(screen.getByText('Add'));
  return { calls, load: () => act(() => load('x')) };
}

it('counts in the list that shows while React waits with another one', async () => {
  const { calls, load } = await renderWaiting();
  await send('position', at(2, 1, true));
  await send('indexChange', { index: 2, revision: 1 });
  expect(viewer().props).toMatchObject({ revision: 1, itemCount: 5 });
  expect(calls).toEqual([[5, 'index', 2]]);
  await load();
  expect(viewer().props).toMatchObject({
    revision: 2,
    itemCount: 6,
    focusIndex: 3,
  });
  expect(mounted()).toEqual([...'abxcde']);
});

it('keeps to the list and the app that show when native calls the handlers of a render that waits', async () => {
  const { calls } = await renderWaiting();
  // React Native gives a view its new handlers while React renders, before the commit.
  const waiting = mockRendered.at(-1)!;
  expect(waiting.itemCount).toBe(6);
  expect(viewer().props.itemCount).toBe(5);
  const renders = mockRendered.length;
  const place = { index: 2, revision: 1 };
  await callNative(waiting.onPosition, at(2, 1, false));
  await callNative(waiting.onIndexChange, place);
  await callNative(waiting.onZoomSettled, { ...place, scale: 2 });
  await callNative(waiting.onLongPress, { ...place, x: 5, y: 6 });
  await callNative(waiting.onCloseRequest, { ...place, reason: 'swipe' });
  await callNative(waiting.onClosed, place);
  expect(calls).toEqual([
    [5, 'index', 2],
    [5, 'zoom', { index: 2, scale: 2 }],
    [5, 'press', { index: 2, x: 5, y: 6 }],
    [5, 'request', { index: 2, reason: 'swipe' }],
    [5, 'closed', 2],
  ]);
  expect(mockRendered.length).toBe(renders);
  expect(viewer().props).toMatchObject({ revision: 1, itemCount: 5 });
});

it('sends the zoom commands to the native view', async () => {
  const handle = createRef<ViewerHandle>();
  await render(viewerOf('a', { ref: handle }));
  for (const name of ['zoomIn', 'zoomOut', 'resetZoom'] as const) {
    handle.current![name]();
    const [view] = jest.mocked(Commands[name]).mock.lastCall!;
    expect(isViewer(view)).toBe(true);
  }
});

it('gives Reanimated the native view, for the events a worklet listens to', async () => {
  const handle = createRef<ViewerHandle>();
  await render(viewerOf('a', { ref: handle }));
  expect(isViewer(handle.current!.getAnimatableRef())).toBe(true);
});

it('starts at the photo that was tapped each time the presenter shows it', async () => {
  const show = (visible: boolean, initialIndex: number) => (
    <Presenter visible={visible}>{viewerOf('abc', { initialIndex })}</Presenter>
  );
  await render(show(true, 2));
  expect(viewer().props.focusIndex).toBe(2);
  await screen.rerender(show(false, 2));
  expect(screen.queryByTestId('viewer')).toBeNull();
  await screen.rerender(show(true, 1));
  expect(viewer().props.focusIndex).toBe(1);
});
