import { checkFebBoxCookie, getFebBoxStreams, getShowBoxData } from './engines.js';
import { getConfigureHtml } from './configureHtml.js';

const TMDB_API_KEY = '439c478a771f35c05022f9feabcca01c';

const STRICT_QUALITY_RANK = {
  'ORG FILE': 5,
  '4K': 4,
  '1080p': 3,
  '720p': 2,
  '360p': 1,
};

function sortAndFilterStrictQualities(streams) {
  return streams
    .filter((s) => Object.prototype.hasOwnProperty.call(STRICT_QUALITY_RANK, s.quality))
    .sort((a, b) => STRICT_QUALITY_RANK[b.quality] - STRICT_QUALITY_RANK[a.quality]);
}

function decodeConfig(str) {
  try {
    const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const jsonStr = decodeURIComponent(escape(atob(padded)));
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

function parseStreamId(rawIdParam, stremioType) {
  const decoded = decodeURIComponent(String(rawIdParam || '')).trim();
  const parts = decoded.split(':').filter(Boolean);

  if (parts[0] === 'tmdb') {
    const tmdbId = parts[1] || null;
    const season = stremioType === 'series' && parts[2] ? Number(parts[2]) : null;
    const episode = stremioType === 'series' && parts[3] ? Number(parts[3]) : null;
    return {
      tmdbId,
      imdbId: null,
      season: Number.isFinite(season) ? season : null,
      episode: Number.isFinite(episode) ? episode : null,
    };
  }

  const imdbId = parts[0] || null;
  const season = stremioType === 'series' && parts[1] ? Number(parts[1]) : null;
  const episode = stremioType === 'series' && parts[2] ? Number(parts[2]) : null;
  return {
    tmdbId: null,
    imdbId,
    season: Number.isFinite(season) ? season : null,
    episode: Number.isFinite(episode) ? episode : null,
  };
}

function extractStreamMeta(raw, label) {
  const filename = raw.filename || 'ShowFeb.Stream.mkv';
  const quality = raw.quality;
  const size = raw.size || '';
  const engine = raw.engine || 'ShowFeb';
  const upper = filename.toUpperCase();

  let rip = '';
  if (upper.includes('REMUX')) rip = 'REMUX';
  else if (upper.includes('WEB-DL') || upper.includes('WEBDL')) rip = 'WEB-DL';
  else if (upper.includes('WEBRIP')) rip = 'WEBRip';
  else if (upper.includes('BLURAY') || upper.includes('BDRIP')) rip = 'BluRay';

  let codec = '';
  if (upper.includes('H265') || upper.includes('X265') || upper.includes('HEVC')) codec = 'HEVC';
  else if (upper.includes('H264') || upper.includes('X264') || upper.includes('AVC')) codec = 'H.264';
  else if (upper.includes('AV1')) codec = 'AV1';

  const hdr = [];
  if (upper.includes('.DV.') || upper.includes('DOVI') || upper.includes('DOLBY.VISION')) hdr.push('DV');
  if (upper.includes('HDR10+')) hdr.push('HDR10+');
  else if (upper.includes('HDR10') || upper.includes('.HDR.')) hdr.push('HDR10');

  const audio = [];
  if (upper.includes('ATMOS')) audio.push('ATMOS');
  if (upper.includes('TRUEHD')) audio.push('TRUEHD');
  else if (upper.includes('DTS-HD') || upper.includes('DTSHD')) audio.push('DTS-HD');
  else if (upper.includes('DTS')) audio.push('DTS');
  else if (upper.includes('EAC3') || upper.includes('DDP')) audio.push('EAC3');
  else if (upper.includes('DD5.1') || upper.includes('AC3')) audio.push('DD5.1');
  else if (upper.includes('AAC')) audio.push('AAC');

  const extMatch = filename.match(/\.(mkv|mp4|avi|mov|webm)$/i);
  const ext = extMatch ? extMatch[1].toUpperCase() : 'MP4';

  const languageTag = 'Multi Language';
  const sourceTag = label ? `ShowFeb • ${engine} (${label})` : `ShowFeb • ${engine}`;

  return { filename, quality, size, engine, rip, codec, hdr, audio, ext, languageTag, sourceTag };
}

function formatStream(raw, label, style = 'showfeb') {
  const m = extractStreamMeta(raw, label);

  if (style === 'showfeb') {
    const specs = [m.rip, m.codec, ...m.hdr, ...m.audio].filter(Boolean).join(' • ');
    const lines = [
      `📄 ${m.filename}`,
      specs ? `🎞️ ${specs}` : null,
      `🌐 ${m.languageTag}${m.size ? `  |  💾 ${m.size}` : ''}`,
      `⚡ Engine: ${m.sourceTag}`,
    ].filter(Boolean);
    return { name: `ShowFeb [${m.quality}]`, title: lines.join('\n') };
  }

  if (style === 'pawplay') {
    const tags = [m.quality, m.rip, m.codec, m.ext].filter(Boolean);
    const lines = [
      `🍿 ${m.filename}`,
      `🎞️ ${tags.join(' • ')}`,
      `🎧 Audio: ${m.languageTag}`,
      `🚀 Source: ${m.sourceTag}${m.size ? ` • 💾 ${m.size}` : ''}`,
    ];
    return { name: `🎬 ${m.engine} • ${m.quality}`, title: lines.join('\n') };
  }

  if (style === 'nexus') {
    const specLine = [m.rip, m.codec, ...m.hdr].filter(Boolean).join(' • ');
    const audioLine = [...m.audio, m.languageTag].filter(Boolean).join(' • ');
    const lines = [
      `🚀 INSTANT ✅ ${m.engine.toUpperCase()}`,
      specLine ? `🎬 🍿 ${specLine}` : `🎬 🍿 ${m.ext}`,
      `🎛️ 🎶 ${audioLine}`,
      `📁 ${m.filename}`,
      `${m.size ? `💾 ${m.size}  ` : ''}🔍 ${m.sourceTag}`,
    ].filter(Boolean);
    return { name: `🖥️ ${m.quality} ⚡ ${m.engine.toUpperCase()}`, title: lines.join('\n') };
  }

  if (style === 'rb3') {
    const videoLine = [...m.hdr, m.codec, m.ext].filter(Boolean).join(' • ');
    const audioLine = [...m.audio, m.languageTag].filter(Boolean).join(' • ');
    const lines = [
      `📁 ${m.filename}`,
      videoLine ? `🎬 ${videoLine}` : null,
      `🔮 ${audioLine}`,
      `${m.size ? `💾 ${m.size}` : '💾 Direct'} • 🔍 ${m.sourceTag}`,
    ].filter(Boolean);
    return { name: `SF ⚡ ${m.quality}${m.rip ? ` ${m.rip}` : ''}`, title: lines.join('\n') };
  }

  if (style === 'cinema') {
    const visualLine = [m.quality, m.rip, m.codec, ...m.hdr].filter(Boolean).join(' · ');
    const soundLine = [...m.audio, m.languageTag].filter(Boolean).join(' · ');
    const foot = [m.size ? `📦 ${m.size}` : null, `💿 ${m.ext}`].filter(Boolean).join('   ');
    const lines = [`🎞️ ${visualLine}`, `🔊 ${soundLine}`, foot, `📄 ${m.filename}`].filter(Boolean);
    return { name: `🎬 ${m.sourceTag}`, title: lines.join('\n') };
  }

  const compactMeta = [m.size, m.codec, m.languageTag, m.engine].filter(Boolean).join(' | ');
  return { name: `${m.quality} • ${m.engine}`, title: `${m.filename}\n${compactMeta}` };
}

async function resolveTmdbId(parsed, stremioType) {
  if (parsed.tmdbId) return String(parsed.tmdbId);
  if (!parsed.imdbId) return null;
  try {
    const url = `https://api.themoviedb.org/3/find/${encodeURIComponent(parsed.imdbId)}?api_key=${TMDB_API_KEY}&external_source=imdb_id`;
    const resp = await fetch(url);
    const data = await resp.json();
    if (stremioType === 'movie' && data.movie_results?.length) {
      return String(data.movie_results[0].id);
    }
    if (stremioType === 'series' && data.tv_results?.length) {
      return String(data.tv_results[0].id);
    }
  } catch (err) {
    console.error('[TMDB Find Error]', err.message);
  }
  return null;
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

function htmlResponse(html) {
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    if (request.method === 'POST' && pathname === '/api/check-cookie') {
      const body = await request.json().catch(() => ({}));
      const result = await checkFebBoxCookie(body.cookie);
      return jsonResponse(result);
    }

    if (
      request.method === 'GET' &&
      (pathname === '/' || pathname === '/configure' || pathname.endsWith('/configure'))
    ) {
      return htmlResponse(getConfigureHtml());
    }

    const manifestMatch = pathname.match(/^\/([^/]+)\/manifest\.json$/);
    if (request.method === 'GET' && manifestMatch) {
      const cfg = decodeConfig(manifestMatch[1]);
      if (!cfg || !cfg.t) {
        return jsonResponse({ error: 'Invalid ShowFeb configuration' }, 400);
      }
      const labelSuffix = cfg.n ? ` (${cfg.n})` : '';
      const idSuffix = cfg.n ? cfg.n.toLowerCase().replace(/[^a-z0-9]/g, '') : cfg.t.slice(-8);

      return jsonResponse({
        id: `com.showfeb.addon.${idSuffix}`,
        version: '1.0.0',
        name: `ShowFeb${labelSuffix}`,
        description: `ShowFeb Dual Engine (${(cfg.e || 'both').toUpperCase()}) • Multi Language`,
        resources: ['stream'],
        types: ['movie', 'series'],
        idPrefixes: ['tt', 'tmdb'],
        catalogs: [],
        behaviorHints: { configurable: true },
      });
    }

    const streamMatch = pathname.match(/^\/([^/]+)\/stream\/(movie|series)\/(.+)\.json$/);
    if (request.method === 'GET' && streamMatch) {
      try {
        const cfg = decodeConfig(streamMatch[1]);
        if (!cfg || !cfg.t) return jsonResponse({ streams: [] });

        const type = streamMatch[2];
        const parsed = parseStreamId(streamMatch[3], type);
        const tmdbId = await resolveTmdbId(parsed, type);
        if (!tmdbId) return jsonResponse({ streams: [] });

        const mediaType = type === 'series' ? 'tv' : 'movie';
        const engineMode = cfg.e || 'both';
        const fallbackOrder = cfg.fb || 'febbox-first';

        const showboxResult = await getShowBoxData({
          tmdbId,
          mediaType,
          season: parsed.season,
          episode: parsed.episode,
          uiToken: cfg.t,
        });

        let rawStreams = [];
        if (engineMode === 'showbox') {
          rawStreams = showboxResult.streams;
        } else if (engineMode === 'febbox') {
          rawStreams = await getFebBoxStreams({
            showboxId: showboxResult.showboxId,
            mediaType,
            season: parsed.season,
            episode: parsed.episode,
            uiToken: cfg.t,
          });
        } else if (fallbackOrder === 'showbox-first') {
          rawStreams = showboxResult.streams;
          if (rawStreams.length === 0 && showboxResult.showboxId) {
            rawStreams = await getFebBoxStreams({
              showboxId: showboxResult.showboxId,
              mediaType,
              season: parsed.season,
              episode: parsed.episode,
              uiToken: cfg.t,
            });
          }
        } else {
          if (showboxResult.showboxId) {
            rawStreams = await getFebBoxStreams({
              showboxId: showboxResult.showboxId,
              mediaType,
              season: parsed.season,
              episode: parsed.episode,
              uiToken: cfg.t,
            });
          }
          if (rawStreams.length === 0) {
            rawStreams = showboxResult.streams;
          }
        }

        const orderedStreams = sortAndFilterStrictQualities(rawStreams);
        const formattedStreams = orderedStreams.map((s) => {
          const card = formatStream(s, cfg.n, cfg.f || 'showfeb');
          return {
            name: card.name,
            title: card.title,
            url: s.url,
            behaviorHints: s.headers
              ? { notWebReady: true, proxyHeaders: { request: s.headers } }
              : undefined,
          };
        });

        return jsonResponse({ streams: formattedStreams });
      } catch (err) {
        console.error('[ShowFeb Worker Stream Error]', err.message);
        return jsonResponse({ streams: [] });
      }
    }

    return new Response('Not Found', { status: 404 });
  },
};
