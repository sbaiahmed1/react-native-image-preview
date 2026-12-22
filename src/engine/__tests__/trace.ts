import { EVENT_SIZE, OUTPUT_SIZE } from '../types';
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

/** Calls that change nothing. Every other call is traced, so a new one is never left out. */
const READS: CallName[] = [
  'ipv_scratch',
  'ipv_output',
  'ipv_output_size',
  'ipv_event_size',
  'ipv_event_count',
  'ipv_event_ptr',
  'ipv_fit_info',
  'ipv_release_velocity',
  'ipv_math_spring',
  'ipv_math_spring_amplitude',
  'ipv_math_decay',
  'ipv_math_rubber',
];

/** The words of the C++ structs that are int32. All others are floats. */
const OUTPUT_INTS = [1, 2, 3, 7, 11, 19, 26, 27];
const EVENT_INTS = [0, 1, 2];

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

/** What the line of a call says. A pointer call only takes the count of its samples, which are in the scratch memory. */
function argumentsOf(
  x: EngineExports,
  name: CallName,
  handle: number,
  args: number[]
): number[] {
  if (name !== 'ipv_pointer') return args;
  const [phase, count] = args as [number, number];
  const scratch = x.ipv_scratch(handle);
  return [phase, ...new Float64Array(x.memory.buffer, scratch, count * 4)];
}

/** Writes "<engine> <call> <arguments>" for each call that changes an engine, then "<engine> = <output>" when the output changed and "<engine> ! <event>" for each new event. cpp/engine/replay/main.cpp reads these lines. */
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
