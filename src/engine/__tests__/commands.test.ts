import { makeEngine } from './harness';
import {
  Command,
  EventType,
  CloseReason,
  GO_TO_WITHOUT_ANIMATION,
} from '../types';

describe('commands and wheel', () => {
  const now = (t: ReturnType<typeof makeEngine>) => t.now / 1000;

  it('pages by command and jumps without animation', () => {
    const t = makeEngine();
    t.engine.command(Command.Next, 0, now(t));
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.engine.command(Command.GoTo, 4 + GO_TO_WITHOUT_ANIMATION, now(t));
    t.frame();
    expect(t.out().pagerPosition).toBe(4);
    t.engine.command(Command.Next, 0, now(t));
    t.settle();
    expect(t.out().currentIndex).toBe(4);
  });

  it('zooms in steps and resets', () => {
    const t = makeEngine();
    t.engine.command(Command.ZoomIn, 0, now(t));
    t.settle();
    expect(t.page().scale).toBeCloseTo(1.5, 3);
    t.engine.command(Command.ResetZoom, 0, now(t));
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('closes by command', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, now(t));
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)[0]?.reason).toBe(
      CloseReason.Command
    );
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('zooms and pans with a wheel', () => {
    const t = makeEngine();
    t.engine.wheel(0, -100, 195, 422, true, now(t));
    t.frame();
    expect(t.page().scale).toBeCloseTo(Math.E, 2);
    const x = t.page().translateX;
    t.engine.wheel(30, 0, 195, 422, false, now(t));
    t.frame();
    expect(t.page().translateX).toBeCloseTo(x - 30, 1);
  });
});
