// onnxruntime-node checks `data instanceof Float32Array` against the Node realm's
// constructor, but Jest runs tests in a vm context with its own typed-array globals, so
// every real embedding call under test failed with "A float32 tensor's data must be type
// of function Float32Array()". Expose the host realm's typed arrays inside the sandbox.
const NodeEnvironment = require('jest-environment-node').TestEnvironment;

class NodeRealmEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    for (const name of [
      'Float32Array', 'Float64Array', 'Int8Array', 'Uint8Array', 'Int16Array',
      'Uint16Array', 'Int32Array', 'Uint32Array', 'BigInt64Array', 'BigUint64Array',
      'ArrayBuffer',
    ]) {
      this.global[name] = globalThis[name];
    }
  }
}

module.exports = NodeRealmEnvironment;
