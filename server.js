'use strict';

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { checkFebBoxCookie, getFebBoxStreams } = require('./engines/febboxEngine');
const { getShowBoxData } = require('./engines/showboxEngine');

const app = express();
app.use(cors());
app.use(express.json());

const TMDB_API_KEY = '439c478a771f35c05022f9feabcca01c';

// Strict Quality Priority: ORG FILE -> 4K -> 1080p -> 720p -> 360p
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
    return JSON.parse(Buffer.from(str, 'base64url').toString('utf8'));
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

  // Kept strictly as Multi Language per user specification
  const languageTag = 'Multi Language';
  const sourceTag = label ? `ShowFeb • ${engine} (${label})` : `ShowFeb • ${engine}`;

  return { filename, quality, size, engine, rip, codec, hdr, audio, ext, languageTag, sourceTag };
}

/**
 * 6 Distinct Stream Formatters
 */
function formatStream(raw, label, style = 'showfeb') {
  const m = extractStreamMeta(raw, label);

  // 1. ShowFeb Signature (Default)
  if (style === 'showfeb') {
    const specs = [m.rip, m.codec, ...m.hdr, ...m.audio].filter(Boolean).join(' • ');
    const lines = [
      `📄 ${m.filename}`,
      specs ? `🎞️ ${specs}` : null,
      `🌐 ${m.languageTag}${m.size ? `  |  💾 ${m.size}` : ''}`,
      `⚡ Engine: ${m.sourceTag}`,
    ].filter(Boolean);
    return {
      name: `ShowFeb [${m.quality}]`,
      title: lines.join('\n'),
    };
  }

  // 2. PawPlay OTT Style
  if (style === 'pawplay') {
    const tags = [m.quality, m.rip, m.codec, m.ext].filter(Boolean);
    const lines = [
      `🍿 ${m.filename}`,
      `🎞️ ${tags.join(' • ')}`,
      `🎧 Audio: ${m.languageTag}`,
      `🚀 Source: ${m.sourceTag}${m.size ? ` • 💾 ${m.size}` : ''}`,
    ];
    return {
      name: `🎬 ${m.engine} • ${m.quality}`,
      title: lines.join('\n'),
    };
  }

  // 3. Core Nexus Uniform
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
    return {
      name: `🖥️ ${m.quality} ⚡ ${m.engine.toUpperCase()}`,
      title: lines.join('\n'),
    };
  }

  // 4. RB3 Clean V4
  if (style === 'rb3') {
    const videoLine = [...m.hdr, m.codec, m.ext].filter(Boolean).join(' • ');
    const audioLine = [...m.audio, m.languageTag].filter(Boolean).join(' • ');
    const lines = [
      `📁 ${m.filename}`,
      videoLine ? `🎬 ${videoLine}` : null,
      `🔮 ${audioLine}`,
      `${m.size ? `💾 ${m.size}` : '💾 Direct'} • 🔍 ${m.sourceTag}`,
    ].filter(Boolean);
    return {
      name: `SF ⚡ ${m.quality}${m.rip ? ` ${m.rip}` : ''}`,
      title: lines.join('\n'),
    };
  }

  // 5. Cinema Card
  if (style === 'cinema') {
    const visualLine = [m.quality, m.rip, m.codec, ...m.hdr].filter(Boolean).join(' · ');
    const soundLine = [...m.audio, m.languageTag].filter(Boolean).join(' · ');
    const foot = [m.size ? `📦 ${m.size}` : null, `💿 ${m.ext}`].filter(Boolean).join('   ');
    const lines = [
      `🎞️ ${visualLine}`,
      `🔊 ${soundLine}`,
      foot,
      `📄 ${m.filename}`,
    ].filter(Boolean);
    return {
      name: `🎬 ${m.sourceTag}`,
      title: lines.join('\n'),
    };
  }

  // 6. Minimalist Pro
  const compactMeta = [m.size, m.codec, m.languageTag, m.engine].filter(Boolean).join(' | ');
  return {
    name: `${m.quality} • ${m.engine}`,
    title: `${m.filename}\n${compactMeta}`,
  };
}

