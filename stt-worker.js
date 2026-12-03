// Reconocimiento de voz con Whisper (código abierto, MIT) dentro del propio móvil.
// Escucha cualquiera de los dos idiomas de la conversación y dice cuál se habló:
// así la app sabe quién habla sin turnos y sin perder palabras.
// El modelo se descarga una vez (unos 80–150 MB) y queda guardado en el dispositivo.

let CFG = {
  lib: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js',
  model: 'onnx-community/whisper-base',
  lowMemory: false, // iPhone/iPad: sin tarjeta gráfica y modelo cuantizado (gasta mucha menos memoria)
  host: null, // solo para pruebas
  wasm: null  // solo para pruebas
};
let T = null, model = null, processor = null, device = null, loading = null;
let chain = Promise.resolve();

async function hasWebGPU(){
  try{ return !!(self.navigator?.gpu && await navigator.gpu.requestAdapter()); }catch{ return false; }
}

function load(){
  return loading ??= (async () => {
    T = await import(CFG.lib);
    T.env.allowLocalModels = false;
    if (CFG.host){ T.env.remoteHost = CFG.host; T.env.remotePathTemplate = '{model}/'; }
    if (CFG.wasm) T.env.backends.onnx.wasm.wasmPaths = CFG.wasm;
    if (CFG.lowMemory) T.env.backends.onnx.wasm.numThreads = 1;
    const progress = p => { if (p.status === 'progress') postMessage({ type:'progress', file:p.file, loaded:p.loaded, total:p.total }); };
    processor = await T.AutoProcessor.from_pretrained(CFG.model, { progress_callback: progress });
    const tryLoad = (dev, dtype) => T.WhisperForConditionalGeneration.from_pretrained(CFG.model, { device:dev, dtype, progress_callback:progress });
    if (!CFG.lowMemory && await hasWebGPU()){
      try{ model = await tryLoad('webgpu', { encoder_model:'fp32', decoder_model_merged:'q4' }); device = 'webgpu'; }catch(e){ model = null; }
    }
    if (!model){ model = await tryLoad('wasm', { encoder_model:'q8', decoder_model_merged:'q8' }); device = 'wasm'; }
    // calentamiento: la primera ejecución es la más lenta
    await run(new Float32Array(16000), ['en', 'es']);
    return device;
  })().catch(e => { loading = null; throw e; });
}

function tokenId(tok){
  const tk = processor.tokenizer;
  try{ const v = tk.model?.tokens_to_ids?.get(tok); if (v != null) return v; }catch{}
  try{ const v = tk.convert_tokens_to_ids?.(tok); if (v != null && !Array.isArray(v)) return v; }catch{}
  return null;
}

// Deja solo un token posible (otros filtros de la librería pueden haberlo bloqueado: se reactiva).
function force(d, id){ d.fill(-Infinity); d[id] = 0; }

// Una sola pasada: el primer token solo puede ser uno de los dos idiomas (así sabemos cuál se habló),
// luego se fuerza «transcribir sin marcas de tiempo» y Whisper escribe el texto.
async function run(audio, langs){
  const gc = model.generation_config;
  const ids = langs.map(l => gc.lang_to_id[`<|${l}|>`]);
  const transcribe = gc.task_to_id?.transcribe, noTs = gc.no_timestamps_token_id;
  const noSpeech = tokenId('<|nospeech|>') ?? tokenId('<|nocaptions|>');
  const info = { lang: langs[0], conf: 0.5, noSpeech: 0 };
  class Steer extends T.LogitsProcessor {
    _call(input_ids, logits){
      for (let i = 0; i < input_ids.length; i++){
        const n = input_ids[i].length, d = logits[i].data;
        if (n === 1){
          let max = -Infinity; for (let k = 0; k < d.length; k++) if (d[k] > max) max = d[k];
          let sum = 0; for (let k = 0; k < d.length; k++) sum += Math.exp(d[k] - max);
          const p = id => id == null ? 0 : Math.exp(d[id] - max) / sum;
          info.noSpeech = p(noSpeech);
          const pa = p(ids[0]), pb = p(ids[1]);
          const best = pb > pa ? 1 : 0;
          info.lang = langs[best]; info.conf = (best ? pb : pa) / ((pa + pb) || 1);
          force(d, ids[best]);
        } else if (n === 2 && transcribe != null) force(d, transcribe);
        else if (n === 3 && noTs != null) force(d, noTs);
      }
      return logits;
    }
  }
  const lp = new T.LogitsProcessorList(); lp.push(new Steer());
  const inputs = await processor(audio);
  const maxTok = Math.min(200, 20 + Math.ceil(audio.length / 16000 * 8));
  const out = await model.generate({ ...inputs, decoder_input_ids: [gc.decoder_start_token_id], logits_processor: lp, max_new_tokens: maxTok, no_repeat_ngram_size: 5 });
  const text = processor.tokenizer.batch_decode(out, { skip_special_tokens: true })[0].trim();
  return { text, ...info };
}

onmessage = e => {
  const m = e.data;
  if (m.type === 'config'){ CFG = { ...CFG, ...m.cfg }; return; }
  if (m.type === 'load'){
    load().then(dev => postMessage({ type:'ready', id:m.id, device:dev }), err => postMessage({ type:'error', id:m.id, message:String(err?.message || err) }));
    return;
  }
  if (m.type === 'transcribe'){
    chain = chain.then(async () => {
      try{
        await load();
        const t0 = performance.now();
        const r = await run(m.audio, m.langs);
        postMessage({ type:'done', id:m.id, ...r, ms: Math.round(performance.now() - t0) });
      }catch(err){ postMessage({ type:'error', id:m.id, message:String(err?.message || err) }); }
    });
  }
};
