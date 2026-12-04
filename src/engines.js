import CryptoJS from 'crypto-js';

const FEBBOX_ORIGIN = 'https://www.febbox.com';
const TMDB_API_KEY = '439c478a771f35c05022f9feabcca01c';
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const DEFAULT_API_BASE = 'https://id-mapping-api-showbox-proxy.hf.space/api/media';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export function formatCookie(rawToken) {
  const clean = String(rawToken || '').trim();
  if (!clean) return '';
  return clean.startsWith('ui=') ? clean : `ui=${clean}`;
}

export function decodeUiToken(rawToken) {
  const clean = String(rawToken || '').trim().replace(/^ui=/i, '');
  if (!clean) return '';

  if (clean.startsWith('eyJ')) {
    try {
      const parsedWords = CryptoJS.enc.Base64.parse(clean);
      const decodedStr = parsedWords.toString(CryptoJS.enc.Utf8);
      const parsed = JSON.parse(decodedStr);
      if (parsed && parsed.encrypt_data) {
        const key = CryptoJS.enc.Utf8.parse('123d6cedf626dy54233aa1w6');
        const iv = CryptoJS.enc.Utf8.parse('wEiphTn!');
        const decrypted = CryptoJS.TripleDES.decrypt(parsed.encrypt_data, key, {
          iv,
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7,
        });
        const decryptedJson = JSON.parse(decrypted.toString(CryptoJS.enc.Utf8));
        if (decryptedJson && decryptedJson.uid) {
          return String(decryptedJson.uid);
        }
      }
    } catch (_) {}
  }
  return clean;
}

export async function checkFebBoxCookie(rawToken) {
  const cookieHeader = formatCookie(rawToken);
  if (!cookieHeader) {
    return { valid: false, message: 'No UI cookie provided.' };
  }

  try {
    const resp = await fetch(`${FEBBOX_ORIGIN}/console/user_cards`, {
      headers: {
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        Cookie: cookieHeader,
      },
    });

    if (resp.status === 401 || resp.status === 403) {
      return { valid: false, message: 'Invalid or expired UI cookie (Unauthorized).' };
    }

    const data = await resp.json().catch(() => null);
    const flow = data && data.data && data.data.flow;
    if (!flow) {
      return { valid: false, message: 'Cookie rejected or unexpected FebBox response.' };
    }

    const limitMB = Number(flow.traffic_limit_mb) || 0;
    const usageMB = Number(flow.traffic_usage_mb) || 0;
    const remainingGB = ((limitMB - usageMB) / 1024).toFixed(2);
    const isVip = Boolean(flow.is_vip);

    return {
      valid: true,
      isVip,
      remainingGB,
      message: `Valid Cookie (${isVip ? 'VIP' : 'Free'} • ${remainingGB} GB remaining)`,
    };
  } catch (err) {
    return { valid: false, message: `Connection error: ${err.message}` };
  }
}

export function normalizeQuality(rawQuality, fileName = '') {
  const q = String(rawQuality || '').toUpperCase().trim();
  const fn = String(fileName || '').toUpperCase();

  if (q === 'ORG' || q === 'ORIGINAL' || q.includes('ORG') || fn.includes('.ORG.')) {
    return 'ORG FILE';
  }
  if (q === '4K' || q === '2160P' || fn.includes('2160P') || /\b4K\b/.test(fn)) {
    return '4K';
  }
  if (q === '1080P' || q === 'FHD' || fn.includes('1080P')) {
    return '1080p';
  }
  if (q === '720P' || q === 'HD' || fn.includes('720P')) {
    return '720p';
  }
  if (q === '360P' || fn.includes('360P')) {
    return '360p';
  }

  const numMatch = `${q} ${fn}`.match(/(\d{3,4})[PK]?/);
  if (numMatch) {
    const res = parseInt(numMatch[1], 10);
    if (res >= 2160) return '4K';
    if (res >= 1080) return '1080p';
    if (res >= 720) return '720p';
    if (res <= 360) return '360p';
    return '720p';
  }

  return '720p';
}

