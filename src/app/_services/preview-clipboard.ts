'use client';

import { fetchPreviewPng } from './preview-png';

export const copyPreviewPng = async (id: string) => {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Image copying is not supported here. Download the PNG instead.');
  }
  // Starting the clipboard write in the click gesture also supports Safari.
  const controller = new AbortController();
  const png = fetchPreviewPng(id, { signal: controller.signal });
  void png.catch(() => undefined);
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  } catch {
    controller.abort();
    throw new Error('Unable to copy the PNG. Allow clipboard access or download it instead.');
  }
};
