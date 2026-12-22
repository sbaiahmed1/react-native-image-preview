import { makeEngine, THUMBNAIL } from './harness';
import { Command, EventType, CloseReason } from '../types';

describe('commands and wheel', () => {
  const now = (t: ReturnType<typeof makeEngine>) => t.now / 1000;

  it('pages by command and jumps without animation', () => {
    const t = makeEngine();
    t.engine.command(Command.Next, 0, now(t));
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.engine.command(Command.JumpTo, 4, now(t));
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

  it('closes on a Close command with a finger down or during the open flight', () => {
    const trigger = {
      drawn: { x: 20, y: 100, width: 120, height: 90 },
      clip: { x: 20, y: 100, width: 90, height: 90 },
      cornerRadius: 12,
    };
    const a = makeEngine();
    a.down(1, [195, 422]);
    a.engine.command(Command.Close, 0, now(a));
    a.up(1, [195, 422]);
    a.settle();
    expect(a.eventsOf(EventType.CloseRequested)).toHaveLength(1);
    const b = makeEngine();
    b.engine.openFrom(trigger, 0);
    b.advance(80);
    b.engine.command(Command.Close, 0, now(b));
    b.settle();
    expect(b.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('goes to index 70000', () => {
    const t = makeEngine({
      items: Array.from(
        { length: 80000 },
        () => [4000, 3000] as [number, number]
      ),
    });
    t.engine.command(Command.GoTo, 70000, 0);
    t.settle();
    expect(t.out().currentIndex).toBe(70000);
  });

  it('answers a command as soon as the photo looks open', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(300);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(0);
    t.engine.command(Command.Next, 0, now(t));
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('says which page a jump landed on', () => {
    const t = makeEngine();
    t.engine.command(Command.JumpTo, 3, now(t));
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 3 }),
    ]);
  });
});
