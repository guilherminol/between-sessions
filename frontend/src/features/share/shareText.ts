/**
 * `Só texto` (D-03): the formatted text of the preview is copied on the device and no link is
 * created on the server. The text is the server's own rendering (`document.text`); the client
 * never reassembles it from the notes.
 */
import type { ShareDocument } from './api';

/** The plain-text rendering the server built for the document — what `Só texto` copies. */
export function documentText(document: ShareDocument): string {
  return document.text;
}

/**
 * Copies `text` to the clipboard. `navigator.clipboard.writeText` when the browser offers it
 * (and is allowed to use it); otherwise an off-screen `<textarea>` + `document.execCommand('copy')`
 * for in-app browsers and non-secure contexts. Resolves whether something was copied, so the UI
 * can say to copy by hand when nothing was.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // permission denied or insecure context: the legacy path below is the fallback
    }
  }
  return legacyCopy(text);
}

/** The pre-Clipboard-API copy: a selected textarea, `execCommand('copy')`, then the textarea goes. */
function legacyCopy(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  document.body.removeChild(textarea);
  return copied;
}
