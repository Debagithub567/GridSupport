export type ShareData = {title: string; text: string; url: string};
export const whatsappShareUrl = (data: ShareData): string =>
  `https://wa.me/?${new URLSearchParams({text: `${data.text}\n${data.url}`})}`;

export async function copyShareLink(url: string): Promise<'copied' | 'manual'> {
  try {
    if (navigator.clipboard?.writeText) {await navigator.clipboard.writeText(url); return 'copied';}
  } catch { /* Continue to the selection-based fallback. */ }
  const previous = document.activeElement as HTMLElement | null;
  const input = document.createElement('textarea');
  input.value = url; input.style.position = 'fixed'; input.style.opacity = '0';
  document.body.append(input); input.select();
  let copied = false;
  try {copied = document.execCommand?.('copy') === true;} catch { /* Show manual selection. */ }
  input.remove(); previous?.focus();
  return copied ? 'copied' : 'manual';
}
export async function nativeShare(data: ShareData): Promise<'shared' | 'cancelled' | 'copied' | 'manual'> {
  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {await navigator.share(data); return 'shared';}
  } catch (reason) {
    if (reason instanceof Error && reason.name === 'AbortError') return 'cancelled';
  }
  return copyShareLink(data.url);
}
