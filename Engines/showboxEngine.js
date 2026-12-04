'use strict';

const axios = require('axios');
const CryptoJS = require('crypto-js');
const { normalizeQuality } = require('./febboxEngine');

const TMDB_API_KEY = '439c478a771f35c05022f9feabcca01c';
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const DEFAULT_API_BASE = 'https://id-mapping-api-showbox-proxy.hf.space/api/media';

const WORKING_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'en-US,en;q=0.9',
  'Content-Type': 'application/json',
};

function decodeUiToken(rawToken) {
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
    } catch (_) {
      // Fallback to raw token if not encrypted
    }
  }
  return clean;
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

async function getTMDBDetails(tmdbId, mediaType) {
  const endpoint = mediaType === 'tv' ? 'tv' : 'movie';
  try {
    const resp = await axios.get(`${TMDB_BASE_URL}/${endpoint}/${tmdbId}`, {
      params: { api_key: TMDB_API_KEY },
      timeout: 8000,
    });
    const data = resp.data || {};
    const title = mediaType === 'tv' ? data.name : data.title;
    const releaseDate = mediaType === 'tv' ? data.first_air_date : data.release_date;
    const year = releaseDate ? releaseDate.split('-')[0] : '';
    return { title: title || `TMDB ${tmdbId}`, year };
  } catch (_) {
    return { title: `TMDB ${tmdbId}`, year: '' };
  }
}

/**
 * Fetches ShowBox proxy streams and extracts the underlying ShowBox Media ID (`mid`).
 */
async function getShowBoxData({ tmdbId, mediaType = 'movie', season = null, episode = null, uiToken }) {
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
    const resp = await axios.get(proxyUrl, { headers: WORKING_HEADERS, timeout: 12000 });
    const data = resp.data;
    if (!data) return { streams: [], showboxId: null, mediaInfo };

    showboxId = data.id || data.mid || data.data?.id || data.data?.mid || null;

    if (data.success && Array.isArray(data.versions)) {
      let baseTitle = mediaInfo.title;
      if (mediaType === 'tv' && season && episode) {
        baseTitle += ` S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
      }
      if (mediaInfo.year) baseTitle += ` (${mediaInfo.year})`;

      data.versions.forEach((version) => {
        const versionName = version.name || baseTitle;
        const versionSize = version.size || '';
        if (Array.isArray(version.links)) {
          version.links.forEach((link) => {
            if (!link.url) return;
            const quality = normalizeQuality(link.quality, versionName);
            if (!quality) return;

            streams.push({
              engine: 'ShowBox',
              filename: versionName,
              quality,
              size: formatBytes(link.size || versionSize),
              url: link.url,
              headers: null,
            });
          });
        }
      });
    }
  } catch (err) {
    console.error('[ShowBox Engine Error]', err.message);
  }

  return { streams, showboxId, mediaInfo };
}

module.exports = {
  getShowBoxData,
  decodeUiToken,
};
