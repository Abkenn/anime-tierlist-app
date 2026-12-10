'use client';

import { useEffect, useRef, useState } from 'react';
import { TerminalText } from '@/app/_components/shell/terminal-text';
import type { PreviewPngProgress } from '@/app/_lib/preview-png-stream';
import { fetchPreviewPng } from '@/app/_services/preview-png';

const pendingText = {
  starting: 'Preparing PNG...',
  waiting: 'Waiting for an existing export...',
  posters: 'Processing posters...',
  encoding: 'Encoding PNG...',
  storing: 'Preparing download...',
  download: 'Downloading PNG...',
} satisfies Record<PreviewPngProgress['stage'], string>;

export const PreviewPngDownload = ({ id }: { id: string }) => {
  const active = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<PreviewPngProgress>();
  const [message, setMessage] = useState('');
  useEffect(() => () => active.current?.abort(), []);

  const download = async () => {
    if (active.current) {
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setMessage('');
    setProgress({ stage: 'starting' });
    try {
      const png = await fetchPreviewPng(id, { signal: controller.signal, onProgress: setProgress });
      const { downloadBlob } = await import('@/app/_services/tierlist-download');
      controller.signal.throwIfAborted();
      downloadBlob(png, 'tierlist.png');
      setMessage('PNG sent to your browser to save.');
    } catch {
      setMessage(
        controller.signal.aborted
          ? 'PNG download canceled.'
          : 'Unable to download the PNG. Select Download as PNG to try again.',
      );
    } finally {
      active.current = null;
      setProgress(undefined);
    }
  };

  const measurement =
    progress?.stage === 'posters' || progress?.stage === 'download' ? progress : undefined;
  const text = progress ? pendingText[progress.stage] : message;

  return (
    <>
      <button
        type="button"
        aria-disabled={Boolean(progress)}
        onClick={() => void download()}
        className="min-h-9 cursor-pointer underline underline-offset-4 aria-disabled:cursor-default aria-disabled:opacity-50"
      >
        Download as PNG
      </button>
      <div className="col-span-full w-full basis-full">
        <p role="status">{text && <TerminalText key={text} text={text} />}</p>
        {progress && (
          <div className="flex items-center gap-3">
            {measurement?.total !== undefined && (
              <>
                <progress
                  aria-label={
                    measurement.stage === 'posters' ? 'Posters processed' : 'PNG transfer'
                  }
                  className="w-24 accent-foreground"
                  value={measurement.completed}
                  max={measurement.total}
                />
                <span aria-hidden="true">
                  {measurement.stage === 'posters'
                    ? `${measurement.completed}/${measurement.total}`
                    : `${Math.floor((measurement.completed / measurement.total) * 100)}%`}
                </span>
              </>
            )}
            <button
              type="button"
              onClick={() => active.current?.abort()}
              className="min-h-9 cursor-pointer underline underline-offset-4"
            >
              Cancel download
            </button>
          </div>
        )}
      </div>
    </>
  );
};