// API Endpoint to Check UI Cookie Validity
app.post('/api/check-cookie', async (req, res) => {
  const { cookie } = req.body || {};
  const result = await checkFebBoxCookie(cookie);
  res.json(result);
});

// Configure Page (White/Red for ShowBox, White/Blue for FebBox, Dual Gradient for Both)
app.get(['/', '/configure', '/:config/configure'], (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ShowFeb — Addon Configuration</title>
  <style>
    :root {
      --bg-page: #f4f7fb;
      --card-bg: #ffffff;
      --text-main: #0f172a;
      --text-muted: #475569;
      --border-subtle: #e2e8f0;
      --accent-primary: #2563eb;
      --accent-secondary: #dc2626;
      --accent-gradient: linear-gradient(90deg, #dc2626 0%, #2563eb 100%);
      --badge-bg: #eff6ff;
      --badge-text: #1d4ed8;
    }

    /* Theme: FebBox Only (White & Blue) */
    body.theme-febbox {
      --bg-page: #f0f6ff;
      --accent-primary: #1d4ed8;
      --accent-gradient: linear-gradient(90deg, #2563eb 0%, #0284c7 100%);
      --badge-bg: #dbeafe;
      --badge-text: #1e40af;
    }

    /* Theme: ShowBox Only (White & Red) */
    body.theme-showbox {
      --bg-page: #fff5f5;
      --accent-primary: #dc2626;
      --accent-gradient: linear-gradient(90deg, #dc2626 0%, #e11d48 100%);
      --badge-bg: #fee2e2;
      --badge-text: #991b1b;
    }

    /* Theme: Both Engines (White + Red-to-Blue Dual) */
    body.theme-both {
      --bg-page: linear-gradient(135deg, #fff5f5 0%, #ffffff 50%, #eff6ff 100%);
      --accent-primary: #2563eb;
      --accent-gradient: linear-gradient(90deg, #dc2626 0%, #7c3aed 50%, #2563eb 100%);
      --badge-bg: #f3e8ff;
      --badge-text: #5b21b6;
    }

    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg-page);
      color: var(--text-main);
      min-height: 100vh;
      margin: 0;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding: 36px 16px;
      transition: background 0.35s ease;
    }

    .card {
      background: var(--card-bg);
      border: 1px solid var(--border-subtle);
      border-radius: 16px;
      padding: 28px;
      max-width: 520px;
      width: 100%;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
      position: relative;
      overflow: hidden;
    }

    .card::before {
      content: "";
      position: absolute;
      top: 0; left: 0; right: 0;
      height: 5px;
      background: var(--accent-gradient);
    }

    .header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
    }

    h1 {
      margin: 0;
      font-size: 1.55rem;
      font-weight: 800;
      letter-spacing: -0.02em;
    }

    .brand-show { color: #dc2626; }
    .brand-feb { color: #2563eb; }

    .lang-pill {
      background: var(--badge-bg);
      color: var(--badge-text);
      font-size: 0.75rem;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(0,0,0,0.06);
    }

    p.subtitle {
      margin: 0 0 22px;
      font-size: 0.9rem;
      color: var(--text-muted);
    }

    .section-group {
      margin-bottom: 20px;
    }

    label.field-label {
      display: block;
      font-size: 0.85rem;
      font-weight: 700;
      margin-bottom: 8px;
      color: var(--text-main);
    }

    /* Engine 3-Step Slider */
    .slider-container {
      background: #f8fafc;
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 14px;
    }

    .slider-labels {
      display: flex;
      justify-content: space-between;
      font-size: 0.82rem;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .lbl-show { color: #dc2626; cursor: pointer; }
    .lbl-both { color: #6d28d9; cursor: pointer; }
    .lbl-feb { color: #2563eb; cursor: pointer; }

    input[type="range"].engine-slider {
      -webkit-appearance: none;
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: linear-gradient(90deg, #dc2626 0%, #8b5cf6 50%, #2563eb 100%);
      outline: none;
      cursor: pointer;
    }

    input[type="range"].engine-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #ffffff;
      border: 3px solid #0f172a;
      box-shadow: 0 2px 6px rgba(0,0,0,0.25);
      cursor: pointer;
    }

    /* Fallback Selector */
    .fallback-box {
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px dashed var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.83rem;
    }

    .fallback-box select {
      width: auto;
      padding: 6px 10px;
      font-size: 0.82rem;
      margin: 0;
    }

    /* Red-to-Blue Gradient Cookie Password Box */
    .cookie-row {
      display: flex;
      gap: 8px;
      align-items: stretch;
    }

    .gradient-input-wrap {
      flex: 1;
      position: relative;
      border-radius: 10px;
      padding: 2px;
      background: linear-gradient(90deg, #dc2626 0%, #2563eb 100%);
    }

    .gradient-input-wrap input {
      width: 100%;
      border: none;
      border-radius: 8px;
      padding: 10px 58px 10px 12px;
      font-size: 0.95rem;
      font-weight: 600;
      background: #ffffff;
      outline: none;
      /* Red to Blue gradient text effect for entered cookie */
      background-image: linear-gradient(90deg, #dc2626, #2563eb);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      caret-color: #2563eb;
    }

    .gradient-input-wrap input::placeholder {
      color: #94a3b8;
      -webkit-text-fill-color: #94a3b8;
    }

    .vis-btn {
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      color: #334155;
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
    }

    .check-btn {
      padding: 0 14px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #0f172a;
      font-weight: 700;
      font-size: 0.84rem;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.2s;
    }

    .check-btn:hover {
      background: #e2e8f0;
    }

    .cookie-status {
      margin-top: 6px;
      font-size: 0.8rem;
      font-weight: 600;
      min-height: 18px;
    }
    .status-ok { color: #16a34a; }
    .status-err { color: #dc2626; }
    .status-wait { color: #2563eb; }

    input[type="text"].std-input, select.std-select {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: var(--text-main);
      font-size: 0.92rem;
      outline: none;
    }

    input[type="text"].std-input:focus, select.std-select:focus {
      border-color: var(--accent-primary);
    }

    .preview-card {
      background: #f8fafc;
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 14px;
      margin-bottom: 20px;
    }

    .preview-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }

    .preview-badge {
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--accent-primary);
    }

    .quality-chain {
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--text-muted);
    }

    .preview-name {
      font-weight: 800;
      font-size: 0.95rem;
      color: #0f172a;
      margin-bottom: 5px;
    }

    .preview-title {
      font-size: 0.82rem;
      color: #334155;
      white-space: pre-line;
      line-height: 1.48;
    }

    .generate-btn {
      width: 100%;
      padding: 13px;
      border: none;
      border-radius: 10px;
      background: var(--accent-gradient);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.98rem;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.25);
      transition: opacity 0.2s;
    }

    .generate-btn:hover { opacity: 0.93; }

    .result-area {
      margin-top: 20px;
      display: none;
      padding-top: 16px;
      border-top: 1px solid var(--border-subtle);
    }

    .url-box {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px;
      font-family: monospace;
      font-size: 0.8rem;
      word-break: break-all;
      color: #0f172a;
      margin-bottom: 10px;
    }

    .action-row {
      display: flex;
      gap: 8px;
    }

    .secondary-btn {
      flex: 1;
      padding: 10px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      font-weight: 700;
      font-size: 0.88rem;
      cursor: pointer;
      text-align: center;
      text-decoration: none;
    }

    .secondary-btn:hover { background: #f1f5f9; }
  </style>
</head>
<body class="theme-both">
  <div class="card">
    <div class="header-row">
      <h1><span class="brand-show">Show</span><span class="brand-feb">Feb</span></h1>
      <span class="lang-pill">🌐 Multi Language</span>
    </div>
    <p class="subtitle">Dual-engine ShowBox &amp; FebBox Stremio/Nuvio addon with automatic fallback and strict quality hierarchy.</p>

    <!-- Engine Selector Slider & Fallback -->
    <div class="section-group">
      <label class="field-label">Engine Mode &amp; Fallback</label>
      <div class="slider-container">
        <div class="slider-labels">
          <span class="lbl-show" onclick="setSlider(0)">ShowBox</span>
          <span class="lbl-both" onclick="setSlider(1)">Both (Primary + Fallback)</span>
          <span class="lbl-feb" onclick="setSlider(2)">FebBox</span>
        </div>
        <input type="range" id="engineSlider" class="engine-slider" min="0" max="2" step="1" value="1" oninput="onEngineChange()" />

        <div class="fallback-box" id="fallbackRow">
          <span><strong>Fallback Order:</strong></span>
          <select id="fallbackOrder" class="std-select" onchange="updatePreview()">
            <option value="febbox-first">FebBox Primary → ShowBox Fallback</option>
            <option value="showbox-first">ShowBox Primary → FebBox Fallback</option>
          </select>
        </div>
      </div>
    </div>

    <!-- UI Cookie Password Field with Red-to-Blue Gradient + Check Button -->
    <div class="section-group">
      <label class="field-label" for="uiCookie">FebBox / ShowBox UI Cookie</label>
      <div class="cookie-row">
        <div class="gradient-input-wrap">
          <input type="password" id="uiCookie" placeholder="Paste ui=... cookie here" autocomplete="off" />
          <button type="button" class="vis-btn" id="visBtn" onclick="toggleCookieVis()">Show</button>
        </div>
        <button type="button" class="check-btn" onclick="verifyCookie()">Check Cookie</button>
      </div>
      <div class="cookie-status" id="cookieStatus"></div>
    </div>

    <!-- Optional Custom Addon Label -->
    <div class="section-group">
      <label class="field-label" for="addonLabel">Custom Addon Label (Optional)</label>
      <input type="text" id="addonLabel" class="std-input" placeholder="e.g. Main Account or VIP" oninput="updatePreview()" />
    </div>

    <!-- 6 Stream Formatters -->
    <div class="section-group">
      <label class="field-label" for="formatter">Stream Card Formatter (6 Styles)</label>
      <select id="formatter" class="std-select" onchange="updatePreview()">
        <option value="showfeb">1. ShowFeb Signature (Balanced &amp; Clean)</option>
        <option value="pawplay">2. PawPlay OTT Style (Badges &amp; Source)</option>
        <option value="nexus">3. Core Nexus Uniform (Bold Header &amp; Icons)</option>
        <option value="rb3">4. RB3 Clean V4 (Compact Spec Lines)</option>
        <option value="cinema">5. Cinema Card (Visual, Audio &amp; File Meta)</option>
        <option value="minimal">6. Minimalist Pro (Two-Line Ultra Clean)</option>
      </select>
    </div>

    <!-- Live Formatter & Quality Order Preview -->
    <div class="preview-card">
      <div class="preview-header">
        <span class="preview-badge">Live Stream Preview</span>
        <span class="quality-chain">Order: ORG FILE → 4K → 1080p → 720p → 360p</span>
      </div>
      <div class="preview-name" id="prevName"></div>
      <div class="preview-title" id="prevTitle"></div>
    </div>

    <button type="button" class="generate-btn" onclick="generateManifest()">Generate ShowFeb Addon Link</button>

    <div class="result-area" id="resultArea">
      <label class="field-label">Manifest URL</label>
      <div class="url-box" id="manifestUrl"></div>
      <div class="action-row">
        <button type="button" class="secondary-btn" onclick="copyManifest()">Copy Manifest URL</button>
        <a id="stremioInstallBtn" class="secondary-btn" href="#">Install in Stremio</a>
      </div>
    </div>
  </div>

  <script>
    function setSlider(val) {
      document.getElementById('engineSlider').value = val;
      onEngineChange();
    }

    function getEngineMode() {
      const v = Number(document.getElementById('engineSlider').value);
      if (v === 0) return 'showbox';
      if (v === 2) return 'febbox';
      return 'both';
    }

    function onEngineChange() {
      const mode = getEngineMode();
      document.body.className = 'theme-' + mode;
      document.getElementById('fallbackRow').style.display = mode === 'both' ? 'flex' : 'none';
      updatePreview();
    }

    function toggleCookieVis() {
      const inp = document.getElementById('uiCookie');
      const btn = document.getElementById('visBtn');
      if (inp.type === 'password') {
        inp.type = 'text';
        btn.textContent = 'Hide';
      } else {
   
