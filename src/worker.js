import { checkFebBoxCookie, getFebBoxStreams, getShowBoxData } from './engines.js';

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

async function resolveTmdbId(rawId, stremioType) {
  if (rawId.startsWith('tmdb:')) return rawId.split(':')[1];
  try {
    const url = `https://api.themoviedb.org/3/find/${encodeURIComponent(rawId)}?api_key=${TMDB_API_KEY}&external_source=imdb_id`;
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

function renderConfigureHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ShowFeb — Configure</title>
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --accent-hover: #1d4ed8;
    }
    body.theme-showbox {
      --bg: #fffafa;
      --accent: #dc2626;
      --accent-soft: #fef2f2;
      --accent-hover: #b91c1c;
    }
    body.theme-febbox {
      --bg: #f8fbff;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --accent-hover: #1d4ed8;
    }
    body.theme-both {
      --bg: #f8fafc;
      --accent: #2563eb;
      --accent-soft: #f1f5f9;
      --accent-hover: #1d4ed8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      justify-content: center;
    }
    .panel {
      width: 100%;
      max-width: 500px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.05);
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    h1 {
      margin: 0;
      font-size: 1.45rem;
      font-weight: 800;
    }
    .show-txt { color: #dc2626; }
    .feb-txt { color: #2563eb; }
    .lang-tag {
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid var(--border);
      font-size: 0.75rem;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
    }
    .sub {
      margin: 0 0 20px;
      font-size: 0.88rem;
      color: var(--muted);
    }
    .group { margin-bottom: 18px; }
    label {
      display: block;
      font-size: 0.84rem;
      font-weight: 700;
      margin-bottom: 7px;
    }
    .slider-box {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
    }
    .slider-heads {
      display: flex;
      justify-content: space-between;
      font-size: 0.8rem;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .h-show { color: #dc2626; cursor: pointer; }
    .h-both { color: #334155; cursor: pointer; }
    .h-feb { color: #2563eb; cursor: pointer; }
    input[type="range"] {
      width: 100%;
      accent-color: var(--accent);
      cursor: pointer;
    }
    .fallback-row {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
    }
    .fallback-row select {
      width: auto;
      margin: 0;
      padding: 6px 10px;
      font-size: 0.8rem;
    }
    .cookie-wrap {
      display: flex;
      gap: 8px;
    }
    .pw-box {
      position: relative;
      flex: 1;
    }
    .pw-box input {
      padding-right: 56px;
      margin-bottom: 0;
    }
    .show-btn {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      border: 1px solid var(--border);
      background: #f8fafc;
      color: var(--text);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-check {
      border: 1px solid var(--accent);
      background: #ffffff;
      color: var(--accent);
      border-radius: 8px;
      padding: 0 14px;
      font-weight: 700;
      font-size: 0.82rem;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-check:hover {
      background: var(--accent-soft);
    }
    .status {
      margin-top: 6px;
      font-size: 0.8rem;
      font-weight: 600;
      min-height: 16px;
    }
    .ok { color: #15803d; }
    .err { color: #dc2626; }
    .wait { color: #2563eb; }
    input.ctrl, select.ctrl {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #ffffff;
      color: var(--text);
      font-size: 0.9rem;
    }
    .preview {
      background: var(--accent-soft);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 18px;
    }
    .preview-top {
      display: flex;
      justify-content: space-between;
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .preview-name {
      font-size: 0.92rem;
      font-weight: 800;
      margin-bottom: 4px;
    }
    .preview-title {
      font-size: 0.8rem;
      white-space: pre-line;
      line-height: 1.45;
      color: #334155;
    }
    .btn-gen {
      width: 100%;
      padding: 12px;
      border: none;
      border-radius: 8px;
      background: var(--accent);
      color: #ffffff;
      font-size: 0.94rem;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-gen:hover {
      background: var(--accent-hover);
    }
    .out {
      display: none;
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }
    .url-out {
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      font-family: monospace;
      font-size: 0.78rem;
      word-break: break-all;
      margin-bottom: 10px;
    }
    .out-actions {
      display: flex;
      gap: 8px;
    }
    .btn-sec {
      flex: 1;
      padding: 9px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #ffffff;
      color: var(--text);
      font-weight: 700;
      font-size: 0.84rem;
      cursor: pointer;
      text-align: center;
      text-decoration: none;
    }
  </style>
</head>
<body class="theme-both">
  <div class="panel">
    <div class="top">
      <h1><span class="show-txt">Show</span><span class="feb-txt">Feb</span></h1>
      <span class="lang-tag">Multi Language</span>
    </div>
    <p class="sub">White/Red ShowBox &amp; White/Blue FebBox addon with fallback and strict quality sort.</p>

    <div class="group">
      <label>Engine Selection &amp; Fallback</label>
      <div class="slider-box">
        <div class="slider-heads">
          <span class="h-show" id="pickShow">ShowBox</span>
          <span class="h-both" id="pickBoth">Both</span>
          <span class="h-feb" id="pickFeb">FebBox</span>
        </div>
        <input type="range" id="engineRange" min="0" max="2" step="1" value="1" />
        <div class="fallback-row" id="fallbackWrap">
          <span>Fallback Priority:</span>
          <select class="ctrl" id="fallbackSelect">
            <option value="febbox-first">FebBox Primary -> ShowBox Fallback</option>
            <option value="showbox-first">ShowBox Primary -> FebBox Fallback</option>
          </select>
        </div>
      </div>
    </div>

    <div class="group">
      <label for="cookieInput">UI Cookie</label>
      <div class="cookie-wrap">
        <div class="pw-box">
          <input class="ctrl" type="password" id="cookieInput" placeholder="Paste ui=... cookie" autocomplete="off" />
          <button type="button" class="show-btn" id="togglePwBtn">Show</button>
        </div>
        <button type="button" class="btn-check" id="checkCookieBtn">Check Cookie</button>
      </div>
      <div class="status" id="cookieMsg"></div>
    </div>

    <div class="group">
      <label for="labelInput">Addon Label (Optional)</label>
      <input class="ctrl" type="text" id="labelInput" placeholder="Optional label" />
    </div>

    <div class="group">
      <label for="fmtSelect">Formatter (6 Styles)</label>
      <select class="ctrl" id="fmtSelect">
        <option value="showfeb">1. ShowFeb Signature</option>
        <option value="pawplay">2. PawPlay OTT Style</option>
        <option value="nexus">3. Core Nexus Uniform</option>
        <option value="rb3">4. RB3 Clean V4</option>
        <option value="cinema">5. Cinema Card</option>
        <option value="minimal">6. Minimalist Pro</option>
      </select>
    </div>

    <div class="preview">
      <div class="preview-top">
        <span>PREVIEW</span>
        <span>ORG FILE -> 4K -> 1080p -> 720p -> 360p</span>
      </div>
      <div class="preview-name" id="prevName"></div>
      <div class="preview-title" id="prevTitle"></div>
    </div>

    <button type="button" class="btn-gen" id="generateBtn">Generate Addon Link</button>

    <div class="out" id="outBox">
      <label>Manifest URL</label>
      <div class="url-out" id="urlText"></div>
      <div class="out-actions">
        <button type="button" class="btn-sec" id="copyBtn">Copy URL</button>
        <a class="btn-sec" id="stremioLink" href="#">Open Stremio</a>
      </div>
    </div>
  </div>

  <script>
    (function () {
      const rangeEl = document.getElementById('engineRange');
      const fallbackWrap = document.getElementById('fallbackWrap');
      const fallbackSelect = document.getElementById('fallbackSelect');
      const cookieInput = document.getElementById('cookieInput');
      const togglePwBtn = document.getElementById('togglePwBtn');
      const checkCookieBtn = document.getElementById('checkCookieBtn');
      const cookieMsg = document.getElementById('cookieMsg');
      const labelInput = document.getElementById('labelInput');
      const fmtSelect = document.getElementById('fmtSelect');
      const generateBtn = document.getElementById('generateBtn');
      const outBox = document.getElementById('outBox');
      const urlText = document.getElementById('urlText');
      const copyBtn = document.getElementById('copyBtn');
      const stremioLink = document.getElementById('stremioLink');

      function getMode() {
        const v = Number(rangeEl.value);
        if (v === 0) return 'showbox';
        if (v === 2) return 'febbox';
        return 'both';
      }

      function renderPreview() {
        const mode = getMode();
        document.body.className = 'theme-' + mode;
        fallbackWrap.style.display = mode === 'both' ? 'flex' : 'none';

        const activeEngine =
          mode === 'showbox'
            ? 'ShowBox'
            : mode === 'febbox'
            ? 'FebBox'
            : fallbackSelect.value === 'showbox-first'
            ? 'ShowBox'
            : 'FebBox';

        const lbl = labelInput.value.trim();
        const srcTag = lbl ? 'ShowFeb • ' + activeEngine + ' (' + lbl + ')' : 'ShowFeb • ' + activeEngine;
        const file = 'Sample.Movie.2026.ORG.2160p.WEB-DL.DDP5.1.HEVC.mkv';
        const qual = 'ORG FILE';
        const style = fmtSelect.value;

        let name = '';
        let title = '';

        if (style === 'showfeb') {
          name = 'ShowFeb [' + qual + ']';
          title = '📄 ' + file + '\\n🎞️ WEB-DL • HEVC • DDP5.1\\n🌐 Multi Language  |  💾 18.40 GB\\n⚡ Engine: ' + srcTag;
        } else if (style === 'pawplay') {
          name = '🎬 ' + activeEngine + ' • ' + qual;
          title = '🍿 ' + file + '\\n🎞️ ' + qual + ' • WEB-DL • HEVC • MKV\\n🎧 Audio: Multi Language\\n🚀 Source: ' + srcTag + ' • 💾 18.40 GB';
        } else if (style === 'nexus') {
          name = '🖥️ ' + qual + ' ⚡ ' + activeEngine.toUpperCase();
          title = '🚀 INSTANT ✅ ' + activeEngine.toUpperCase() + '\\n🎬 🍿 WEB-DL • HEVC\\n🎛️ 🎶 DDP5.1 • Multi Language\\n📁 ' + file + '\\n💾 18.40 GB  🔍 ' + srcTag;
        } else if (style === 'rb3') {
          name = 'SF ⚡ ' + qual + ' WEB-DL';
          title = '📁 ' + file + '\\n🎬 HEVC • MKV\\n🔮 DDP5.1 • Multi Language\\n💾 18.40 GB • 🔍 ' + srcTag;
        } else if (style === 'cinema') {
          name = '🎬 ' + srcTag;
          title = '🎞️ ' + qual + ' · WEB-DL · HEVC\\n🔊 DDP5.1 · Multi Language\\n📦 18.40 GB   💿 MKV\\n📄 ' + file;
        } else {
          name = qual + ' • ' + activeEngine;
          title = file + '\\n18.40 GB | HEVC | Multi Language | ' + activeEngine;
        }

        document.getElementById('prevName').textContent = name;
        document.getElementById('prevTitle').textContent = title;
      }

      document.getElementById('pickShow').addEventListener('click', function () {
        rangeEl.value = 0;
        renderPreview();
      });
      document.getElementById('pickBoth').addEventListener('click', function () {
        rangeEl.value = 1;
        renderPreview();
      });
      document.getElementById('pickFeb').addEventListener('click', function () {
        rangeEl.value = 2;
        renderPreview();
      });

      rangeEl.addEventListener('input', renderPreview);
      fallbackSelect.addEventListener('change', renderPreview);
      labelInput.addEventListener('input', renderPreview);
      fmtSelect.addEventListener('change', renderPreview);

      togglePwBtn.addEventListener('click', function () {
        const isPw = cookieInput.type === 'password';
        cookieInput.type = isPw ? 'text' : 'password';
        togglePwBtn.textContent = isPw ? 'Hide' : 'Show';
      });

      checkCookieBtn.addEventListener('click', async function () {
        const val = cookieInput.value.trim();
        if (!val) {
          cookieMsg.className = 'status err';
          cookieMsg.textContent = 'Enter a UI cookie first.';
          return;
        }
        cookieMsg.className = 'status wait';
        cookieMsg.textContent = 'Checking cookie...';
        try {
          const resp = await fetch('/api/check-cookie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cookie: val })
          });
          const data = await resp.json();
          cookieMsg.className = 'status ' + (data.valid ? 'ok' : 'err');
          cookieMsg.textContent = (data.valid ? '✅ ' : '❌ ') + (data.message || 'Done');
        } catch (e) {
          cookieMsg.className = 'status err';
          cookieMsg.textContent = '❌ Request failed: ' + e.message;
        }
