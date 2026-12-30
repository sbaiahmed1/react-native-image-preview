import {
  startTransition,
  StrictMode,
  use,
  useLayoutEffect,
  useState,
  type ComponentProps,
} from 'react';
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

import NativePresenter from '../../specs/ImagePreviewPresenterViewNativeComponent';
import { Presenter } from '../Presenter';

/** What native gets, once for every commit. */
const mockCommits: [
  visible: boolean | undefined,
  request: number | undefined,
][] = [];

/** The props from every render, also from one that React has not committed. */
const mockRendered: ComponentProps<typeof NativePresenter>[] = [];

jest.mock('../../specs/ImagePreviewPresenterViewNativeComponent', () => ({
  __esModule: true,
  default: function MockPresenter(
    props: ComponentProps<typeof NativePresenter>
  ) {
    const { useLayoutEffect: useCommit, createElement } =
      jest.requireActual<typeof import('react')>('react');
    mockRendered.push(props);
    useCommit(() => {
      mockCommits.push([props.visible, props.request]);
    });
    return createElement('ImagePreviewPresenterView', props);
  },
}));

/** One entry for every time the content is mounted or unmounted. */
const life: string[] = [];

beforeEach(() => {
  mockCommits.length = 0;
  mockRendered.length = 0;
  life.length = 0;
});

function Content() {
  useLayoutEffect(() => {
    life.push('mounted');
    return () => {
      life.push('unmounted');
    };
  }, []);
  return <Text>content</Text>;
}

const presenter = (visible: boolean) => (
  <Presenter visible={visible}>
    <Content />
  </Presenter>
);

it('asks for nothing while it is not visible', async () => {
  await render(presenter(false));
  expect(mockCommits).toEqual([[false, 0]]);
  expect(screen.queryByText('content')).toBeNull();
});

it('gives every request the next number, in the commit that makes it visible', async () => {
  await render(presenter(false));
  await screen.rerender(presenter(true));
  await screen.rerender(presenter(false));
  await screen.rerender(presenter(true));
  await screen.rerender(presenter(false));
  expect(mockCommits).toEqual([
    [false, 0],
    [true, 1],
    [false, 1],
    [true, 2],
    [false, 2],
  ]);
});

it('counts a presenter that is visible from the start as the first request', async () => {
  await render(presenter(true));
  expect(mockCommits).toEqual([[true, 1]]);
});

it('keeps the number while it stays visible', async () => {
  await render(presenter(true));
  await screen.rerender(presenter(true));
  await screen.rerender(presenter(true));
  expect(mockCommits).toEqual([
    [true, 1],
    [true, 1],
    [true, 1],
  ]);
});

it('counts once in strict mode, which renders twice', async () => {
  await render(<StrictMode>{presenter(false)}</StrictMode>);
  await screen.rerender(<StrictMode>{presenter(true)}</StrictMode>);
  expect(mockCommits.at(-1)).toEqual([true, 1]);
});

/** An app whose next change can wait for something that never comes. */
async function renderWaiting(start: boolean, log?: (line: string) => void) {
  const never = new Promise<void>(() => {});
  let set!: (visible: boolean, waits: boolean) => void;
  function App() {
    const [{ visible, waits }, change] = useState({
      visible: start,
      waits: false,
    });
    set = (nextVisible, nextWaits) =>
      change({ visible: nextVisible, waits: nextWaits });
    return (
      <>
        <Presenter
          visible={visible}
          onShow={() => log?.(`show, visible ${visible}`)}
          onHidden={() => log?.(`hidden, visible ${visible}`)}
        >
          <Content />
        </Presenter>
        {waits && <Waits />}
      </>
    );
  }
  function Waits() {
    use(never);
    return null;
  }
  await render(<App />);
  return (visible: boolean, waits: boolean) =>
    act(async () => startTransition(() => set(visible, waits)));
}

