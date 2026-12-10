import { tierlistShareVersion } from '@/app/_lib/tierlist-share-id';
import { pngChunks, streamTierlistPng } from '@/app/_services/stream-tierlist-png';
import { getTierlistPng } from '@/app/_services/tierlist-png-cache';

export const maxDuration = 300;

export const GET = async (
  request: Request,
  { params }: { params: Promise<{ shareId: string }> },
) => {
  try {
    const { shareId } = await params;
    const query = new URL(request.url).searchParams;
    if (query.has('progress')) {
      return streamTierlistPng(shareId, request.signal, query.get('progress') !== '2');
    }
    const download = query.has('download');
    const thumbnail = query.has('thumbnail') && !download;
    const inlineVariant = thumbnail ? 'thumbnail' : 'inline';
    const image = await getTierlistPng(shareId, download ? 'export' : inlineVariant, {
      signal: request.signal,
    });
    if (!image) {
      return new Response('Tierlist not found.', { status: 404 });
    }
    if (image.status === 'generated') {
      const versionedThumbnail =
        thumbnail &&
        'fingerprint' in image &&
        typeof image.fingerprint === 'string' &&
        query.get('v') === tierlistShareVersion(image.fingerprint);
      const inlineCache = versionedThumbnail
        ? 'public, max-age=604800, s-maxage=2592000'
        : 'public, max-age=60';
      const chunks = pngChunks(image.png);
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          const chunk = chunks.next();
          if (chunk.done) {
            controller.close();
            return;
          }
          controller.enqueue(chunk.value);
        },
      });
      return new Response(body, {
        headers: {
          'Content-Type': 'image/png',
          'Content-Length': String(image.png.byteLength),
          'Cache-Control': download ? 'no-store, no-transform' : inlineCache,
          'Content-Disposition': download ? 'attachment; filename="tierlist.png"' : 'inline',
        },
      });
    }
    return new Response('Image is being prepared.', {
      status: 503,
      headers: { 'Retry-After': '3', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Unable to get tierlist PNG.', error);
    return new Response('Image is temporarily unavailable.', {
      status: 503,
      headers: { 'Retry-After': '10', 'Cache-Control': 'no-store' },
    });
  }
};
