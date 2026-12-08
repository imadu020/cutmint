/* CutMint voiceover recording — adapted from SoundMint's Recorder
   (~/workspace/soundmint/assets/js/audio.js, class Recorder): mic via
   getUserMedia + MediaRecorder in 200 ms chunks, tracks stopped on
   stop/cancel. UI-agnostic: the shell worker wires the button; this
   module only records and hands back a blob the app can add as an
   audio clip (via bin.addFiles with makeVoiceoverFile, which lands it
   in S.media as a normal audio file the user can place as an
   audioClip).

   Honesty rules:
   - Permission denial is reported as a denial (error code 'denied'),
     never swallowed or retried silently.
   - `duration` is the MEASURED wall-clock recording time. A
     MediaRecorder blob carries no reliable duration metadata of its
     own, so we never claim a decoded duration we did not measure.
   - Nothing is uploaded: the blob exists only in this page's memory
     until the shell adds it to the project like any local file. */

export class VoiceoverError extends Error {
  constructor(code, message) { super(message); this.name = 'VoiceoverError'; this.code = code; }
}

export function voiceoverSupported() {
  return !!(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
}

function extForMime(mime) {
  if (/mp4|m4a|aac/.test(mime)) return 'm4a';
  if (/ogg/.test(mime)) return 'ogg';
  if (/wav/.test(mime)) return 'wav';
  return 'webm';
}

/* Tiny state machine: idle → requesting → recording → stopping → idle.
   Any failure lands in 'error' with `lastError` set; start() from
   'error' is allowed (the user may grant permission on a retry they
   initiate — we never auto-retry). */
export class VoiceoverRecorder {
  constructor() {
    this.state = 'idle';
    this.lastError = null;
    this.onStateChange = null; // assignable: fn(state, recorder)
    this._stream = null; this._rec = null; this._chunks = [];
    this._t0 = 0; this._mime = '';
  }
  get supported() { return voiceoverSupported(); }
  _set(state) { this.state = state; if (this.onStateChange) { try { this.onStateChange(state, this); } catch (e) {} } }
  _fail(err) { this.lastError = err; this._set('error'); return err; }

  async start() {
    if (this.state === 'recording' || this.state === 'requesting' || this.state === 'stopping') {
      throw new VoiceoverError('busy', 'A recording is already in progress.');
    }
    if (!this.supported) {
      throw this._fail(new VoiceoverError('unsupported', 'Microphone recording is not supported in this browser (MediaRecorder is unavailable).'));
    }
    this._set('requesting');
    let stream;
    try {
      // Same capture settings as SoundMint's Recorder: raw mic, no
      // browser echo/noise processing colouring the take.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
    } catch (e) {
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      throw this._fail(new VoiceoverError(
        denied ? 'denied' : 'unavailable',
        denied
          ? 'Microphone permission was denied. Voiceover needs mic access — allow it in the browser prompt and try again.'
          : 'No microphone could be opened (' + ((e && e.name) || 'unknown error') + ').'
      ));
    }
    this._stream = stream;
    this._chunks = [];
    try {
      this._rec = new MediaRecorder(stream);
    } catch (e) {
      stream.getTracks().forEach(t => t.stop());
      this._stream = null;
      throw this._fail(new VoiceoverError('unsupported', 'MediaRecorder could not start on this device.'));
    }
    this._mime = this._rec.mimeType || 'audio/webm';
    this._rec.ondataavailable = (e) => { if (e.data && e.data.size) this._chunks.push(e.data); };
    this._t0 = performance.now();
    this._rec.start(200);
    this._set('recording');
    return this;
  }

  /* Stop and resolve { blob, duration, mimeType } — duration is the
     measured recording time in seconds (see header). Resolves null if
     not recording. */
  stop() {
    if (!this._rec || this.state !== 'recording') return Promise.resolve(null);
    this._set('stopping');
    const rec = this._rec, stream = this._stream, mime = this._mime;
    const duration = (performance.now() - this._t0) / 1000;
    return new Promise((resolve) => {
      rec.onstop = () => {
        const blob = new Blob(this._chunks, { type: mime });
        if (stream) stream.getTracks().forEach(t => t.stop());
        this._rec = null; this._stream = null; this._chunks = [];
        this._set('idle');
        resolve({ blob, duration: Math.round(duration * 1000) / 1000, mimeType: mime });
      };
      rec.stop();
    });
  }

  /* Discard the take: stops tracks, drops chunks, back to idle. */
  cancel() {
    if (this._rec && this.state === 'recording') {
      const rec = this._rec, stream = this._stream;
      rec.onstop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); };
      try { rec.stop(); } catch (e) { if (stream) stream.getTracks().forEach(t => t.stop()); }
    } else if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
    }
    this._rec = null; this._stream = null; this._chunks = [];
    if (this.state !== 'idle') this._set('idle');
  }
}

/* Wrap a finished take as a File the bin accepts (bin.addFiles sniffs
   kind by MIME/extension — audio/webm, audio/mp4 etc. all map to
   'audio'). The shell then places it as an audioClip at the playhead. */
export function makeVoiceoverFile(result, name) {
  const ext = extForMime(result.mimeType || (result.blob && result.blob.type) || '');
  return new File([result.blob], name || ('voiceover.' + ext), { type: result.blob.type || result.mimeType || 'audio/webm' });
}

/* Convenience namespace for the shell's record button:
     const session = await Voiceover.record();   // mic prompt + start
     const take = await session.stop();          // {blob,duration,mimeType}
   session.state mirrors the recorder state; Voiceover.state and
   Voiceover.onStateChange expose the shared recorder's machine. */
const shared = new VoiceoverRecorder();
export const Voiceover = {
  get state() { return shared.state; },
  get supported() { return shared.supported; },
  get lastError() { return shared.lastError; },
  get onStateChange() { return shared.onStateChange; },
  set onStateChange(fn) { shared.onStateChange = fn; },
  createRecorder() { return new VoiceoverRecorder(); },
  async record() {
    await shared.start();
    return {
      get state() { return shared.state; },
      stop: () => shared.stop(),
      cancel: () => shared.cancel()
    };
  },
  makeFile: makeVoiceoverFile
};