it('does not count a render that React throws away', async () => {
  const change = await renderWaiting(false);
  // This render never finishes, so its number is free for the next one.
  await change(true, true);
  expect(mockCommits.at(-1)).toEqual([false, 0]);
  await change(true, false);
  expect(mockCommits.at(-1)).toEqual([true, 1]);
});

it('mounts new content for every request', async () => {
  await render(presenter(true));
  await screen.rerender(presenter(false));
  await screen.rerender(presenter(true));
  expect(life).toEqual(['mounted', 'unmounted', 'mounted']);
});

describe('the events', () => {
  const app = { onShow: jest.fn(), onHidden: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const withApp = (visible: boolean) => (
    <Presenter visible={visible} {...app} />
  );

  /** Calls a handler as native does, with the props of a render. */
  const send = (
    name: 'onShow' | 'onHidden',
    request: number,
    props = mockRendered.at(-1)!
  ) =>
    act(() =>
      // The rest of a native event does not matter here.
      props[name]?.({ nativeEvent: { request } } as never)
    );

  it('reach the app without the number', async () => {
    await render(withApp(true));
    await send('onShow', 1);
    expect(app.onShow.mock.calls).toEqual([[]]);
    await screen.rerender(withApp(false));
    await send('onHidden', 1);
    expect(app.onHidden.mock.calls).toEqual([[]]);
  });

  it('reach the app once for a request, also when a hidden screen gets a new native view', async () => {
    await render(withApp(true));
    await send('onShow', 1);
    await send('onShow', 1);
    expect(app.onShow).toHaveBeenCalledTimes(1);
    await screen.rerender(withApp(false));
    await send('onHidden', 1);
    // A new native view does not know that this request has ended long ago.
    await send('onHidden', 1);
    expect(app.onHidden).toHaveBeenCalledTimes(1);
    await screen.rerender(withApp(true));
    await send('onShow', 2);
    await screen.rerender(withApp(false));
    await send('onHidden', 2);
    expect(app.onShow).toHaveBeenCalledTimes(2);
    expect(app.onHidden).toHaveBeenCalledTimes(2);
  });

  it('leave out the late end of a request that is not the newest', async () => {
    await render(withApp(true));
    await screen.rerender(withApp(false));
    await screen.rerender(withApp(true));
    await send('onShow', 1);
    await send('onHidden', 1);
    expect(app.onShow).not.toHaveBeenCalled();
    expect(app.onHidden).not.toHaveBeenCalled();
    await send('onShow', 2);
    await send('onHidden', 2);
    expect(app.onShow).toHaveBeenCalledTimes(1);
    expect(app.onHidden).toHaveBeenCalledTimes(1);
  });

  it('tell the end of a request that was over before native mounted it', async () => {
    await render(withApp(false));
    await screen.rerender(withApp(true));
    await screen.rerender(withApp(false));
    // Native has only seen the last commit, which has the number of the request.
    expect(mockCommits.at(-1)).toEqual([false, 1]);
    await send('onHidden', 1);
    expect(app.onHidden).toHaveBeenCalledTimes(1);
  });

  it('count in the request that shows while React waits with another one', async () => {
    const log: string[] = [];
    const change = await renderWaiting(true, (line) => log.push(line));
    await change(false, false);
    const shown = mockRendered.at(-1)!;
    await change(true, true);
    // React Native gives a view its new handlers while React renders, before the commit.
    const waiting = mockRendered.at(-1)!;
    expect(waiting).not.toBe(shown);
    expect(waiting.request).toBe(2);
    expect(mockCommits.at(-1)).toEqual([false, 1]);
    await send('onHidden', 1, waiting);
    expect(log).toEqual(['hidden, visible false']);
  });

  it('go to the handlers of the last commit', async () => {
    await render(withApp(true));
    const first = mockRendered.at(-1)!;
    const later = { onShow: jest.fn(), onHidden: jest.fn() };
    await screen.rerender(<Presenter visible {...later} />);
    await send('onShow', 1, first);
    expect(app.onShow).not.toHaveBeenCalled();
    expect(later.onShow).toHaveBeenCalledTimes(1);
  });
});
