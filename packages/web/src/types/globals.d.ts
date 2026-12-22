/** The voice activity detector from vendor/vad/bundle.min.js (@ricky0123/vad-web), loaded as a global script. */
interface MicVADOptions {
  model: 'v5' | 'legacy';
  audioContext: AudioContext | null;
  processorType: string;
  baseAssetPath: string;
  onnxWASMBasePath: string;
  positiveSpeechThreshold: number;
  negativeSpeechThreshold: number;
  redemptionMs: number;
  minSpeechMs: number;
  preSpeechPadMs: number;
  getStream: () => Promise<MediaStream>;
  onFrameProcessed: (probs: { isSpeech: number; notSpeech: number }, frame: Float32Array) => void;
  onSpeechStart: () => void;
  onVADMisfire: () => void;
  onSpeechEnd: (audio: Float32Array) => void;
}

interface MicVADInstance {
  listening: boolean;
  errored: unknown;
  start(): Promise<void>;
  pause(): Promise<void>;
  destroy(): Promise<void>;
  _vadNode?: AudioNode;
}

interface Window {
  vad: { MicVAD: { new: (options: MicVADOptions) => Promise<MicVADInstance> } };
}

/** iOS 17+ audio session (play-and-record keeps the voice audible with the mute switch on). */
interface Navigator {
  audioSession?: { type: string };
}
