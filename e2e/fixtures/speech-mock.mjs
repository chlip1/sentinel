// e2e stand-in for speech/service.py: health, warm-up, a fixed transcription and a short silent WAV.
import http from 'node:http';

import text from './locales/index.mjs';

const port = Number(process.argv[2] || 7891);

function silentWav(ms = 120, rate = 16000) {
  const samples = Math.round((rate * ms) / 1000);
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf;
}

const json = (res, data) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
};

http
  .createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/health') {
        return json(res, {
          ok: true,
          stt: 'parakeet',
          voices: ['pl_PL-mc_speech-medium', 'en_US-john-medium'],
          vox: [],
        });
      }
      if (pathname === '/warm') return json(res, { ms: 1 });
      if (pathname === '/stt') return json(res, { text: text.heard, ms: 3 });
      if (pathname === '/tts') {
        res.writeHead(200, { 'content-type': 'audio/wav' });
        return res.end(silentWav());
      }
      res.writeHead(404);
      res.end();
    });
  })
  .listen(port, '127.0.0.1');
