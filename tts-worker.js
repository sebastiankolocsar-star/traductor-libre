// Motor de voz Piper (código abierto, MIT) ejecutado en segundo plano.
// Genera la voz como audio para poder enviarla a un solo auricular (izquierdo o derecho).
// Las voces se descargan una vez y quedan guardadas en el dispositivo.

let BASE = {
  ort: 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/',
  phon: 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/',
  voices: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/'
};
const CACHE = 'piper-voices-v1';
let libsLoaded = false;
const sessions = new Map(); // clave de voz -> Promise<InferenceSession>
const configs = new Map();  // clave de voz -> Promise<config>
let phonModule = null;
let chain = Promise.resolve(); // los trabajos se hacen de uno en uno

function loadLibs(){
  if (libsLoaded) return;
  importScripts(BASE.phon + 'piper_phonemize.js', BASE.ort + 'ort.min.js');
  ort.env.wasm.wasmPaths = BASE.ort;
  ort.env.wasm.numThreads = 1;
  libsLoaded = true;
}

function voiceUrl(key, ext){
  // en_US-hfc_female-medium -> en/en_US/hfc_female/medium/en_US-hfc_female-medium.onnx
  const m = key.match(/^([a-z]+)_([A-Z]+)-(.+)-([a-z_]+)$/);
  const path = `${m[1]}/${m[1]}_${m[2]}/${m[3]}/${m[4]}/${key}`;
  return BASE.voices + path + ext;
}

async function cachedFetch(url, onProgress){
  let cache = null;
  try{ cache = await caches.open(CACHE); const hit = await cache.match(url); if (hit) return await hit.arrayBuffer(); }catch{}
  const res = await fetch(url);
  if (!res.ok) throw new Error('No se pudo descargar la voz (' + res.status + ')');
  const total = +(res.headers.get('Content-Length') || 0);
  let buf;
  if (res.body && onProgress){
    const reader = res.body.getReader(), parts = []; let loaded = 0;
    for (;;){
      const { done, value } = await reader.read(); if (done) break;
      parts.push(value); loaded += value.length; onProgress(loaded, total);
    }
    const out = new Uint8Array(loaded); let o = 0;
    for (const p of parts){ out.set(p, o); o += p.length; }
    buf = out.buffer;
  } else buf = await res.arrayBuffer();
  try{ await cache?.put(url, new Response(buf.slice(0))); }catch{}
  return buf;
}

function getConfig(key){
  if (!configs.has(key)) configs.set(key, cachedFetch(voiceUrl(key, '.onnx.json')).then(b => JSON.parse(new TextDecoder().decode(b)))
    .catch(e => { configs.delete(key); throw e; }));
  return configs.get(key);
}
function getSession(key, reportId){
  if (!sessions.has(key)) sessions.set(key, (async () => {
    loadLibs();
    let last = 0;
    const model = await cachedFetch(voiceUrl(key, '.onnx'), (loaded, total) => {
      const now = Date.now(); if (now - last < 250) return; last = now;
      postMessage({ type:'progress', key, id:reportId, loaded, total });
    });
    return ort.InferenceSession.create(model);
  })().catch(e => { sessions.delete(key); throw e; }));
  return sessions.get(key);
}

async function newPhonemizer(onLine){
  loadLibs();
  return createPiperPhonemize({
    print: line => onLine.fn(line),
    printErr: () => {},
    locateFile: f => f.endsWith('.wasm') ? BASE.phon + 'piper_phonemize.wasm' : f.endsWith('.data') ? BASE.phon + 'piper_phonemize.data' : f
  });
}
const lineSink = { fn: () => {} };
async function phonemize(text, espeakVoice){
  const run = () => new Promise((resolve, reject) => {
    lineSink.fn = line => { try{ resolve(JSON.parse(line).phoneme_ids); }catch(e){ reject(e); } };
    phonModule.callMain(['-l', espeakVoice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  });
  if (!phonModule) phonModule = await newPhonemizer(lineSink);
  try{ return await run(); }
  catch{ phonModule = await newPhonemizer(lineSink); return run(); } // si el módulo quedó inservible, se recrea
}

async function synth({ key, speaker, text, lengthScale = 1 }, id){
  const [cfg, sess] = await Promise.all([getConfig(key), getSession(key, id)]);
  const ids = await phonemize(text, cfg.espeak.voice);
  const inf = cfg.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) * lengthScale, inf.noise_w ?? 0.8]))
  };
  const map = cfg.speaker_id_map || {};
  if (Object.keys(map).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(map[speaker] ?? 0)]));
  const { output } = await sess.run(feeds);
  return { audio: output.data, sampleRate: cfg.audio.sample_rate };
}

onmessage = e => {
  const m = e.data;
  if (m.type === 'config'){ BASE = { ...BASE, ...m.base }; return; }
  chain = chain.then(async () => {
    try{
      if (m.type === 'preload'){
        await Promise.all([getConfig(m.key), getSession(m.key, m.id)]);
        await synth({ key:m.key, text:'ok' }, m.id); // calienta el motor para que la primera frase real sea rápida
        postMessage({ type:'done', id:m.id });
      }
      else if (m.type === 'synth'){
        const r = await synth(m, m.id);
        const audio = new Float32Array(r.audio);
        postMessage({ type:'done', id:m.id, audio, sampleRate:r.sampleRate }, [audio.buffer]);
      }
      else if (m.type === 'stored'){
        const c = await caches.open(CACHE); const keys = (await c.keys()).map(r => r.url).filter(u => u.endsWith('.onnx'));
        postMessage({ type:'done', id:m.id, keys:keys.map(u => u.split('/').pop().replace('.onnx','')) });
      }
    }catch(err){ postMessage({ type:'error', id:m.id, message:String(err && err.message || err) }); }
  });
};