function formatBytes(sizeVal) {
  if (!sizeVal) return '';
  if (typeof sizeVal === 'string' && /(GB|MB|KB)/i.test(sizeVal)) return sizeVal;
  const num = Number(sizeVal);
  if (!Number.isFinite(num) || num <= 0) return '';
  const gb = num / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function isLikelyVideo(name) {
  return /\.(mp4|mkv|avi|mov|webm|ts)$/i.test(String(name || ''));
}

function matchesEpisode(fileName, season, episode) {
  if (!season || !episode) return true;
  const sNum = Number(season);
  const eNum = Number(episode);
  const s = String(sNum).padStart(2, '0');
  const e = String(eNum).padStart(2, '0');
  const lower = String(fileName || '').toLowerCase();

  return (
    lower.includes(`s${s}e${e}`) ||
    lower.includes(`s${sNum}e${eNum}`) ||
    lower.includes(`${sNum}x${e}`) ||
    lower.includes(`${sNum}x${eNum}`) ||
    new RegExp(`(?:^|[^a-z0-9])e(?:p)?0?${eNum}(?:[^0-9]|$)`).test(lower)
  );
}

async function getTMDBDetails(tmdbId, mediaType) {
  const endpoint = mediaType === 'tv' ? 'tv' : 'movie';
  try {
    const resp = await fetch(`${TMDB_BASE_URL}/${endpoint}/${tmdbId}?api_key=${TMDB_API_KEY}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const title = mediaType === 'tv' ? data.name : data.title;
    const releaseDate = mediaType === 'tv' ? data.first_air_date : data.release_date;
    const year = releaseDate ? releaseDate.split('-')[0] : '';
    return { title: title || '', year };
  } catch (_) {
    return { title: '', year: '' };
  }
}

/**
 * Fallback lookup via FebBox public search if ShowBox proxy omits mid.
 */
async function searchFebBoxMidByTitle(title, year, mediaType, cookieHeader) {
  if (!title) return null;
  try {
    const searchUrl = `${FEBBOX_ORIGIN}/search/index?keyword=${encodeURIComponent(title)}&json=1`;
    const resp = await fetch(searchUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookieHeader,
      },
    });
    const data = await resp.json().catch(() => null);
    const list = data?.data?.list || data?.data || [];
    if (!Array.isArray(list)) return null;

    const targetBoxType = mediaType === 'tv' ? 2 : 1;
    const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');

    const exact = list.find((item) => {
      const itemTitle = String(item.title || item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const boxOk = !item.box_type || Number(item.box_type) === targetBoxType;
      const yearOk = !year || !item.year || String(item.year) === String(year);
      return boxOk && yearOk && itemTitle === normTitle;
    });

    const match = exact || list.find((item) => !item.box_type || Number(item.box_type) === targetBoxType) || list[0];
    return match ? (match.id || match.mid || null) : null;
  } catch (_) {
    return null;
  }
}

export async function getShowBoxData({ tmdbId, mediaType = 'movie', season = null, episode = null, uiToken }) {
  const token = decodeUiToken(uiToken);
  if (!token) return { streams: [], showboxId: null, mediaInfo: null };

  const mediaInfo = await getTMDBDetails(tmdbId, mediaType);
  const proxyUrl =
    mediaType === 'tv' && season && episode
      ? `${DEFAULT_API_BASE}/tv/${tmdbId}/${season}/${episode}?cookie=${encodeURIComponent(token)}`
      : `${DEFAULT_API_BASE}/movie/${tmdbId}?cookie=${encodeURIComponent(token)}`;

  let showboxId = null;
  const streams = [];

  try {
    const resp = await fetch(proxyUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (resp.ok) {
      const data = await resp.json().catch(() => null);
      showboxId = data?.id || data?.mid || data?.data?.id || data?.data?.mid || null;

      if (data?.success && Array.isArray(data.versions)) {
        let baseTitle = mediaInfo.title || `TMDB ${tmdbId}`;
        if (mediaType === 'tv' && season && episode) {
          baseTitle += ` S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
        }
        if (mediaInfo.year) baseTitle += ` (${mediaInfo.year})`;

        for (const version of data.versions) {
          const versionName = version.name || baseTitle;
          const versionSize = version.size || '';
          if (Array.isArray(version.links)) {
            for (const link of version.links) {
              if (!link.url) continue;
              const quality = normalizeQuality(link.quality, versionName);
              if (!quality) continue;

              streams.push({
                engine: 'ShowBox',
                filename: versionName,
                quality,
                size: formatBytes(link.size || versionSize),
                url: link.url,
                headers: null,
              });
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('[ShowBox Worker Error]', err.message);
  }

  // Fallback: resolve showboxId directly via FebBox search if proxy failed
  if (!showboxId && mediaInfo.title) {
    showboxId = await searchFebBoxMidByTitle(
      mediaInfo.title,
      mediaInfo.year,
      mediaType,
      formatCookie(uiToken)
    );
  }

  return { streams, showboxId, mediaInfo };
}

function parseQualityBlocksFromHtml(html) {
  const items = [];
  const blockRegex = /<div[^>]*class=["'][^"']*file_quality[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
  let match;
  while ((match = blockRegex.exec(html)) !== null) {
    const openTag = match[0].slice(0, match[0].indexOf('>') + 1);
    const inner = match[1] || '';

    const urlMatch = openTag.match(/data-url=["']([^"']+)["']/i);
    const qualMatch = openTag.match(/data-quality=["']([^"']+)["']/i);
    const sizeMatch = inner.match(/<[^>]*class=["'][^"']*size[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);

    items.push({
      url: urlMatch ? urlMatch[1].replace(/&amp;/g, '&') : '',
      quality: qualMatch ? qualMatch[1] : '',
      size: sizeMatch ? sizeMatch[1].replace(/<[^>]+>/g, '').trim() : '',
    });
  }
  return items;
}

async function listFebBoxFolder(shareKey, parentId, cookieHeader) {
  const listUrl = `${FEBBOX_ORIGIN}/file/file_share_list?share_key=${encodeURIComponent(shareKey)}&pwd=&parent_id=${encodeURIComponent(parentId)}&is_html=0`;
  const resp = await fetch(listUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${FEBBOX_ORIGIN}/share/${shareKey}`,
      Cookie: cookieHeader,
    },
  });
  const json = await resp.json().catch(() => null);
  return json?.data?.file_list || [];
}

export async function getFebBoxStreams({ showboxId, mediaType, season, episode, uiToken }) {
  if (!showboxId || !uiToken) return [];
  const cookieHeader = formatCookie(uiToken);
  const streams = [];

  try {
    const boxType = mediaType === 'tv' ? 2 : 1;
    const sharePageUrl = `${FEBBOX_ORIGIN}/mbp/to_share_page?box_type=${boxType}&mid=${showboxId}&json=1`;
    const shareRes = await fetch(sharePageUrl, {
      headers: { 'User-Agent': USER_AGENT, Cookie: cookieHeader },
    }).then((r) => r.json()).catch(() => null);

    if (!shareRes || shareRes.code !== 1 || !shareRes.data) return [];
    const shareLink = shareRes.data.share_link || shareRes.data.shareLink;
    if (!shareLink) return [];

    const shareKeyMatch = shareLink.match(/febbox\.com\/share\/([A-Za-z0-9_-]+)/i);
    const shareKey = shareKeyMatch ? shareKeyMatch[1] : shareLink.split('/').pop();
    if (!shareKey) return [];

    const topList = await listFebBoxFolder(shareKey, 0, cookieHeader);
    let targetFiles = [];

    if (mediaType === 'movie') {
      targetFiles = topList.filter((f) => !f.is_dir && isLikelyVideo(f.file_name || f.name));
      if (targetFiles.length === 0) {
        const subFolders = topList.filter((f) => f.is_dir || f.type === 'folder');
        for (const folder of subFolders) {
          const subFiles = await listFebBoxFolder(shareKey, folder.fid, cookieHeader);
          targetFiles.push(...subFiles.filter((f) => !f.is_dir && isLikelyVideo(f.file_name || f.name)));
        }
      }
    } else {
      const seasonRegex = /(?:season|s)[^0-9]{0,3}0*(\d+)\b/i;
      const seasonFolder = topList.find((f) => {
        if (!f.is_dir && f.type !== 'folder') return false;
        const m = seasonRegex.exec(f.file_name || f.name || '');
        return m && Number(m[1]) === Number(season);
      });

      let candidateFiles = topList;
      if (seasonFolder) {
        candidateFiles = await listFebBoxFolder(shareKey, seasonFolder.fid, cookieHeader);
      }

      targetFiles = candidateFiles.filter(
        (f) => !f.is_dir && isLikelyVideo(f.file_name || f.name) && matchesEpisode(f.file_name || f.name, season, episode)
      );
    }

    for (const file of targetFiles) {
      const fileName = file.file_name || file.name || 'FebBox_Stream.mkv';
      const qualUrl = `${FEBBOX_ORIGIN}/console/video_quality_list?fid=${encodeURIComponent(file.fid)}&share_key=${encodeURIComponent(shareKey)}`;
      const qualRes = await fetch(qualUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'X-Requested-With': 'XMLHttpRequest',
          Referer: `${FEBBOX_ORIGIN}/share/${shareKey}`,
          Cookie: cookieHeader,
        },
      }).then((r) => r.json()).catch(() => null);

      const html = qualRes && typeof qualRes.html === 'string' ? qualRes.html : '';
      if (!html) continue;

      const parsedBlocks = parseQualityBlocksFromHtml(html);
      for (const block of parsedBlocks) {
        if (!block.url) continue;
        const quality = normalizeQuality(block.quality, fileName);
        if (!quality) continue;

        streams.push({
          engine: 'FebBox',
          filename: fileName,
          quality,
          size: block.size || file.size || '',
          url: block.url,
          headers: {
            Accept: '*/*',
            Referer: `${FEBBOX_ORIGIN}/`,
            'User-Agent': USER_AGENT,
          },
        });
      }
    }
  } catch (err) {
    console.error('[FebBox Worker Error]', err.message);
  }

  return streams;
}
