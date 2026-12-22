import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';

import { serverText } from '@shared/locales';
import type { ToastTone } from '@shared/protocol';

import type { SpeechClient } from './speech-client';
import { voiceLanguage } from './voices';

export interface VoiceModelsOptions {
  root: string;
  /** The interpreter that has Piper installed. */
  python: string;
  client: Pick<SpeechClient, 'health'>;
  report: (text: string, tone: ToastTone) => void;
}

const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;

/**
 * Piper models in models/piper. A voice that is not there is downloaded with Piper's own tool (from
 * huggingface.co/rhasspy/piper-voices), which puts the files in place only when both are complete.
 */
export class VoiceModels {
  private readonly downloads = new Map<string, Promise<boolean>>();

  constructor(private readonly o: VoiceModelsOptions) {}

  /** Resolves to whether the voice can speak; downloads it first when it has to. */
  async ensure(voice: string): Promise<boolean> {
    if (!voiceLanguage(voice)) return true;
    const dir = join(this.o.root, 'models', 'piper');
    if (['.onnx', '.onnx.json'].every(ext => existsSync(join(dir, voice + ext)))) return true;
    if ((await this.o.client.health())?.voices?.includes(voice)) return true;
    if (!existsSync(this.o.python)) return false;
    let download = this.downloads.get(voice);
    if (!download) {
      download = this.download(dir, voice).finally(() => this.downloads.delete(voice));
      this.downloads.set(voice, download);
    }
    return download;
  }

  private download(dir: string, voice: string): Promise<boolean> {
    this.o.report(serverText.voiceModel.downloading(voice), 'amber');
    const args = ['-m', 'piper.download_voices', '--download-dir', dir, voice];
    const { python, root } = this.o;
    return new Promise(resolve => {
      execFile(python, args, { cwd: root, timeout: DOWNLOAD_TIMEOUT_MS, windowsHide: true }, (err, _out, stderr) => {
        if (err) {
          console.error(`voice ${voice}: ${stderr.trim().split('\n').at(-1) || err.message}`);
          const command = `${relative(root, python)} -m piper.download_voices --download-dir models/piper ${voice}`;
          this.o.report(serverText.voiceModel.failed(voice, command), 'loss');
        } else this.o.report(serverText.voiceModel.ready(voice), 'gain');
        resolve(!err);
      });
    });
  }
}
