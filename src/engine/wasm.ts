/** The C ABI of the engine's WebAssembly build, see cpp/engine/wasm/Bindings.cpp. */
export interface EngineExports {
  memory: { buffer: ArrayBuffer };
  _initialize(): void;
  ipv_create(platform: number): number;
  ipv_destroy(handle: number): void;
  ipv_set_config(handle: number, key: number, value: number): void;
  ipv_set_viewport(
    handle: number,
    width: number,
    height: number,
    top: number,
    left: number,
    bottom: number,
    right: number
  ): void;
  ipv_set_rtl(handle: number, rtl: number): void;
  ipv_set_reduce_motion(handle: number, reduce: number): void;
  ipv_set_items(
    handle: number,
    count: number,
    index: number,
    replaced: number
  ): void;
  ipv_set_item_size(
    handle: number,
    index: number,
    width: number,
    height: number
  ): void;
  ipv_set_item_zoomable(handle: number, index: number, zoomable: number): void;
  ipv_scratch(handle: number): number;
  ipv_pointer(handle: number, phase: number, count: number): void;
  ipv_child_claimed(handle: number, claimed: number): void;
  ipv_open_from(
    handle: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    radius: number,
    time: number
  ): void;
  ipv_open_plain(handle: number, time: number): void;
  ipv_open_at_once(handle: number): void;
  ipv_is_open(handle: number): number;
  ipv_set_close_target(
    handle: number,
    has: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    radius: number
  ): void;
  ipv_finish_close(handle: number): void;
  ipv_command(
    handle: number,
    command: number,
    argument: number,
    time: number
  ): void;
  ipv_back(handle: number, phase: number, progress: number, time: number): void;
  ipv_wheel(
    handle: number,
    dx: number,
    dy: number,
    x: number,
    y: number,
    pinch: number,
    time: number
  ): void;
  ipv_frame(handle: number, time: number): number;
  ipv_output(handle: number): number;
  ipv_output_size(): number;
  ipv_event_size(): number;
  ipv_event_count(handle: number): number;
  ipv_event_ptr(handle: number, index: number): number;
  ipv_clear_events(handle: number): void;
  ipv_fit_info(handle: number, index: number): number;
  ipv_release_velocity(handle: number): number;
  ipv_core_set_viewport(
    handle: number,
    width: number,
    height: number,
    rtl: number
  ): void;
  ipv_core_sync_pages(
    handle: number,
    revision: number,
    listRevision: number,
    itemCount: number,
    focusIndex: number,
    jumpRevision: number,
    jumpAnimated: number,
    time: number,
    count: number
  ): void;
  ipv_core_take_position(handle: number): number;
  ipv_core_revision(handle: number): number;
  ipv_core_strip_offset(handle: number): number;
  ipv_core_frame(handle: number): number;
  ipv_core_frame_size(): number;
  ipv_core_open_from(
    handle: number,
    px: number,
    py: number,
    pw: number,
    ph: number,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
    radius: number,
    time: number
  ): void;
  ipv_core_set_close_target(
    handle: number,
    has: number,
    px: number,
    py: number,
    pw: number,
    ph: number,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
    radius: number
  ): void;
  ipv_core_set_picture(
    handle: number,
    index: number,
    width: number,
    height: number
  ): void;
  ipv_core_set_drawn(
    handle: number,
    index: number,
    width: number,
    height: number
  ): void;
  ipv_core_picture_rect(handle: number, index: number): number;
  ipv_math_spring(
    x0: number,
    v0: number,
    t: number,
    response: number,
    damping: number
  ): number;
  ipv_math_spring_amplitude(
    x0: number,
    v0: number,
    t: number,
    response: number,
    damping: number
  ): number;
  ipv_math_decay(v0: number, rate: number, t: number): number;
  ipv_math_rubber(x: number, dimension: number, constant: number): number;
}

export interface EngineModule {
  exports: EngineExports;
}

interface WebAssemblyApi {
  Module: new (bytes: Uint8Array) => object;
  Instance: new (
    module: object,
    imports: object
  ) => { exports: Record<string, unknown> };
  compile(bytes: ArrayBuffer): Promise<object>;
}

const imports = {
  env: {},
  wasi_snapshot_preview1: {
    proc_exit() {},
    fd_write: () => 0,
    fd_close: () => 0,
    fd_seek: () => 0,
  },
};

function webAssembly(): WebAssemblyApi {
  const api = (globalThis as { WebAssembly?: WebAssemblyApi }).WebAssembly;
  if (!api) {
    throw new Error(
      'The image preview engine needs WebAssembly, which this runtime does not provide.'
    );
  }
  return api;
}

function instantiate(api: WebAssemblyApi, compiled: object): EngineModule {
  const instance = new api.Instance(compiled, imports);
  const exports = instance.exports as unknown as EngineExports;
  exports._initialize();
  return { exports };
}

/** Compiles and starts the engine synchronously, for Node and tests. */
export function loadEngineModuleSync(bytes: Uint8Array): EngineModule {
  const api = webAssembly();
  return instantiate(api, new api.Module(bytes));
}

/** Compiles and starts the engine without blocking, for browsers. */
export async function loadEngineModule(
  source: ArrayBuffer
): Promise<EngineModule> {
  const api = webAssembly();
  return instantiate(api, await api.compile(source));
}

/** Struct sizes as compiled, to check them against the TypeScript layout. */
export function readEngineSizes(module: EngineModule): {
  output: number;
  event: number;
  shellFrame: number;
} {
  return {
    output: module.exports.ipv_output_size(),
    event: module.exports.ipv_event_size(),
    shellFrame: module.exports.ipv_core_frame_size(),
  };
}

/** The engine's physics functions, for tests. */
export function mathHooks(module: EngineModule) {
  const x = module.exports;
  return {
    spring: x.ipv_math_spring,
    amplitude: x.ipv_math_spring_amplitude,
    decay: x.ipv_math_decay,
    rubber: x.ipv_math_rubber,
  };
}
