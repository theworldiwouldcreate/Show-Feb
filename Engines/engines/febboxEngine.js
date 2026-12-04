'use strict';

const axios = require('axios');
const cheerio = require('cheerio');

const FEBBOX_ORIGIN = 'https://www.febbox.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function formatCookie(rawToken) {
  const clean = String(rawToken || '').trim();
  if (!clean) return '';
  return clean.startsWith('ui=') ? clean : `ui=${clean}`;
}

/**
 * Validates the UI cookie against FebBox's /console/user_cards endpoint.
 */
async function checkFebBoxCookie(rawToken) {
  const cookieHeader = formatCookie(rawToken);
  if (!cookieHeader) {
    return { valid: false, message: 'No UI cookie provided.' };
  }

  try {
    const resp = await axios.get(`${FEBBOX_ORIGIN}/console/user_cards`, {
      headers: {
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        Cookie: cookieHeader,
      },
      timeout: 10000,
      validateStatus: () => true,
    });

    if (resp.status === 401 || resp.status === 403) {
      return { valid: false, message: 'Invalid or expired UI cookie (Unauthorized).' };
    }

    const flow = resp.data && resp.data.data && resp.data.data.flow;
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

function normalizeQuality(rawQuality, fileName = '') {
  const q = String(rawQuality || '').toUpperCase().trim();
  const fn = String(fileName || '').toUpperCase();

  if (q === 'ORG' || q === 'ORIGINAL' || q.includes('ORG')) return 'ORG FILE';
  if (q === '4K' || q === '2160P' || fn.includes('2160P') || fn.includes('4K')) return '4K';
  if (q === '1080P' || q === 'FHD' || fn.includes('1080P')) return '1080p';
  if (q === '720P' || q === 'HD' || fn.includes('720P')) return '720p';
  if (q === '360P' || fn.includes('360P')) return '360p';

  const numMatch = q.match(/(\d{3,4})/);
  if (numMatch) {
    const res = parseInt(numMatch[1], 10);
    if (res >= 2160) return '4K';
    if (res >= 1080) return '1080p';
    if (res >= 720) return '720p';
    if (res >= 360) return '360p';
  }
  return null;
}

function isLikelyVideo(name) {
  return /\.(mp4|mkv|avi|mov|webm|ts)$/i.test(String(name || ''));
}

function matchesEpisode(fileName, season, episode) {
  const s = String(season).padStart(2, '0');
  const e = String(episode).padStart(2, '0');
  const lower = String(fileName || '').toLowerCase();
  return (
    lower.includes(`s${s}e${e}`) ||
    lower.includes(`s${Number(season)}e${Number(episode)}`) ||
    lower.includes(`${Number(season)}x${e}`)
  );
}

/**
 * Resolves streams directly from FebBox shares using a ShowBox media ID.
 */
async function getFebBoxStreams({ showboxId, mediaType, season, episode, uiToken }) {
  if (!showboxId || !uiToken) return [];
  const cookieHeader = formatCookie(uiToken);
  const streams = [];

  try {
    const boxType = mediaType === 'tv' ? 2 : 1;
    const sharePageUrl = `${FEBBOX_ORIGIN}/mbp/to_share_page?box_type=${boxType}&mid=${showboxId}&json=1`;
    const shareRes = await axios.get(sharePageUrl, {
      headers: { 'User-Agent': USER_AGENT, Cookie: cookieHeader },
      timeout: 10000,
    });

    const shareData = shareRes.data;
    if (!shareData || shareData.code !== 1 || !shareData.data) return [];

    const shareLink = shareData.data.share_link || shareData.data.shareLink;
    if (!shareLink) return [];

    const shareKeyMatch = shareLink.match(/febbox\.com\/share\/([A-Za-z0-9_-]+)/i);
    const shareKey = shareKeyMatch ? shareKeyMatch[1] : shareLink.split('/').pop();
    if (!shareKey) return [];

    // List top-level share files/folders
    const listResp = await axios.get(`${FEBBOX_ORIGIN}/file/file_share_list`, {
      params: { share_key: shareKey, pwd: '', parent_id: 0, is_html: 0 },
      headers: {
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Referer: `${FEBBOX_ORIGIN}/share/${shareKey}`,
        Cookie: cookieHeader,
      },
      timeout: 10000,
    });

    const topList = listResp.data?.data?.file_list || [];
    let targetFiles = [];

    if (mediaType === 'movie') {
      targetFiles = topList.filter((f) => !f.is_dir && isLikelyVideo(f.file_name || f.name));
    } else {
      const seasonRegex = /season[^0-9]{0,3}0*(\d+)\b/i;
      const seasonFolder = topList.find((f) => {
        if (!f.is_dir && f.type !== 'folder') return false;
        const m = seasonRegex.exec(f.file_name || f.name || '');
        return m && Number(m[1]) === Number(season);
      });

      let candidateFiles = topList;
      if (seasonFolder) {
        const epResp = await axios.get(`${FEBBOX_ORIGIN}/file/file_share_list`, {
          params: { share_key: shareKey, pwd: '', parent_id: seasonFolder.fid, is_html: 0 },
          headers: {
            'User-Agent': USER_AGENT,
            'X-Requested-With': 'XMLHttpRequest',
            Referer: `${FEBBOX_ORIGIN}/share/${shareKey}`,
            Cookie: cookieHeader,
          },
          timeout: 10000,
        });
        candidateFiles = epResp.data?.data?.file_list || [];
      }

      targetFiles = candidateFiles.filter(
        (f) => !f.is_dir && isLikelyVideo(f.file_name || f.name) && matchesEpisode(f.file_name || f.name, season, episode)
      );
    }

    for (const file of targetFiles) {
      const fileName = file.file_name || file.name || 'FebBox_Stream.mkv';
      const qualResp = await axios.get(`${FEBBOX_ORIGIN}/console/video_quality_list`, {
        params: { fid: file.fid, share_key: shareKey },
        headers: {
          'User-Agent': USER_AGENT,
          'X-Requested-With': 'XMLHttpRequest',
          Referer: `${FEBBOX_ORIGIN}/share/${shareKey}`,
          Cookie: cookieHeader,
        },
        timeout: 10000,
      });

      const html = qualResp.data && typeof qualResp.data.html === 'string' ? qualResp.data.html : '';
      if (!html) continue;

      const $ = cheerio.load(html);
      $('div.file_quality').each((_, el) => {
        const $el = $(el);
        const url = $el.attr('data-url');
        const rawQual = $el.attr('data-quality');
        const sizeText = $el.find('.size').text().trim() || file.size || '';

        // Skip HLS playlists if direct links are preferred, or keep direct files
        if (!url || /\.m3u8(\?|$)/i.test(url)) return;

        const quality = normalizeQuality(rawQual, fileName);
        if (!quality) return;

        streams.push({
          engine: 'FebBox',
          filename: fileName,
          quality,
          size: sizeText,
          url,
          headers: {
            Accept: '*/*',
            Referer: `${FEBBOX_ORIGIN}/`,
            'User-Agent': USER_AGENT,
          },
        });
      });
    }
  } catch (err) {
    console.error('[FebBox Engine Error]', err.message);
  }

  return streams;
}

module.exports = {
  checkFebBoxCookie,
  getFebBoxStreams,
  normalizeQuality,
};
