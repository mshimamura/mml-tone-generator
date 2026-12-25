// AudioWorklet processor driving the ymfm YM2608 (OPNA) core compiled to
// WebAssembly (public/ym2608.wasm.b64, BSD-3-Clause; sources in native/ymfm/).
// The compiled WebAssembly.Module is passed via processorOptions from the
// main thread (worklets cannot fetch). Register writes are computed on the
// main thread (src/core/ym2608.ts); this processor only applies them and
// renders. Loaded relative to the page base (GitHub Pages subpath safe).
class YmfmProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.ready = false;
    this.gain = 2.2;
    try {
      const wasi = {
        fd_close: () => 0,
        fd_seek: () => 0,
        fd_write: () => 0,
      };
      const instance = new WebAssembly.Instance(options.processorOptions.module, {
        wasi_snapshot_preview1: wasi,
      });
      this.exports = instance.exports;
      this.exports._initialize();
      this.exports.ym_init(sampleRate);
      this.ready = true;
    } catch (e) {
      this.port.postMessage({ type: 'error', message: String(e) });
    }
    this.port.onmessage = (e) => {
      if (!this.ready) return;
      const m = e.data;
      if (m.type === 'writes') {
        for (const [port, addr, data] of m.writes) this.exports.ym_write(port, addr, data);
      } else if (m.type === 'setGain') {
        this.gain = m.value;
      }
    };
  }
  process(_inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] || out[0];
    if (!this.ready) {
      left.fill(0);
      if (right !== left) right.fill(0);
      return true;
    }
    this.exports.ym_render(left.length);
    const buf = new Float32Array(
      this.exports.memory.buffer,
      this.exports.ym_buffer(),
      left.length * 2,
    );
    for (let n = 0; n < left.length; n++) {
      left[n] = Math.tanh(buf[n * 2] * this.gain);
      if (right !== left) right[n] = Math.tanh(buf[n * 2 + 1] * this.gain);
    }
    return true;
  }
}
registerProcessor('ymfm-processor', YmfmProcessor);
