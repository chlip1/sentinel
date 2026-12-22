import { webText } from '@shared/locales';

import { $ } from '../dom';
import { send } from '../net/socket';
import { toast } from './toasts';

const MAX_BYTES = 14_000_000;

/** Pasted or dropped images go to the server and show as thumbnails in the message field. */
function attachImages(files: FileList | File[]) {
  for (const file of files) {
    if (!file?.type.startsWith('image/')) continue;
    if (file.size > MAX_BYTES) {
      toast({ ...webText.attachments.tooLarge, tone: 'amber' });
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      send({ type: 'image', mime: file.type, data: String(reader.result).split(',')[1]! });
      const img = document.createElement('img');
      img.src = reader.result as string;
      const box = $('attached');
      if (box.hidden) box.textContent = webText.attachments.attached;
      box.hidden = false;
      box.appendChild(img);
    };
    reader.readAsDataURL(file);
  }
}

export function initAttachments(): void {
  addEventListener('paste', e => attachImages(e.clipboardData?.files || []));
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => {
    e.preventDefault();
    attachImages(e.dataTransfer?.files || []);
  });
}

/** The thumbnails sit in the message field, next to the send button. */
export function placeAttachments(): void {
  $('ask').querySelector('button[type=submit]')!.before($('attached'));
}
