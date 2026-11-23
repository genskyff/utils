import { Command, InvalidArgumentError } from '@commander-js/extra-typings';
import { create, globals } from 'webgpu';

interface Options {
  seconds: number;
}

const WORKGROUP_SIZE = 256;
const WORKGROUPS = 8192;
const ACCUMULATORS = 8;
const UNROLL = 4;
// Windows resets the driver (TDR) when a single GPU job runs for about 2 seconds, so each dispatch stays short.
const TARGET_DISPATCH_MS = 20;
const BATCH_MS = 500;

const buildShader = () => {
  const names = Array.from({ length: ACCUMULATORS }, (_, i) => `a${i}`);
  const init = names
    .map((n, i) => `  var ${n} = vec4<f32>(s + ${i}.0, s + ${i}.25, s + ${i}.5, s + ${i}.75);`)
    .join('\n');
  const step = names.map((n) => `    ${n} = fma(${n}, m, c);`).join('\n');
  const body = Array.from({ length: UNROLL }, () => step).join('\n');
  return `
struct Params { iters: u32, mul: f32, add: f32, pad: u32 }
@group(0) @binding(0) var<uniform> p: Params;
@group(0) @binding(1) var<storage, read_write> data: array<f32>;

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let s = data[gid.x];
  let m = vec4<f32>(p.mul);
  let c = vec4<f32>(p.add);
${init}
  for (var k = 0u; k < p.iters; k++) {
${body}
  }
  data[gid.x] = dot(${names.join(' + ')}, vec4<f32>(1.0)) * 1e-3;
}
`;
};

const run = async (gpu: GPU, { seconds }: Options) => {
  const { GPUBufferUsage } = globals as Pick<typeof globalThis, 'GPUBufferUsage'>;
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    throw new Error('No GPU adapter found.');
  }
  console.log(`GPU: ${adapter.info.vendor} ${adapter.info.device} (${adapter.info.description})`);

  const device = await adapter.requestDevice();
  const threads = WORKGROUP_SIZE * WORKGROUPS;
  const params = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const data = device.createBuffer({ size: 4 * threads, usage: GPUBufferUsage.STORAGE });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: buildShader() }), entryPoint: 'main' },
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: params } },
      { binding: 1, resource: { buffer: data } },
    ],
  });

  const setIters = (iters: number) => {
    const view = new DataView(new ArrayBuffer(16));
    view.setUint32(0, iters, true);
    view.setFloat32(4, 0.9999, true);
    view.setFloat32(8, 0.0001, true);
    device.queue.writeBuffer(params, 0, view.buffer);
  };

  const dispatch = async (count: number) => {
    const start = performance.now();
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    for (let i = 0; i < count; i++) {
      pass.dispatchWorkgroups(WORKGROUPS);
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    return performance.now() - start;
  };

  // Calibrate the loop count to this GPU's speed so one dispatch takes about TARGET_DISPATCH_MS.
  let iters = 16;
  setIters(iters);
  await dispatch(1);
  for (;;) {
    const elapsed = await dispatch(1);
    if (elapsed >= 5) {
      iters = Math.max(1, Math.floor((iters * TARGET_DISPATCH_MS) / elapsed));
      break;
    }
    iters *= 4;
    setIters(iters);
  }
  setIters(iters);
  const batch = Math.max(1, Math.round(BATCH_MS / TARGET_DISPATCH_MS));
  const flopsPerDispatch = threads * iters * UNROLL * ACCUMULATORS * 4 * 2;
  console.log(
    seconds > 0
      ? `Running at full load for ${seconds} s, press Ctrl+C to stop early.`
      : 'Running at full load, press Ctrl+C to stop.',
  );

  const start = performance.now();
  let lastReport = start;
  let dispatched = 0;
  while (seconds <= 0 || performance.now() - start < seconds * 1000) {
    await dispatch(batch);
    dispatched += batch;
    const now = performance.now();
    if (now - lastReport >= 2000) {
      const tflops = (flopsPerDispatch * dispatched) / ((now - start) / 1000) / 1e12;
      console.log(
        `Elapsed ${((now - start) / 1000).toFixed(0).padStart(6)} s, ~${tflops.toFixed(1)} TFLOPS (FP32)`,
      );
      lastReport = now;
    }
  }
  console.log('Done.');
};

const parseNumber = (value: string) => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new InvalidArgumentError('Not a number.');
  }
  return parsed;
};

if (import.meta.main) {
  // dawn.node crashes once the object returned by create() is garbage collected, so the action closure holds it while running.
  const gpu = create([]);
  await new Command()
    .name('gpu_burn')
    .description('Keep the GPU at full compute load with a WebGPU compute shader.')
    .option('-s, --seconds <seconds>', 'Run time in seconds, 0 runs until Ctrl+C.', parseNumber, 0)
    .action((options) => run(gpu, options))
    .parseAsync();
}
