// A fake YouTube Data API v3 for the census tests: answers search, videos and channels from an in-memory world, so
// the whole census pass runs with no network. Every id is made up; links point to made-up folders.

export interface FakeVideo {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  channelId: string;
  views: number;
  /** 'gone' = deleted or private: the API does not return it at all. */
  privacy?: 'public' | 'unlisted' | 'gone';
}

export interface FakeChannel {
  id: string;
  publishedAt: string;
  videoCount: number;
}

export interface FakeWorld {
  /** query → video ids, in result order */
  search: Record<string, string[]>;
  videos: FakeVideo[];
  channels: FakeChannel[];
}

export interface FakeCall {
  endpoint: string;
  params: Record<string, string>;
}

/** A hook can replace the answer of a call: return a Response, throw to simulate a network error, or return undefined. */
export type Hook = (call: FakeCall, n: number) => Response | undefined;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const googleError = (status: number, reason: string, message = reason) =>
  json({ error: { code: status, message, errors: [{ message, domain: 'youtube.quota', reason }] } }, status);

export function fakeYouTube(world: FakeWorld, hook?: Hook) {
  const calls: FakeCall[] = [];
  const fetch = async (input: string | URL | Request): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const endpoint = url.pathname.split('/').pop()!;
    const params = Object.fromEntries(url.searchParams);
    const call = { endpoint, params };
    calls.push(call);
    const hooked = hook?.(call, calls.length);
    if (hooked) return hooked;

    const ids = (params.id ?? '').split(',').filter(Boolean);
    const visible = (id: string) => world.videos.find((v) => v.id === id && v.privacy !== 'gone');
    if (endpoint === 'search') {
      return json({ items: (world.search[params.q] ?? []).map((videoId) => ({ kind: 'youtube#searchResult', id: { kind: 'youtube#video', videoId } })) });
    }
    if (endpoint === 'videos' && params.part === 'snippet,statistics') {
      return json({
        items: ids.map(visible).filter(Boolean).map((v) => ({
          id: v!.id,
          snippet: { title: v!.title, description: v!.description, publishedAt: v!.publishedAt, channelId: v!.channelId },
          statistics: { viewCount: String(v!.views) },
        })),
      });
    }
    // The removal cohort and the report experiment ask for the status only.
    if (endpoint === 'videos' && params.part === 'status') {
      return json({ items: ids.map(visible).filter(Boolean).map((v) => ({ id: v!.id, status: { privacyStatus: v!.privacy ?? 'public' } })) });
    }
    if (endpoint === 'videos' && params.part === 'status,statistics') {
      return json({
        items: ids.map(visible).filter(Boolean).map((v) => ({
          id: v!.id,
          status: { privacyStatus: v!.privacy ?? 'public' },
          statistics: { viewCount: String(v!.views) },
        })),
      });
    }
    if (endpoint === 'channels') {
      return json({
        items: world.channels
          .filter((c) => ids.includes(c.id))
          .map((c) => ({ id: c.id, snippet: { publishedAt: c.publishedAt }, statistics: { videoCount: String(c.videoCount) } })),
      });
    }
    return googleError(400, 'badRequest');
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}
