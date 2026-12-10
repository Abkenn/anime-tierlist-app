import { tierlistShareVersion } from '@/app/_lib/tierlist-share-id';
import { streamTierlistPng } from '@/app/_services/stream-tierlist-png';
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
      return streamTierlistPng(shareId, request.signal);
    }
    const thumbnail = query.has('thumbnail') && !query.has('download');
    const image = thumbnail
      ? await getTierlistPng(shareId, 'thumbnail')
      : await getTierlistPng(shareId);
    if (!image) {
      return new Response('Tierlist not found.', { status: 404 });
    }
    if (image.status === 'generated') {
      const versionedThumbnail =
        thumbnail &&
        'fingerprint' in image &&
        typeof image.fingerprint === 'string' &&
        query.get('v') === tierlistShareVersion(image.fingerprint);
      return new Response(new Uint8Array(image.png), {
        headers: {
          'Content-Type': 'image/png',
          'Content-Length': String(image.png.byteLength),
          'Cache-Control': versionedThumbnail
            ? 'public, max-age=604800, s-maxage=2592000'
            : 'public, max-age=60',
          'Content-Disposition': query.has('download')
            ? 'attachment; filename="tierlist.png"'
            : 'inline',
        },
      });
    }
    if (image.status === 'pending') {
      return new Response('Image is being prepared.', {
        status: 503,
        headers: { 'Retry-After': '3', 'Cache-Control': 'no-store' },
      });
    }
    const url = new URL(image.url);
    url.searchParams.set('v', tierlistShareVersion(image.fingerprint));
    if (query.has('download')) {
      url.searchParams.set('download', '1');
    }

    return new Response(null, {
      status: 302,
      headers: { Location: url.href, 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Unable to get tierlist PNG.', error);
    return new Response('Image is temporarily unavailable.', {
      status: 503,
      headers: { 'Retry-After': '10', 'Cache-Control': 'no-store' },
    });
  }
};
