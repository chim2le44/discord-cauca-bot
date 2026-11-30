import { parentPort } from 'node:worker_threads';
import { createCasinoMediaRenderer } from './casinoMedia.js';

const rendererCache = new Map();

function getRenderer(assetsDir) {
  const key = assetsDir || '__default__';
  let renderer = rendererCache.get(key);
  if (!renderer) {
    renderer = assetsDir ? createCasinoMediaRenderer({ assetsDir }) : createCasinoMediaRenderer();
    rendererCache.set(key, renderer);
  }
  return renderer;
}

if (parentPort) {
  parentPort.on('message', (msg) => {
    const { id, method, payload, assetsDir } = msg || {};
    try {
      const renderer = getRenderer(assetsDir);
      const fn = method === 'renderSettled' ? renderer.renderSettled : renderer.renderReveal;
      const result = fn(payload);
      if (!result?.buffer) {
        parentPort.postMessage({ id, media: null });
        return;
      }
      const copy = new Uint8Array(result.buffer.buffer, result.buffer.byteOffset, result.buffer.byteLength).slice();
      parentPort.postMessage({ id, media: { name: result.name, data: copy } }, [copy.buffer]);
    } catch (err) {
      parentPort.postMessage({ id, media: null, error: err?.message || String(err) });
    }
  });
}
