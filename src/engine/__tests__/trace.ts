import { EVENT_SIZE, OUTPUT_SIZE, SHELL_FRAME_SIZE } from '../types';
import type { EngineExports, EngineModule } from '../wasm';

type CallName = Exclude<keyof EngineExports, 'memory' | '_initialize'>;
type Call = (handle: number, ...args: number[]) => number;

interface TracedEngine {
  id: number;
  /** The output as last written. */
  output: string;
  /** How many events of the queue are written. */
  events: number;
}

/** Calls that are not traced, because they change nothing. Every other call is, so a new one is never left out. */
const READS: CallName[] = [
  'ipv_scratch',
  'ipv_output',
  'ipv_output_size',
  'ipv_event_size',
  'ipv_event_count',
  'ipv_event_ptr',
  'ipv_is_open',
  'ipv_fit_info',
  'ipv_release_velocity',
  'ipv_core_frame_size',
  'ipv_core_revision',
  'ipv_core_strip_offset',
  'ipv_core_picture_rect',
  'ipv_math_spring',
  'ipv_math_spring_amplitude',
  'ipv_math_decay',
  'ipv_math_rubber',
];

/** The words of the C++ structs that are int32. All others are floats. */
const OUTPUT_INTS = [1, 2, 3, 7, 11, 19, 26, 27];
const EVENT_INTS = [0, 1, 2];
const SHELL_FRAME_INTS = [0, 1, 2, 13, 14, 25, 26, 37, 47, 48, 49];

/** Calls that return a struct: the sign of the line it gets, its size, and its words that are int32. */
const RETURNED: Partial<
  Record<CallName, { sign: string; size: number; ints: number[] }>
> = {
  ipv_core_frame: {
    sign: '#',
    size: SHELL_FRAME_SIZE,
    ints: SHELL_FRAME_INTS,
  },
  ipv_core_take_position: { sign: '@', size: 24, ints: [0, 1, 2, 3, 4, 5] },
};

/** Calls whose last argument only counts what is in the scratch memory, with how many numbers one of them has. */
const SCRATCH_NUMBERS: Partial<Record<CallName, number>> = {
  ipv_pointer: 4,
  ipv_core_sync_pages: 10,
};

/** JavaScript's own number text, which reads back as the same double. Only -0 would lose its sign. */
function exact(value: number): string {
  return Object.is(value, -0) ? '-0' : String(value);
}

/** A C++ struct as text. 9 digits are enough to read a float back. */
function structText(
  { memory }: EngineExports,
  pointer: number,
  size: number,
  ints: number[]
): string {
  const n = new Int32Array(memory.buffer, pointer, size / 4);
  const f = new Float32Array(memory.buffer, pointer, size / 4);
  return Array.from(n, (int, i) =>
    ints.includes(i) ? int : Number(f[i]!.toPrecision(9))
  ).join(' ');
}

/** What the line of a call says. What it takes from the scratch memory stands in place of the count. */
function argumentsOf(
  x: EngineExports,
  name: CallName,
  handle: number,
  args: number[]
): number[] {
  const numbers = SCRATCH_NUMBERS[name];
  if (numbers === undefined) return args;
  const length = args.at(-1)! * numbers;
  const scratch = x.ipv_scratch(handle);
  return [
    ...args.slice(0, -1),
    ...new Float64Array(x.memory.buffer, scratch, length),
  ];
}

/** Writes "<engine> <call> <arguments>" for each call that changes an engine, then "<engine> = <output>" when the output changed and "<engine> ! <event>" for each new event. A read of the shell frame is a call too, with "<engine> # <frame>" after it every time, and so is the question for the position, with "<engine> @ <whether it is new> <position>". cpp/engine/replay/main.cpp reads these lines. */
export function traced(
  module: EngineModule,
  write: (line: string) => void
): EngineModule {
  const x = module.exports;
  const engines = new Map<number, TracedEngine>();
  let created = 0;

  const writeChanges = (handle: number, engine: TracedEngine) => {
    const pointer = x.ipv_output(handle);
    const output = structText(x, pointer, OUTPUT_SIZE, OUTPUT_INTS);
    if (output !== engine.output) write(`${engine.id} = ${output}`);
    engine.output = output;
    const count = x.ipv_event_count(handle);
    for (let i = engine.events; i < count; i++) {
      const event = x.ipv_event_ptr(handle, i);
      write(`${engine.id} ! ${structText(x, event, EVENT_SIZE, EVENT_INTS)}`);
    }
    engine.events = count;
  };

  const trace = (name: CallName): Call => {
    const call = x[name] as Call;
    return (handle, ...args) => {
      const engine = engines.get(handle)!;
      const words = argumentsOf(x, name, handle, args).map(exact);
      write([engine.id, name.replace('ipv_', ''), ...words].join(' '));
      const result = call(handle, ...args);
      writeChanges(handle, engine);
      const returned = RETURNED[name];
      if (returned) {
        const { sign, size, ints } = returned;
        write(`${engine.id} ${sign} ${structText(x, result, size, ints)}`);
      }
      return result;
    };
  };

  const calls = (Object.keys(x) as CallName[]).filter(
    (name) => name.startsWith('ipv_') && !READS.includes(name)
  );
  return {
    exports: {
      ...x,
      ...Object.fromEntries(calls.map((name) => [name, trace(name)])),
      ipv_create(platform) {
        const engine = { id: ++created, output: '', events: 0 };
        write(`${engine.id} create ${platform}`);
        const handle = x.ipv_create(platform);
        engines.set(handle, engine);
        writeChanges(handle, engine);
        return handle;
      },
      ipv_destroy(handle) {
        write(`${engines.get(handle)!.id} destroy`);
        engines.delete(handle);
        x.ipv_destroy(handle);
      },
    },
  };
}
