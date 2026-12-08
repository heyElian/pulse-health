(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const C = {};

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function refreshThemeColors() {
    const dark = isDarkTheme();
    Object.assign(C, dark ? {
      bg: '#000000',
      surface: '#1C1C1E',
      well: '#2C2C2E',
      grid: '#2C2C2E',
      border: '#3A3A3C',
      ink: '#F5F5F7',
      ink2: '#AEAEB2',
      ink3: '#8E8E93',
      red: '#FF453A',
      green: '#30D158',
      blue: '#0A84FF',
      ochre: '#FF9F0A',
      slate: '#D1D1D6',
      barMuted: '#545458',
      hrBand: '#5E2B29',
      dialEmpty: '#2C2C2E',
      brushFill: 'rgba(255, 255, 255, 0.08)',
      ecgMinor: '#2B2022',
      ecgMajor: '#422E31',
      gpxEleFill: '#1B2D42',
      whoNormal: '#152A1E',
      whoMild: '#2B2314',
      sleepDeep: '#084B94',
      sleepRem: '#64D2FF',
      inBed: '#3A3A3C',
      heatEmpty: '#2C2C2E',
    } : {
      bg: '#F2F2F7',
      surface: '#FFFFFF',
      well: '#E5E5EA',
      grid: '#E5E5EA',
      border: '#D1D1D6',
      ink: '#1C1C1E',
      ink2: '#636366',
      ink3: '#8E8E93',
      red: '#FF3B30',
      green: '#34C759',
      blue: '#007AFF',
      ochre: '#FF9500',
      slate: '#2C2C2E',
      barMuted: '#9A978E',
      hrBand: '#DBB7B0',
      dialEmpty: '#E2DFD7',
      brushFill: 'rgba(20, 20, 19, 0.08)',
      ecgMinor: '#F2DFDC',
      ecgMajor: '#DFBFBA',
      gpxEleFill: '#E1E7ED',
      whoNormal: '#EDF8F0',
      whoMild: '#FFF7EA',
      sleepDeep: '#14385B',
      sleepRem: '#5D8AA8',
      inBed: '#D5D2C9',
      heatEmpty: '#E5E5EA',
    });

    const lbl = $('themeLabel');
    const icn = $('themeIcon');
    if (lbl) lbl.textContent = dark ? '浅色' : '深色';
    if (icn) icn.textContent = dark ? '☀' : '◐';
  }

  const state = {
    datasetId: null,
    data: null,
    dailyIndexMap: new Map(),
    sleepMap: new Map(),

    // Global date window
    rangeDays: 30,
    customDateStart: null,
    customDateEnd: null,
    customSlice: null,
    viewDaily: [],
    hoverIdx: null,
    brush: { active: false, startX: 0, currX: 0 },
    privacyMask: true, // privacy-first by default

    // Headphone Studio
    hpGroupMode: 'merged', // 'merged' | 'split'
    hpSelectedKey: '__ALL__',
    hpStartDate: '',
    hpEndDate: '',
    hpQuickRange: 'all',
    hpAggregatedDevices: [],
    hpFilteredDaily: [],
    hpFilteredSessions: [],
    hpMonthlySeries: [],
    hpTrendGranularity: 'day', // 'day' | 'month'
    hpPersona: null,
    hpHourTotals: new Array(24).fill(0),
    hpDialHoverHour: null,
    hpDailyHoverIdx: null,

    // Heatmap & Sleep
    heatmapMetric: 'steps',
    heatmapYear: null,
    heatmapCells: [],
    sleepMode: 'clock',

    // ECG
    ecgList: [],
    ecgCurrent: null,
    ecgOffsetSec: 0,
    ecgSpeedMmS: 25,
    ecgGainMmMv: 10,
    ecgTool: 'caliper',
    ecgCaliper: null,
    ecgDrag: null,

    // Workouts & GPX
    workoutFilter: 'all',
    selectedWorkoutIdx: null,
    gpxData: null,
    gpxView: { zoom: 1, panX: 0, panY: 0, drag: false, lastX: 0, lastY: 0 },
    gpxScrubIdx: null,

    // Audiogram
    audiogramMode: '0',

    // Page View
    currentPage: 'landing', // 'landing' | 'dashboard'
    localFiles: [],
    storyToneIdx: 0,

    // Drawer
    drawerDate: null,
  };

  const fmtNum = (n, dec = 0) => (n == null || Number.isNaN(n)) ? '—' : Number(n).toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });

  function fmtDurSec(sec) {
    if (!sec || sec <= 0) return '0m';
    const hrs = Math.floor(sec / 3600);
    const mins = Math.round((sec % 3600) / 60);
    if (hrs >= 100) return `${fmtNum(hrs)}h ${mins}m`;
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    return `${mins}m`;
  }

  function formatMinToHm(min) {
    if (min == null || min <= 0) return '—';
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function weekdayLabel(dateStr) {
    const dt = new Date(dateStr + 'T12:00:00');
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()] || '';
  }

  function setupHiDPI(canvas, logicalHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || canvas.parentElement.clientWidth || 600;
    const h = logicalHeight || parseInt(canvas.getAttribute('height'), 10) || 150;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  async function safeJson(res) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      throw new Error(clean.slice(0, 220) || `HTTP ${res.status}`);
    }
  }

  async function apiGet(url) {
    const res = await fetch(url);
    const json = await safeJson(res);
    if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  }

  // ---------- Browser-Only IndexedDB Store (Zero Server Persistence) ----------
  const IDB_NAME = 'pulse_health_archive';
  const IDB_STORE = 'bundles';

  function openIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbList() {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => String(b.importedAt).localeCompare(String(a.importedAt))));
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(id) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(bundle) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const record = {
        id: bundle.manifest.id,
        displayName: bundle.manifest.displayName,
        importedAt: bundle.manifest.importedAt,
        dateRange: bundle.manifest.dateRange,
        bundle,
      };
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbClear() {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function switchPage(page) {
    if (page === 'dashboard' && !state.data) {
      openImportModal();
      return;
    }
    state.currentPage = page;
    const isDash = page === 'dashboard';
    $('landingView').classList.toggle('hidden', isDash);
    $('dashboardView').classList.toggle('hidden', !isDash);
    $('datasetSelect').classList.toggle('hidden', !isDash || $('datasetSelect').options.length === 0);
    $('clearLocalDataBtn').classList.toggle('hidden', !isDash || $('datasetSelect').options.length === 0);
    $('privacyBtn').classList.toggle('hidden', !isDash);

    $('pageSwitch').querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.page === page);
    });

    if (isDash && state.data) {
      requestAnimationFrame(() => {
        renderHeroAndLedger();
        drawHpDial();
        drawHpDailyChart();
        renderTimelineAll();
        renderHeatmap();
        renderSleepArch();
        drawEcgCanvas();
        drawEcgMinimap();
        drawGpxMap();
        drawGpxProfile();
        drawAudiogram();
      });
    }
  }

  // ---------- Boot & Local Browser Dataset Discovery ----------
  async function init() {
    bindUIEvents();
    await refreshDatasets(true);
  }

  async function refreshDatasets(autoLoad = false) {
    const records = await idbList();
    const sel = $('datasetSelect');
    sel.innerHTML = '';

    for (const ds of records) {
      const opt = document.createElement('option');
      opt.value = ds.id;
      const span = ds.dateRange ? `${ds.dateRange.min} → ${ds.dateRange.max}` : '';
      opt.textContent = `${ds.displayName} (${span})`;
      sel.appendChild(opt);
    }

    if (autoLoad && records.length > 0) {
      sel.value = records[0].id;
      await applyBundle(records[0].bundle);
    }
  }

  async function loadDataset(id) {
    const rec = await idbGet(id);
    if (rec && rec.bundle) {
      await applyBundle(rec.bundle);
    }
  }

  async function applyBundle(payload) {
    state.datasetId = payload.manifest.id;
    state.data = payload;

    state.dailyIndexMap = new Map();
    (payload.daily || []).forEach((d, idx) => state.dailyIndexMap.set(d.d, idx));

    state.sleepMap = new Map();
    (payload.sleep || []).forEach((s) => state.sleepMap.set(s.date, s));

    state.customSlice = null;
    state.customDateStart = null;
    state.customDateEnd = null;
    $('resetBrushBtn').classList.add('hidden');

    computeViewDaily();
    initHeadphoneStudio();
    renderHeroAndLedger();
    initHeatmapControls();
    renderTimelineAll();
    renderHeatmap();
    renderSleepArch();
    renderEcgList();
    renderWorkoutTable();
    renderAudiogramSection();
    renderGaitSection();

    if (state.viewDaily.length > 0) updateHudForIndex(state.viewDaily.length - 1);
    if (payload.ecgsMeta && payload.ecgsMeta.length > 0) await loadEcg(0);
    const firstGpxIdx = (payload.workouts || []).findIndex((w) => !!w.routeSummary);
    if (firstGpxIdx >= 0) await selectWorkout(firstGpxIdx);
  }

  function computeViewDaily() {
    const all = state.data?.daily || [];
    if (!all.length) {
      state.viewDaily = [];
      return;
    }

    const minAll = all[0].d;
    const maxAll = all[all.length - 1].d;
    $('globalStartDate').min = minAll;
    $('globalStartDate').max = maxAll;
    $('globalEndDate').min = minAll;
    $('globalEndDate').max = maxAll;

    if (state.customSlice) {
      const [a, b] = state.customSlice;
      state.viewDaily = all.slice(Math.max(0, a), Math.min(all.length, b + 1));
    } else if (state.customDateStart && state.customDateEnd) {
      state.viewDaily = all.filter((r) => r.d >= state.customDateStart && r.d <= state.customDateEnd);
    } else if (state.rangeDays === 'all') {
      state.viewDaily = all;
    } else {
      const lastDate = new Date(maxAll + 'T12:00:00');
      const cutoff = new Date(lastDate.getTime() - (Number(state.rangeDays) - 1) * 86400000);
      const cutStr = cutoff.toISOString().slice(0, 10);
      state.viewDaily = all.filter((r) => r.d >= cutStr);
    }

    const vd = state.viewDaily;
    if (vd.length > 0) {
      $('globalStartDate').value = vd[0].d;
      $('globalEndDate').value = vd[vd.length - 1].d;
      $('timelineWindowLabel').textContent = `${vd[0].d} → ${vd[vd.length - 1].d} (${vd.length} 天) · 横向拖拽可放大 · 点击柱条检视当日`;
    }
  }

  // ---------- 01 / Bento Editorial Hero ----------
  function renderHeroAndLedger() {
    const m = state.data.manifest;
    const p = m.profile || {};
    const v = m.latestVitals || {};
    const ecgName = (state.data.ecgsMeta && state.data.ecgsMeta[0] && state.data.ecgsMeta[0].name) || '';

    $('headerExportMeta').textContent =
      `导出 ${m.exportDate ? m.exportDate.slice(0, 16) : '—'} · ${fmtNum(m.counts.records)} 条记录 · 解析 ${m.parseSeconds}s`;

    $('heroTitle').textContent = state.privacyMask
      ? `健康数据概览 · ${m.dateRange.min.slice(0, 4)}–${m.dateRange.max.slice(0, 4)}`
      : `${ecgName || '档案'} 的健康与声景图谱`;
    $('heroSub').textContent = `记录跨度 ${m.dateRange.min} → ${m.dateRange.max} · 共 ${fmtNum(m.counts.records)} 条原始健康记录`;

    const dobTag = state.privacyMask ? 'DOB 已隐藏' : `DOB ${p.dob || '—'}`;
    const sexLabel = p.sex === 'HKBiologicalSexMale' ? '男' : (p.sex === 'HKBiologicalSexFemale' ? '女' : '—');
    const profileTags = [
      `${sexLabel} · ${dobTag}`,
      v.height ? `身高 ${v.height.val} cm` : null,
      v.weight ? `体重 ${v.weight.val} kg` : null,
      v.bmi ? `BMI ${v.bmi.val}` : null,
      `${m.counts.recordTypes} 类指标 / ${m.counts.sources} 个设备源`,
    ].filter(Boolean);
    $('profileTags').innerHTML = profileTags.map((t) => `<span class="tag">${t}</span>`).join('');

    // Hero Card 1: Headphones summary
    const hpDevices = state.hpAggregatedDevices;
    const totalHpSec = hpDevices.reduce((s, d) => s + d.durSec, 0);
    const totalHpHrs = totalHpSec / 3600;
    $('heroHpHours').textContent = fmtNum(totalHpHrs, 1);
    $('heroHpMeta').textContent = `${hpDevices.length} 台耳机设备 · ${fmtNum(hpDevices.reduce((s, d) => s + d.count, 0))} 次采样`;

    const shareColors = [C.ink, C.red, C.blue, C.green, C.ochre, '#8C8A83'];
    const topDevs = hpDevices.slice(0, 5);
    const restSec = Math.max(0, totalHpSec - topDevs.reduce((s, d) => s + d.durSec, 0));
    const segs = topDevs.map((d, i) => ({
      name: d.name,
      pct: totalHpSec > 0 ? (d.durSec / totalHpSec) * 100 : 0,
      color: shareColors[i % shareColors.length],
    }));
    if (restSec > 0 && totalHpSec > 0) {
      segs.push({ name: '其他', pct: (restSec / totalHpSec) * 100, color: '#D2CFC6' });
    }
    $('heroHpBar').innerHTML = segs.map((s) =>
      `<div class="device-share-seg" style="width:${Math.max(1, s.pct).toFixed(2)}%;background:${s.color}" title="${s.name}: ${s.pct.toFixed(1)}%"></div>`
    ).join('');
    $('heroHpTop').textContent = topDevs.slice(0, 3).map((d) => `${d.name} (${fmtDurSec(d.durSec)})`).join(' · ') || '暂无耳机记录';

    // Hero Card 2/3/4: Window averages + Micro Sparklines
    const vd = state.viewDaily;
    const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
    const avgSteps = avg(vd.map((r) => r.steps).filter((x) => x > 0));
    const avgMove = avg(vd.map((r) => r.ringMove ?? r.activeKcal).filter((x) => x > 0));
    const avgHr = avg(vd.map((r) => r.hrAvg).filter((x) => x > 0));
    const avgRhr = avg(vd.map((r) => r.rhr).filter((x) => x > 0));
    const avgHrv = avg(vd.map((r) => r.hrv).filter((x) => x > 0));
    const avgSleep = avg(vd.map((r) => r.sleepMin).filter((x) => x > 0));
    const avgSpo2 = avg(vd.map((r) => r.spo2Avg).filter((x) => x > 0));

    $('heroSteps').textContent = avgSteps ? fmtNum(Math.round(avgSteps)) : '—';
    $('heroMoveTag').textContent = avgMove ? `活动 ${Math.round(avgMove)} kcal/d` : '—';
    $('heroHr').textContent = avgHr ? Math.round(avgHr) : '—';
    $('heroHrvTag').textContent = `${avgRhr ? '静息 ' + Math.round(avgRhr) : ''}${avgHrv ? ' · HRV ' + avgHrv.toFixed(0) + 'ms' : ''}` || '—';
    $('heroSleep').textContent = avgSleep ? (avgSleep / 60).toFixed(1) : '—';
    $('heroSleepTag').textContent = `共 ${m.counts.sleepNights} 晚记录`;

    drawMiniSpark('sparkSteps', vd.slice(-24).map((r) => r.steps || 0), 'bar', C.slate);
    drawMiniSpark('sparkHr', vd.slice(-24).map((r) => r.hrAvg).filter((x) => x != null), 'line', C.red);
    drawMiniSpark('sparkSleep', vd.slice(-24).map((r) => (r.sleepMin || 0) / 60), 'bar', C.blue);

    // Secondary Stat Ribbon
    const ribbonItems = [
      `VO₂max: ${v.vo2Max ? v.vo2Max.val + ' mL/min·kg' : '—'}`,
      `血氧 SpO₂: ${avgSpo2 ? avgSpo2.toFixed(1) + '%' : '—'}`,
      `6 分钟步行: ${v.sixMinWalk ? v.sixMinWalk.val + ' m' : '—'}`,
      `ECG 心电图: ${m.ecgCount} 份`,
      `高心率通知: ${(state.data.events.highHeartRate || []).length} 次`,
      `体能训练: ${m.workoutCount} 次 (${m.routeCount} GPX)`,
    ];
    $('statRibbon').innerHTML = ribbonItems.map((x) => `<span>${x}</span>`).join('');

    renderPoeticStories();

    // Data Notes & Provenance tables
    $('anomaliesStrip').innerHTML = (m.anomalies || []).map((n, idx) =>
      `<div class="note-pill ${idx > 0 ? 'alert' : ''}">${n}</div>`
    ).join('');

    const rtBody = $('recordTypesTable').querySelector('tbody');
    rtBody.innerHTML = Object.entries(m.recordTypes || {}).map(([type, info]) => {
      const short = type.replace('HKQuantityTypeIdentifier', '').replace('HKCategoryTypeIdentifier', '');
      return `<tr>
        <td class="mono" title="${type}">${short}</td>
        <td class="num">${fmtNum(info.count)}</td>
        <td class="mono muted">${info.unit || '—'}</td>
        <td class="mono muted">${info.minDate} → ${info.maxDate}</td>
      </tr>`;
    }).join('');

    const srcBody = $('sourcesTable').querySelector('tbody');
    const totalRecs = Math.max(1, m.counts.records);
    srcBody.innerHTML = Object.entries(m.sources || {}).map(([src, cnt]) => `
      <tr>
        <td>${src}</td>
        <td class="num">${fmtNum(cnt)}</td>
        <td class="num muted">${((cnt / totalRecs) * 100).toFixed(1)}%</td>
      </tr>
    `).join('');
  }

  function renderPoeticStories() {
    const grid = $('storyGrid');
    if (!grid || !state.data) return;
    const all = state.data.daily || [];
    const vd = state.viewDaily || [];
    const m = state.data.manifest;
    const hpDevs = state.hpAggregatedDevices || [];
    const tone = state.storyToneIdx % 3;

    // 1. Headphone story
    const totalHpHrs = hpDevs.reduce((s, d) => s + d.durSec, 0) / 3600;
    const topHp = hpDevs[0];
    const hpSongs = Math.max(1, Math.round(totalHpHrs * 17));
    let hpText = '戴上耳机的每一刻，都是把世界调成自己喜欢的频道。';
    if (totalHpHrs > 0 && topHp) {
      if (tone === 0) {
        hpText = `耳机里藏着 ${fmtNum(totalHpHrs, 0)} 小时的声景与旋律，大约能放完 ${fmtNum(hpSongs)} 首歌；其中「${topHp.name}」陪你走了最远的路（${fmtDurSec(topHp.durSec)}）。`;
      } else if (tone === 1) {
        hpText = `这 ${fmtNum(totalHpHrs, 1)} 小时的耳机陪伴里，那些通勤的风、凌晨的雨和单曲循环，都被「${topHp.name}」安静收好。`;
      } else {
        hpText = `在 ${hpDevs.length} 台声音设备的流转之间，累计 ${fmtNum(totalHpHrs, 0)} 小时的聆听，成了生活最温柔的背景音。`;
      }
    }

    // 2. Movement & distance story
    const totalKm = all.reduce((s, r) => s + (r.distKm || 0), 0);
    const avgStepsArr = vd.map((r) => r.steps).filter((x) => x > 0);
    const avgSteps = avgStepsArr.length ? Math.round(avgStepsArr.reduce((a, b) => a + b, 0) / avgStepsArr.length) : 0;
    const laps = fmtNum(Math.round(totalKm * 2.5));
    let moveText = '每一步都作数，慢走或疾行都在丈量生活。';
    if (totalKm > 0) {
      if (tone === 0) {
        moveText = `累计走过 ${fmtNum(totalKm, 0)} 公里，大约足够绕标准田径场 ${laps} 圈；近来每天平均 ${fmtNum(avgSteps)} 步，风和路途都记得你的脚步。`;
      } else if (tone === 1) {
        moveText = avgSteps >= 7500
          ? `最近维持着日均 ${fmtNum(avgSteps)} 步的轻快节奏，一共走完 ${fmtNum(totalKm, 0)} 公里的山海与街巷。`
          : `最近的步履放缓到日均 ${fmtNum(avgSteps)} 步，累计 ${fmtNum(totalKm, 0)} 公里的旅途里，也允许自己偶尔慢慢停靠。`;
      } else {
        moveText = `${fmtNum(totalKm, 0)} 公里的足迹折算成 ${fmtNum(all.reduce((s, r) => s + (r.steps || 0), 0))} 次落脚，身体比日历更诚实地记住每一天。`;
      }
    }

    // 3. Heart & pulse story
    const rhrs = all.map((r) => r.rhr).filter((x) => x != null);
    const avgRhr = rhrs.length ? Math.round(rhrs.reduce((a, b) => a + b, 0) / rhrs.length) : null;
    const highCnt = (state.data.events.highHeartRate || []).length;
    const ecgCnt = m.ecgCount || 0;
    let heartText = '胸腔里规律的回响，一直在替你守候日常。';
    if (avgRhr != null || ecgCnt > 0) {
      if (tone === 0) {
        heartText = `静息时心脏以约 ${avgRhr ?? '—'} 次/分的节拍平稳跳动；${highCnt > 0 ? `有 ${highCnt} 次心率曾跃上高处，` : ''}那 ${ecgCnt} 份心电图把每一次波澜都细心存证。`;
      } else if (tone === 1) {
        heartText = `不管是安静夜晚的 ${avgRhr ?? '—'} bpm，还是屏幕里留下的 ${ecgCnt} 段波形，都是心脏写给你的私人电报。`;
      } else {
        heartText = `每一次心动都有迹可循：${fmtNum(m.counts.records)} 条健康采样里，记录着你平静与加速交织的呼吸。`;
      }
    }

    // 4. Sleep & night story
    const nights = state.data.sleep || [];
    const avgSleepMin = nights.length ? nights.reduce((s, n) => s + n.asleepMin, 0) / nights.length : 0;
    const bedHrs = nights.map((n) => n.bedRelHr).filter((x) => x != null);
    const avgBedRel = bedHrs.length ? bedHrs.reduce((a, b) => a + b, 0) / bedHrs.length : null;
    const relToClock = (rel) => {
      if (rel == null) return '深夜';
      const totalM = Math.round(((rel + 24) % 24) * 60);
      return `${String(Math.floor(totalM / 60) % 24).padStart(2, '0')}:${String(totalM % 60).padStart(2, '0')}`;
    };
    let sleepText = '愿每个熄灯后的夜晚，都能安稳地把明天接住。';
    if (nights.length > 0) {
      const bedStr = relToClock(avgBedRel);
      const isLate = avgBedRel != null && avgBedRel >= 0.5;
      if (tone === 0) {
        sleepText = `${nights.length} 个夜晚里，你通常在 ${bedStr} 左右合上眼，平均睡足 ${formatMinToHm(avgSleepMin)}。${isLate ? '虽然常把白天延长到凌晨，但梦里还是尽力接住了疲惫。' : '规律的夜色是最好的充电时刻。'}`;
      } else if (tone === 1) {
        sleepText = `平均 ${bedStr} 入眠、共留住 ${nights.length} 晚梦境（均长 ${formatMinToHm(avgSleepMin)}）——愿每个夜深人静，都有好梦与星光作伴。`;
      } else {
        sleepText = `熄灯在 ${bedStr} 前后，身体在 ${formatMinToHm(avgSleepMin)} 的深浅交替里慢慢修复，好让你清晨重新出发。`;
      }
    }

    const cards = [
      ['耳机与声景', hpText],
      ['脚步与远方', moveText],
      ['脉搏与心动', heartText],
      ['夜色与睡眠', sleepText],
    ];
    grid.innerHTML = cards.map(([k, txt]) => `
      <div class="story-item">
        <span class="story-kicker">${k}</span>
        <div class="story-text">${txt}</div>
      </div>
    `).join('');
  }

  function drawMiniSpark(canvasId, values, style, color) {
    const canvas = $(canvasId);
    const { ctx, w, h } = setupHiDPI(canvas, 44);
    ctx.clearRect(0, 0, w, h);
    if (!values.length || values.every((v) => !v || v <= 0)) {
      ctx.fillStyle = C.ink3;
      ctx.font = '11px -apple-system, sans-serif';
      ctx.fillText('当前窗口暂无该项采样，可切换 1Y / 全部', 0, h / 2 + 4);
      return;
    }
    const min = Math.min(...values);
    const max = Math.max(...values, min + 1);

    if (style === 'bar') {
      const bw = Math.max(2, (w / values.length) * 0.65);
      values.forEach((v, i) => {
        const x = (i / values.length) * w;
        const bh = Math.max(2, ((v - 0) / max) * (h - 4));
        ctx.fillStyle = i === values.length - 1 ? C.red : color;
        ctx.fillRect(x, h - bh, bw, bh);
      });
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      values.forEach((v, i) => {
        const x = (i / Math.max(1, values.length - 1)) * (w - 4) + 2;
        const y = h - 4 - ((v - min) / (max - min)) * (h - 8);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  // ---------- 02 / Headphone Listening Studio ----------
  function initHeadphoneStudio() {
    state.hpSelectedKey = '__ALL__';
    state.hpQuickRange = 'all';
    rebuildHeadphoneDeviceList();
    setHeadphoneDateRange('all');
  }

  function getAggregatedHeadphones() {
    const rawDevs = state.data?.headphones?.devices || [];
    if (state.hpGroupMode === 'split') {
      return rawDevs.map((d) => ({
        key: d.key,
        name: d.name,
        sub: d.source,
        durSec: d.durSec,
        count: d.count,
        avgDb: d.avgDb,
        maxDb: d.maxDb,
        minDate: d.minDate.slice(0, 10),
        maxDate: d.maxDate.slice(0, 10),
        matchKeys: new Set([d.key]),
      }));
    }

    // Merge by device name (e.g., all AirPods Pro across phone upgrades)
    const map = new Map();
    for (const d of rawDevs) {
      const gName = d.name || d.source;
      if (!map.has(gName)) {
        map.set(gName, {
          key: 'name:' + gName,
          name: gName,
          sources: new Set([d.source]),
          durSec: 0,
          count: 0,
          weightedDb: 0,
          weight: 0,
          maxDb: d.maxDb,
          minDate: d.minDate.slice(0, 10),
          maxDate: d.maxDate.slice(0, 10),
          matchKeys: new Set(),
        });
      }
      const g = map.get(gName);
      g.sources.add(d.source);
      g.durSec += d.durSec;
      g.count += d.count;
      const w = Math.max(1, d.durSec);
      g.weightedDb += d.avgDb * w;
      g.weight += w;
      if (d.maxDb > g.maxDb) g.maxDb = d.maxDb;
      if (d.minDate.slice(0, 10) < g.minDate) g.minDate = d.minDate.slice(0, 10);
      if (d.maxDate.slice(0, 10) > g.maxDate) g.maxDate = d.maxDate.slice(0, 10);
      g.matchKeys.add(d.key);
    }

    const out = Array.from(map.values()).map((g) => ({
      key: g.key,
      name: g.name,
      sub: Array.from(g.sources).slice(0, 2).join(' · ') + (g.sources.size > 2 ? ` +${g.sources.size - 2}` : ''),
      durSec: g.durSec,
      count: g.count,
      avgDb: g.weight > 0 ? Number((g.weightedDb / g.weight).toFixed(1)) : 0,
      maxDb: g.maxDb,
      minDate: g.minDate,
      maxDate: g.maxDate,
      matchKeys: g.matchKeys,
    }));
    out.sort((a, b) => b.durSec - a.durSec);
    return out;
  }

  function rebuildHeadphoneDeviceList() {
    const devs = getAggregatedHeadphones();
    state.hpAggregatedDevices = devs;
    const totalSec = devs.reduce((s, d) => s + d.durSec, 0);
    const maxDevSec = devs[0]?.durSec || 1;
    $('hpDeviceCountLabel').textContent = `${devs.length} 台设备`;

    const allCard = `
      <button type="button" class="hp-device-card ${state.hpSelectedKey === '__ALL__' ? 'active' : ''}" data-hp-key="__ALL__">
        <div class="hp-dev-top">
          <span class="hp-dev-name">全部耳机设备</span>
          <span class="hp-dev-hrs">${fmtDurSec(totalSec)}</span>
        </div>
        <div class="hp-dev-bar-track"><div class="hp-dev-bar-fill" style="width:100%"></div></div>
        <div class="hp-dev-sub"><span>共 ${devs.length} 台</span><span>100%</span></div>
      </button>
    `;

    const cards = devs.map((d) => {
      const pct = totalSec > 0 ? ((d.durSec / totalSec) * 100).toFixed(1) : '0.0';
      const barPct = Math.max(2, (d.durSec / maxDevSec) * 100).toFixed(1);
      return `
        <button type="button" class="hp-device-card ${state.hpSelectedKey === d.key ? 'active' : ''}" data-hp-key="${d.key}">
          <div class="hp-dev-top">
            <span class="hp-dev-name">${d.name}</span>
            <span class="hp-dev-hrs">${fmtDurSec(d.durSec)}</span>
          </div>
          <div class="hp-dev-bar-track"><div class="hp-dev-bar-fill" style="width:${barPct}%"></div></div>
          <div class="hp-dev-sub">
            <span>${d.sub} · 均 ${d.avgDb} dB</span>
            <span>${pct}%</span>
          </div>
        </button>
      `;
    }).join('');

    const list = $('hpDeviceList');
    list.innerHTML = allCard + cards;
    list.querySelectorAll('.hp-device-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.hpSelectedKey = btn.dataset.hpKey;
        list.querySelectorAll('.hp-device-card').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        if (state.hpQuickRange === 'active') {
          setHeadphoneDateRange('active');
        } else {
          updateHeadphoneStudioView();
        }
      });
    });
  }

  function setHeadphoneDateRange(mode) {
    state.hpQuickRange = mode;
    const devs = state.hpAggregatedDevices;
    const selectedDev = devs.find((d) => d.key === state.hpSelectedKey);
    const allDaily = state.data?.headphones?.daily || [];
    const globalMin = allDaily[0]?.d || state.data?.manifest?.dateRange?.min || '';
    const globalMax = allDaily[allDaily.length - 1]?.d || state.data?.manifest?.dateRange?.max || '';

    const activeMin = selectedDev ? selectedDev.minDate : globalMin;
    const activeMax = selectedDev ? selectedDev.maxDate : globalMax;

    if (mode === 'all') {
      state.hpStartDate = globalMin;
      state.hpEndDate = globalMax;
    } else if (mode === 'active') {
      state.hpStartDate = activeMin;
      state.hpEndDate = activeMax;
    } else {
      const days = Number(mode) || 30;
      const anchor = selectedDev ? activeMax : globalMax;
      const dt = new Date(anchor + 'T12:00:00');
      const startDt = new Date(dt.getTime() - (days - 1) * 86400000);
      state.hpStartDate = startDt.toISOString().slice(0, 10);
      state.hpEndDate = anchor;
    }

    $('hpStartDate').value = state.hpStartDate;
    $('hpEndDate').value = state.hpEndDate;
    updateHeadphoneStudioView();
  }

  function updateHeadphoneStudioView() {
    const devs = state.hpAggregatedDevices;
    const selectedDev = devs.find((d) => d.key === state.hpSelectedKey);
    const matchKeys = selectedDev ? selectedDev.matchKeys : null;

    $('hpSelectedName').textContent = selectedDev ? selectedDev.name : '全部耳机设备';
    $('hpSelectedSpan').textContent = selectedDev
      ? `活跃跨度 ${selectedDev.minDate} → ${selectedDev.maxDate} · 来源 ${selectedDev.sub}`
      : `包含全部 ${devs.length} 台蓝牙与有线耳机设备`;

    const rawDaily = state.data?.headphones?.daily || [];
    const dayMap = new Map();
    const hourTotals = new Array(24).fill(0);
    let totalSec = 0;
    let totalWeightedDb = 0;
    let totalWeight = 0;
    let peakDb = 0;

    for (const row of rawDaily) {
      if (state.hpStartDate && row.d < state.hpStartDate) continue;
      if (state.hpEndDate && row.d > state.hpEndDate) continue;
      if (matchKeys && !matchKeys.has(row.k)) continue;

      totalSec += row.s;
      totalWeightedDb += row.w;
      totalWeight += row.wt;
      if (row.mx > peakDb) peakDb = row.mx;

      if (!dayMap.has(row.d)) {
        dayMap.set(row.d, { d: row.d, durSec: 0, w: 0, wt: 0, mx: 0 });
      }
      const dm = dayMap.get(row.d);
      dm.durSec += row.s;
      dm.w += row.w;
      dm.wt += row.wt;
      if (row.mx > dm.mx) dm.mx = row.mx;

      if (row.h) {
        for (const [hrStr, sec] of Object.entries(row.h)) {
          const hr = Number(hrStr);
          if (hr >= 0 && hr < 24) hourTotals[hr] += sec;
        }
      }
    }

    const filteredDaily = Array.from(dayMap.values()).sort((a, b) => a.d.localeCompare(b.d));
    filteredDaily.forEach((d) => {
      d.avgDb = d.wt > 0 ? Number((d.w / d.wt).toFixed(1)) : 0;
      d.mins = Math.round(d.durSec / 60);
    });

    state.hpFilteredDaily = filteredDaily;
    state.hpHourTotals = hourTotals;

    // Filter continuous sessions (fallback to daily entries if older cached bundle lacks sessions)
    const rawSessions = state.data?.headphones?.sessions || [];
    let filteredSessions = [];
    if (rawSessions.length > 0) {
      for (const s of rawSessions) {
        if (state.hpStartDate && s[0] < state.hpStartDate) continue;
        if (state.hpEndDate && s[0] > state.hpEndDate) continue;
        if (matchKeys && !matchKeys.has(s[1])) continue;
        filteredSessions.push(s);
      }
    } else {
      filteredSessions = filteredDaily.filter((d) => d.durSec >= 60).map((d) => [d.d, '__ALL__', d.durSec]);
    }
    state.hpFilteredSessions = filteredSessions;

    // Monthly series for 'month' granularity
    const mMap = new Map();
    for (const r of filteredDaily) {
      const ym = r.d.slice(0, 7);
      if (!mMap.has(ym)) mMap.set(ym, { ym, durSec: 0, w: 0, wt: 0 });
      const mm = mMap.get(ym);
      mm.durSec += r.durSec;
      mm.w += r.w;
      mm.wt += r.wt;
    }
    state.hpMonthlySeries = Array.from(mMap.values()).sort((a, b) => a.ym.localeCompare(b.ym)).map((m) => ({
      ym: m.ym,
      durSec: m.durSec,
      hours: Number((m.durSec / 3600).toFixed(2)),
      avgDb: m.wt > 0 ? Number((m.w / m.wt).toFixed(1)) : 0,
    }));

    // KPI readouts
    $('hpTotalDur').textContent = fmtDurSec(totalSec);
    const activeDays = filteredDaily.filter((d) => d.durSec > 0).length;
    const avgMinPerDay = activeDays > 0 ? Math.round((totalSec / 60) / activeDays) : 0;
    $('hpDailyAvg').textContent = activeDays > 0 ? `${avgMinPerDay} min (${activeDays}天)` : '—';
    $('hpAvgDb').textContent = totalWeight > 0 ? `${(totalWeightedDb / totalWeight).toFixed(1)} dB` : '—';

    let topHour = 0;
    hourTotals.forEach((v, idx) => { if (v > hourTotals[topHour]) topHour = idx; });
    $('hpPeakAndHour').textContent = peakDb > 0
      ? `${peakDb.toFixed(1)} dB · ${String(topHour).padStart(2, '0')}:00`
      : '—';

    // Weekday peak
    const wdTotals = new Array(7).fill(0);
    filteredDaily.forEach((d) => {
      const dow = new Date(d.d + 'T12:00:00').getDay();
      if (!Number.isNaN(dow)) wdTotals[dow] += d.durSec;
    });
    let topDow = 0;
    wdTotals.forEach((v, idx) => { if (v > wdTotals[topDow]) topDow = idx; });
    const wdNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    $('hpWeekdayPeak').textContent = totalSec > 0
      ? `${wdNames[topDow]}听得最多 · ${String(topHour).padStart(2, '0')}:00–${String((topHour + 1) % 24).padStart(2, '0')}:00 高峰`
      : '—';

    const avgDbVal = totalWeight > 0 ? (totalWeightedDb / totalWeight).toFixed(1) : null;
    const devLabel = selectedDev ? `「${selectedDev.name}」` : '全部耳机';
    const topHrStr = `${String(topHour).padStart(2, '0')}:00`;
    const isNightPeak = topHour >= 22 || topHour <= 5;
    if (totalSec > 0) {
      $('hpPoeticLine').textContent =
        `${devLabel}在这段时光里陪你听过 ${fmtDurSec(totalSec)}（横跨 ${activeDays} 天），` +
        `${isNightPeak ? `你最常在深夜 ${topHrStr} 戴上它` : `白昼与傍晚的 ${topHrStr} 最常听见它的声音`}，` +
        `${avgDbVal ? `平均 ${avgDbVal} dB 的音量刚好留住自己与世界的温柔距离。` : ''}`;
    } else {
      $('hpPoeticLine').textContent = `${devLabel}在当前日期范围内暂未留下声音足迹，试试切换「活跃期」或「全部」。`;
    }

    drawHpDial();
    drawHpDailyChart();
    renderHpSessionGrid(totalSec, activeDays);
    renderHpPersona(totalSec, activeDays, totalWeight > 0 ? totalWeightedDb / totalWeight : 0, filteredSessions);
    renderHpMonthMatrix(matchKeys);
  }

  function renderHpSessionGrid(totalSec, activeDays) {
    const sessions = state.hpFilteredSessions || [];
    const sessCount = sessions.length;
    const sessSum = sessions.reduce((s, x) => s + x[2], 0);
    const avgSessMin = sessCount > 0 ? Math.round((sessSum / sessCount) / 60) : 0;

    let maxSess = null;
    for (const s of sessions) {
      if (!maxSess || s[2] > maxSess[2]) maxSess = s;
    }

    let maxDay = null;
    for (const d of state.hpFilteredDaily || []) {
      if (!maxDay || d.durSec > maxDay.durSec) maxDay = d;
    }

    let spanDays = activeDays;
    if (state.hpStartDate && state.hpEndDate) {
      const t1 = new Date(state.hpStartDate + 'T12:00:00').getTime();
      const t2 = new Date(state.hpEndDate + 'T12:00:00').getTime();
      if (t2 >= t1) spanDays = Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
    }
    const attendPct = spanDays > 0 ? Math.min(100, Math.round((activeDays / spanDays) * 100)) : 0;
    const activeAvgSec = activeDays > 0 ? Math.round(totalSec / activeDays) : 0;

    const cards = [
      ['使用次数', `${fmtNum(sessCount)} 次`, '连续聆听 ≥1 分钟'],
      ['平均每次', `${avgSessMin} 分钟`, '每次连续佩戴'],
      ['最长一次', maxSess ? fmtDurSec(maxSess[2]) : '—', maxSess ? maxSess[0].replaceAll('-', '.') : '—'],
      ['听得最多的一天', maxDay ? fmtDurSec(maxDay.durSec) : '—', maxDay ? maxDay.d.replaceAll('-', '.') : '—'],
      ['使用天数', `${fmtNum(activeDays)} 天`, `占这段时间的 ${attendPct}%`],
      ['使用日平均', activeAvgSec > 0 ? fmtDurSec(activeAvgSec) : '—', '仅统计有听歌的日子'],
    ];

    $('hpSessionGrid').innerHTML = cards.map(([k, v, sub]) => `
      <div class="hp-sess-card">
        <div class="hp-sess-k">${k}</div>
        <div class="hp-sess-v">${v}</div>
        <div class="hp-sess-sub">${sub}</div>
      </div>
    `).join('');
  }

  function renderHpPersona(totalSec, activeDays, avgDb, sessions) {
    const hours = state.hpHourTotals;
    const nightSec = [22, 23, 0, 1, 2, 3, 4].reduce((s, h) => s + (hours[h] || 0), 0);
    const totalHrSec = hours.reduce((a, b) => a + b, 0);
    const nightPct = totalHrSec > 0 ? Math.round((nightSec / totalHrSec) * 100) : 0;

    const sessSum = sessions.reduce((s, x) => s + x[2], 0);
    const avgSessMin = sessions.length > 0 ? Math.round((sessSum / sessions.length) / 60) : 0;

    let spanDays = Math.max(1, activeDays);
    if (state.hpStartDate && state.hpEndDate) {
      const t1 = new Date(state.hpStartDate + 'T12:00:00').getTime();
      const t2 = new Date(state.hpEndDate + 'T12:00:00').getTime();
      if (t2 >= t1) spanDays = Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
    }
    const attendPct = Math.min(100, Math.round((activeDays / spanDays) * 100));

    const isNight = nightPct >= 30;
    const isLong = avgSessMin >= 35;
    const isSteady = attendPct >= 55;
    const isLoud = avgDb >= 70;

    const l1 = isNight ? 'E' : 'D';
    const l2 = isLong ? 'M' : 'S';
    const l3 = isSteady ? 'O' : 'F';
    const l4 = isLoud ? 'V' : 'Q';
    const code = isNight && isLong && isSteady && !isLoud ? 'EMOO' : `${l1}${l2}${l3}${l4}`;

    const catalog = {
      EMOO: ['深夜 emo 人', '一到半夜就循环，听的不是歌，是心事。'],
      EMOV: ['午夜声浪派', '越到深夜音量越足，把情绪全部交给低音和鼓点。'],
      EMFQ: ['夜色漫游者', '不常天天戴上，但只要熬到深夜，耳机就会亮起微光。'],
      DMOQ: ['白昼留声客', '清晨和午后都有稳定的旋律相伴，温和从容地走完每一天。'],
      DMOV: ['日光节拍控', '习惯让响亮的音乐铺满白昼的通勤与运动时刻。'],
      DSOQ: ['轻听日常派', '碎片时间随时戴上又摘下，像给生活随手加了一层轻柔滤镜。'],
      DSFQ: ['随缘拾音人', '想起才连上蓝牙，像在街角恰好遇到喜欢的副歌。'],
    };
    const fallbackTitle = isNight ? '深夜守听人' : '日光聆听者';
    const fallbackQuote = isNight
      ? '世界入睡之后，你的耳机才开始真正苏醒。'
      : '在白昼的间隙里，用恰到好处的音量留住呼吸感。';
    const [title, quote] = catalog[code] || [fallbackTitle, fallbackQuote];

    const axes = [
      { label: '深夜听', valStr: `${nightPct}%`, pct: Math.min(100, nightPct), left: '昼', right: '夜' },
      { label: '平均每次', valStr: `${avgSessMin} 分钟`, pct: Math.min(100, Math.round((avgSessMin / 90) * 100)), left: '短', right: '长' },
      { label: '出勤率', valStr: `${attendPct}%`, pct: attendPct, left: '随缘', right: '天天' },
      { label: '平均音量', valStr: `${avgDb ? Math.round(avgDb) : 0} dB`, pct: Math.max(5, Math.min(100, Math.round(((avgDb - 35) / 60) * 100))), left: '轻', right: '响' },
    ];

    state.hpPersona = { code, title, quote, axes, totalSec, activeDays };
    $('personaCode').textContent = totalSec > 0 ? code : '—';
    $('personaTitle').textContent = totalSec > 0 ? title : '暂无足够数据';
    $('personaQuote').textContent = totalSec > 0 ? quote : '选一段有聆听记录的时间即可生成你的聆听人格。';
    $('personaAxes').innerHTML = axes.map((a) => `
      <div class="axis-row">
        <div class="axis-top"><span>${a.label}</span><strong>${a.valStr}</strong></div>
        <div class="axis-track">
          <div class="axis-fill" style="width:${a.pct}%"></div>
          <span class="axis-thumb" style="left:${a.pct}%"></span>
        </div>
        <div class="axis-ends"><span>${a.left}</span><span>${a.right}</span></div>
      </div>
    `).join('');
  }

  function renderHpMonthMatrix(matchKeys) {
    const rawDaily = state.data?.headphones?.daily || [];
    const daySet = new Set();
    const ymMap = new Map();
    const yearsSet = new Set();

    for (const row of rawDaily) {
      if (matchKeys && !matchKeys.has(row.k)) continue;
      if (row.s <= 0) continue;
      daySet.add(row.d);
      const y = row.d.slice(0, 4);
      const ym = row.d.slice(0, 7);
      yearsSet.add(y);
      ymMap.set(ym, (ymMap.get(ym) || 0) + row.s);
    }

    // Longest consecutive days streak
    const sortedDays = Array.from(daySet).sort();
    let longestStreak = sortedDays.length > 0 ? 1 : 0;
    let curStreak = longestStreak;
    for (let i = 1; i < sortedDays.length; i++) {
      const prev = new Date(sortedDays[i - 1] + 'T12:00:00').getTime();
      const curr = new Date(sortedDays[i] + 'T12:00:00').getTime();
      if (Math.round((curr - prev) / 86400000) === 1) {
        curStreak++;
        if (curStreak > longestStreak) longestStreak = curStreak;
      } else {
        curStreak = 1;
      }
    }
    $('hpStreakLabel').textContent = `${fmtNum(sortedDays.length)} 天有记录 · 最长连续 ${longestStreak} 天`;

    const years = Array.from(yearsSet).sort();
    const maxSec = Math.max(3600, ...Array.from(ymMap.values()));
    const dark = isDarkTheme();
    const colors = dark
      ? ['#2C2C2E', '#193554', '#1F538D', '#0A74DA', '#5AC8FA']
      : ['#EAE8E1', '#C8DDF5', '#87BDF5', '#3B94F7', '#007AFF'];

    let html = '<div class="mm-row"><span></span>' +
      Array.from({ length: 12 }, (_, m) => `<span class="mm-head">${m + 1}</span>`).join('') + '</div>';

    for (const y of years) {
      html += `<div class="mm-row"><span class="mm-year">${y}</span>`;
      for (let m = 1; m <= 12; m++) {
        const mm = String(m).padStart(2, '0');
        const ym = `${y}-${mm}`;
        const sec = ymMap.get(ym) || 0;
        let lv = 0;
        if (sec > 0) {
          const r = sec / maxSec;
          lv = r > 0.75 ? 4 : (r > 0.48 ? 3 : (r > 0.22 ? 2 : 1));
        }
        const hrsStr = sec > 0 ? fmtDurSec(sec) : '无记录';
        html += `<button type="button" class="mm-cell ${sec === 0 ? 'empty' : ''}" data-ym="${ym}" style="background:${colors[lv]}" title="${ym}: ${hrsStr}"></button>`;
      }
      html += '</div>';
    }

    const box = $('hpMonthMatrix');
    box.innerHTML = html;
    box.querySelectorAll('.mm-cell:not(.empty)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ym = btn.dataset.ym;
        const [yy, mm] = ym.split('-').map(Number);
        const lastDay = new Date(yy, mm, 0).getDate();
        state.hpStartDate = `${ym}-01`;
        state.hpEndDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
        $('hpStartDate').value = state.hpStartDate;
        $('hpEndDate').value = state.hpEndDate;
        $('hpQuickRange').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        updateHeadphoneStudioView();
      });
    });
  }

  function exportPersonaPng() {
    const p = state.hpPersona;
    if (!p || p.totalSec <= 0) return;
    const cv = document.createElement('canvas');
    cv.width = 760;
    cv.height = 960;
    const ctx = cv.getContext('2d');
    const dark = isDarkTheme();

    ctx.fillStyle = dark ? '#000000' : '#F2F2F7';
    ctx.fillRect(0, 0, 760, 960);

    // Main rounded iOS card
    ctx.fillStyle = dark ? '#1C1C1E' : '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(40, 44, 680, 872, 32);
    ctx.fill();

    ctx.fillStyle = dark ? '#8E8E93' : '#636366';
    ctx.font = '600 22px -apple-system, sans-serif';
    ctx.fillText('轻脉健康 · 聆听人格报告', 84, 110);

    const devName = $('hpSelectedName').textContent;
    ctx.fillStyle = C.blue;
    ctx.font = '600 22px -apple-system, sans-serif';
    ctx.fillText(`${devName} · ${state.hpStartDate || ''} 至 ${state.hpEndDate || ''}`, 84, 148);

    ctx.fillStyle = dark ? '#F5F5F7' : '#1C1C1E';
    ctx.font = '800 96px -apple-system, sans-serif';
    ctx.fillText(p.code, 84, 275);

    ctx.font = '700 38px -apple-system, sans-serif';
    ctx.fillText(p.title, 84, 336);

    ctx.fillStyle = dark ? '#AEAEB2' : '#636366';
    ctx.font = '24px -apple-system, sans-serif';
    // Simple wrap for quote
    const words = p.quote.split('');
    let line = '';
    let y = 392;
    for (const ch of words) {
      if (ctx.measureText(line + ch).width > 580) {
        ctx.fillText(line, 84, y);
        line = ch;
        y += 36;
      } else {
        line += ch;
      }
    }
    if (line) ctx.fillText(line, 84, y);

    // 4 axes bars
    let ay = 520;
    for (const a of p.axes) {
      ctx.fillStyle = dark ? '#AEAEB2' : '#636366';
      ctx.font = '22px -apple-system, sans-serif';
      ctx.fillText(a.label, 84, ay);
      ctx.fillStyle = dark ? '#F5F5F7' : '#1C1C1E';
      ctx.textAlign = 'right';
      ctx.font = '700 22px -apple-system, sans-serif';
      ctx.fillText(a.valStr, 676, ay);
      ctx.textAlign = 'left';

      ctx.fillStyle = dark ? '#2C2C2E' : '#E5E5EA';
      ctx.beginPath();
      ctx.roundRect(84, ay + 16, 592, 12, 6);
      ctx.fill();

      ctx.fillStyle = C.blue;
      ctx.beginPath();
      ctx.roundRect(84, ay + 16, Math.max(12, 5.92 * a.pct), 12, 6);
      ctx.fill();
      ay += 82;
    }

    ctx.fillStyle = dark ? '#8E8E93' : '#8E8E93';
    ctx.font = '20px -apple-system, sans-serif';
    ctx.fillText(`累计聆听 ${fmtDurSec(p.totalSec)} · 有记录 ${p.activeDays} 天`, 84, 868);

    const a = document.createElement('a');
    a.download = `listening-persona-${p.code}.png`;
    a.href = cv.toDataURL('image/png');
    a.click();
  }

  function drawHpDial() {
    const canvas = $('canvasHpDial');
    const { ctx, w, h } = setupHiDPI(canvas, 230);
    ctx.clearRect(0, 0, w, h);

    const hours = state.hpHourTotals;
    const maxSec = Math.max(60, ...hours);
    const totalSec = hours.reduce((a, b) => a + b, 0);

    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.min(w, h) * 0.37;
    const innerR = outerR * 0.34;

    // Concentric guide rings
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    [innerR, (innerR + outerR) / 2, outerR].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // 24 geometric flat wedges (00:00 at top)
    const sliceAng = (Math.PI * 2) / 24;
    for (let hr = 0; hr < 24; hr++) {
      const a0 = -Math.PI / 2 + hr * sliceAng + 0.02;
      const a1 = -Math.PI / 2 + (hr + 1) * sliceAng - 0.02;
      const ratio = hours[hr] / maxSec;
      const rOut = innerR + ratio * (outerR - innerR);

      ctx.beginPath();
      ctx.arc(cx, cy, rOut, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();

      const isHover = state.hpDialHoverHour === hr;
      const isNight = hr >= 23 || hr < 6;
      ctx.fillStyle = isHover ? C.red : (hours[hr] > 0 ? (isNight ? C.blue : C.slate) : C.dialEmpty);
      ctx.fill();
    }

    // Hour markers around rim (00, 06, 12, 18)
    ctx.fillStyle = C.ink2;
    ctx.font = '10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [[0, '00'], [3, '03'], [6, '06'], [9, '09'], [12, '12'], [15, '15'], [18, '18'], [21, '21']].forEach(([hr, lbl]) => {
      const ang = -Math.PI / 2 + (hr + 0.5) * sliceAng;
      const lr = outerR + 14;
      ctx.fillText(lbl, cx + Math.cos(ang) * lr, cy + Math.sin(ang) * lr);
    });

    // Center readout
    ctx.fillStyle = C.ink;
    ctx.font = '600 12px ui-monospace, Menlo, monospace';
    if (state.hpDialHoverHour != null) {
      const hr = state.hpDialHoverHour;
      const pct = totalSec > 0 ? ((hours[hr] / totalSec) * 100).toFixed(1) : '0';
      ctx.fillText(`${String(hr).padStart(2, '0')}h`, cx, cy - 7);
      ctx.fillStyle = C.ink2;
      ctx.font = '10.5px ui-monospace, Menlo, monospace';
      ctx.fillText(`${fmtDurSec(hours[hr])}`, cx, cy + 7);
      $('hpDialHover').textContent = `${String(hr).padStart(2, '0')}:00–${String(hr).padStart(2, '0')}:59 · ${fmtDurSec(hours[hr])} (${pct}%)`;
    } else {
      ctx.fillText('24H', cx, cy - 6);
      ctx.fillStyle = C.ink3;
      ctx.font = '10px ui-monospace, Menlo, monospace';
      ctx.fillText('蓝=深夜', cx, cy + 8);
    }
  }

  function drawHpDailyChart() {
    const canvas = $('canvasHpDaily');
    const { ctx, w, h } = setupHiDPI(canvas, 230);
    ctx.clearRect(0, 0, w, h);

    if (state.hpTrendGranularity === 'month') {
      const mRows = state.hpMonthlySeries || [];
      if (!mRows.length) {
        ctx.fillStyle = C.ink3;
        ctx.font = '12px sans-serif';
        ctx.fillText('所选时间区间内该耳机无月度记录', 16, 42);
        return;
      }

      const padL = 44; const padR = 16; const padT = 22; const padB = 24;
      const plotW = w - padL - padR; const plotH = h - padT - padB;
      const maxHrs = Math.max(5, ...mRows.map((m) => m.hours));
      const yMax = Math.ceil(maxHrs / 10) * 10;

      ctx.strokeStyle = C.grid;
      ctx.font = '10px ui-monospace, Menlo, monospace';
      ctx.fillStyle = C.ink3;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      [0, yMax / 2, yMax].forEach((hr) => {
        const y = padT + plotH - (hr / yMax) * plotH;
        ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(w - padR, Math.round(y) + 0.5); ctx.stroke();
        ctx.fillText(`${Math.round(hr)}h`, padL - 5, y);
      });

      // Peak month annotation
      let peakIdx = 0;
      mRows.forEach((m, i) => { if (m.durSec > mRows[peakIdx].durSec) peakIdx = i; });
      const peakM = mRows[peakIdx];
      ctx.textAlign = 'right';
      ctx.fillStyle = C.ink2;
      ctx.fillText(`最高 ${fmtDurSec(peakM.durSec)} (${peakM.ym})`, w - padR, 10);

      // Flat bars + smooth curve
      const bw = Math.max(3, Math.min(22, (plotW / mRows.length) * 0.62));
      mRows.forEach((m, i) => {
        const x = padL + ((i + 0.5) / mRows.length) * plotW - bw / 2;
        const bh = Math.max(1, (m.hours / yMax) * plotH);
        ctx.fillStyle = (i === state.hpDailyHoverIdx) ? C.red : (i === peakIdx ? C.blue : C.barMuted);
        ctx.fillRect(x, padT + plotH - bh, bw, bh);
      });

      ctx.strokeStyle = C.blue;
      ctx.lineWidth = 2;
      ctx.beginPath();
      mRows.forEach((m, i) => {
        const x = padL + ((i + 0.5) / mRows.length) * plotW;
        const y = padT + plotH - (m.hours / yMax) * plotH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Peak dot
      const px = padL + ((peakIdx + 0.5) / mRows.length) * plotW;
      const py = padT + plotH - (peakM.hours / yMax) * plotH;
      ctx.fillStyle = C.red;
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = C.ink3;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const step = Math.max(1, Math.floor(mRows.length / 6));
      for (let i = 0; i < mRows.length; i += step) {
        const x = padL + ((i + 0.5) / mRows.length) * plotW;
        ctx.fillText(mRows[i].ym.slice(2), x, padT + plotH + 6);
      }

      if (state.hpDailyHoverIdx != null && mRows[state.hpDailyHoverIdx]) {
        const m = mRows[state.hpDailyHoverIdx];
        $('hpDailyHover').textContent = `${m.ym} · 累计 ${fmtDurSec(m.durSec)} · 均 ${m.avgDb} dB（点击筛选该月）`;
      }
      return;
    }

    const rows = state.hpFilteredDaily;
    if (!rows.length) {
      ctx.fillStyle = C.ink3;
      ctx.font = '12px sans-serif';
      ctx.fillText('所选时间区间内该耳机无聆听记录', 16, 42);
      return;
    }

    const padL = 42;
    const padR = 38;
    const padT = 14;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxMins = Math.max(60, ...rows.map((r) => r.mins));
    const yMax = Math.ceil(maxMins / 60) * 60;

    // Horizontal gridlines (duration minutes)
    ctx.strokeStyle = C.grid;
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [0, yMax / 2, yMax].forEach((m) => {
      const y = padT + plotH - (m / yMax) * plotH;
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(w - padR, Math.round(y) + 0.5); ctx.stroke();
      ctx.fillText(`${Math.round(m)}m`, padL - 5, y);
    });

    // Right axis labels for dB (30..100)
    ctx.textAlign = 'left';
    [40, 70, 100].forEach((db) => {
      const y = padT + plotH - ((db - 30) / 70) * plotH;
      ctx.fillText(`${db}dB`, w - padR + 4, y);
    });

    // Duration bars
    const bw = Math.max(1.5, Math.min(18, (plotW / rows.length) * 0.72));
    rows.forEach((r, i) => {
      const x = padL + ((i + 0.5) / rows.length) * plotW - bw / 2;
      const bh = Math.max(1, (r.mins / yMax) * plotH);
      ctx.fillStyle = (i === state.hpDailyHoverIdx) ? C.red : C.slate;
      ctx.fillRect(x, padT + plotH - bh, bw, bh);
    });

    // Avg dB polyline overlay
    ctx.strokeStyle = C.ochre;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = padL + ((i + 0.5) / rows.length) * plotW;
      const dbClamped = Math.max(30, Math.min(100, r.avgDb || 30));
      const y = padT + plotH - ((dbClamped - 30) / 70) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // X date ticks
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = Math.max(1, Math.floor(rows.length / 6));
    for (let i = 0; i < rows.length; i += step) {
      const x = padL + ((i + 0.5) / rows.length) * plotW;
      ctx.fillText(rows[i].d.slice(2), x, padT + plotH + 6);
    }

    // Hover crosshair
    if (state.hpDailyHoverIdx != null && rows[state.hpDailyHoverIdx]) {
      const r = rows[state.hpDailyHoverIdx];
      const x = padL + ((state.hpDailyHoverIdx + 0.5) / rows.length) * plotW;
      ctx.save();
      ctx.strokeStyle = C.red;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
      ctx.restore();
      $('hpDailyHover').textContent = `${r.d} (${weekdayLabel(r.d)}) · ${fmtDurSec(r.durSec)} · 均 ${r.avgDb} dB · 峰 ${r.mx} dB`;
    }
  }

  function bindHeadphoneEvents() {
    const dialCv = $('canvasHpDial');
    dialCv.addEventListener('pointermove', (e) => {
      const rect = dialCv.getBoundingClientRect();
      const dx = e.clientX - rect.left - rect.width / 2;
      const dy = e.clientY - rect.top - rect.height / 2;
      const dist = Math.hypot(dx, dy);
      const outerR = Math.min(rect.width, rect.height) * 0.42;
      if (dist > 12 && dist <= outerR) {
        let ang = Math.atan2(dy, dx) + Math.PI / 2;
        if (ang < 0) ang += Math.PI * 2;
        state.hpDialHoverHour = Math.floor((ang / (Math.PI * 2)) * 24) % 24;
      } else {
        state.hpDialHoverHour = null;
      }
      drawHpDial();
    });
    dialCv.addEventListener('pointerleave', () => {
      state.hpDialHoverHour = null;
      drawHpDial();
    });

    const dailyCv = $('canvasHpDaily');
    dailyCv.addEventListener('pointermove', (e) => {
      const rows = state.hpTrendGranularity === 'month' ? (state.hpMonthlySeries || []) : state.hpFilteredDaily;
      if (!rows.length) return;
      const rect = dailyCv.getBoundingClientRect();
      const padL = state.hpTrendGranularity === 'month' ? 44 : 42;
      const padR = state.hpTrendGranularity === 'month' ? 16 : 38;
      const rel = (e.clientX - rect.left - padL) / Math.max(10, rect.width - padL - padR);
      if (rel >= 0 && rel <= 1) {
        state.hpDailyHoverIdx = Math.max(0, Math.min(rows.length - 1, Math.floor(rel * rows.length)));
        drawHpDailyChart();
      }
    });
    dailyCv.addEventListener('click', () => {
      if (state.hpTrendGranularity === 'month') {
        const mRows = state.hpMonthlySeries || [];
        const hit = state.hpDailyHoverIdx != null ? mRows[state.hpDailyHoverIdx] : null;
        if (hit) {
          const [yy, mm] = hit.ym.split('-').map(Number);
          const lastDay = new Date(yy, mm, 0).getDate();
          state.hpStartDate = `${hit.ym}-01`;
          state.hpEndDate = `${hit.ym}-${String(lastDay).padStart(2, '0')}`;
          $('hpStartDate').value = state.hpStartDate;
          $('hpEndDate').value = state.hpEndDate;
          $('hpQuickRange').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          updateHeadphoneStudioView();
        }
        return;
      }
      const rows = state.hpFilteredDaily;
      if (state.hpDailyHoverIdx != null && rows[state.hpDailyHoverIdx]) {
        openDayDrawer(rows[state.hpDailyHoverIdx].d);
      }
    });
    dailyCv.addEventListener('pointerleave', () => {
      state.hpDailyHoverIdx = null;
      drawHpDailyChart();
    });
  }

  // ---------- 03 / Synchronized Multi-Track Timeline ----------
  const SYNC_PAD_L = 48;
  const SYNC_PAD_R = 14;

  function renderTimelineAll() {
    drawStepsTrack();
    drawHrTrack();
    drawVitalsTrack();
    drawSleepTrack();
  }

  function updateHudForIndex(idx) {
    const vd = state.viewDaily;
    if (!vd.length || idx == null || idx < 0 || idx >= vd.length) return;
    const r = vd[idx];
    const s = state.sleepMap.get(r.d);

    $('hudDate').textContent = `${r.d} ${weekdayLabel(r.d)}`;
    $('hudSteps').textContent = r.steps != null ? `${fmtNum(r.steps)} 步` : '— 步';
    $('hudHr').textContent = r.hrAvg != null ? `心率 ${r.hrAvg} bpm` : '心率 —';
    $('hudSleep').textContent = s ? `睡眠 ${formatMinToHm(s.asleepMin)}` : '睡眠 —';
    $('hudAudio').textContent = r.hpDbAvg != null ? `耳机 ${r.hpDbAvg} dB` : '耳机 —';

    $('readoutTrackA').textContent = `${r.d}: ${r.steps != null ? fmtNum(r.steps) + ' 步' : '—'}` + (r.distKm != null ? ` · ${r.distKm} km` : '');
    $('readoutTrackB').textContent = r.hrAvg != null ? `均值 ${r.hrAvg} · 区间 ${r.hrMin}–${r.hrMax} bpm` + (r.rhr ? ` · 静息 ${r.rhr}` : '') : '—';
    $('readoutTrackC').textContent = `HRV ${r.hrv ?? '—'} ms · SpO₂ ${r.spo2Avg ?? '—'}%`;
    $('readoutTrackD').textContent = s ? `总睡 ${formatMinToHm(s.asleepMin)} (深 ${Math.round(s.deepMin)}m / 核心 ${Math.round(s.coreMin)}m / REM ${Math.round(s.remMin)}m)` : '—';
  }

  function drawSyncGrid(ctx, w, h, vd, yMin, yMax, yTicks, unitSuffix = '', showDates = false) {
    const padT = 8;
    const padB = showDates ? 20 : 8;
    const plotW = w - SYNC_PAD_L - SYNC_PAD_R;
    const plotH = h - padT - padB;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const tv of yTicks) {
      const y = padT + plotH - ((tv - yMin) / (yMax - yMin)) * plotH;
      ctx.beginPath();
      ctx.moveTo(SYNC_PAD_L, Math.round(y) + 0.5);
      ctx.lineTo(w - SYNC_PAD_R, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillText(`${tv}${unitSuffix}`, SYNC_PAD_L - 6, y);
    }

    if (showDates && vd.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const step = Math.max(1, Math.floor(vd.length / 6));
      for (let i = 0; i < vd.length; i += step) {
        const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
        ctx.fillText(vd[i].d.slice(5), x, h - 14);
      }
    }
    return { padT, plotW, plotH };
  }

  function drawOverlayCrosshair(ctx, w, h, vd) {
    const plotW = w - SYNC_PAD_L - SYNC_PAD_R;
    if (state.hoverIdx != null && vd.length > 0) {
      const x = SYNC_PAD_L + ((state.hoverIdx + 0.5) / vd.length) * plotW;
      ctx.save();
      ctx.strokeStyle = C.red;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 2); ctx.lineTo(Math.round(x) + 0.5, h - 2); ctx.stroke();
      ctx.restore();
    }
    if (state.brush.active) {
      const x1 = Math.max(SYNC_PAD_L, Math.min(state.brush.startX, state.brush.currX));
      const x2 = Math.min(w - SYNC_PAD_R, Math.max(state.brush.startX, state.brush.currX));
      ctx.fillStyle = C.brushFill;
      ctx.fillRect(x1, 0, x2 - x1, h);
      ctx.strokeStyle = C.ink;
      ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, h); ctx.moveTo(x2, 0); ctx.lineTo(x2, h); ctx.stroke();
    }
  }

  function drawStepsTrack() {
    const vd = state.viewDaily;
    const { ctx, w, h } = setupHiDPI($('canvasSteps'), 130);
    if (!vd.length) return;
    const maxSteps = Math.max(10000, ...vd.map((r) => r.steps || 0));
    const yMax = Math.ceil(maxSteps / 2000) * 2000;
    const { padT, plotW, plotH } = drawSyncGrid(ctx, w, h, vd, 0, yMax, [0, yMax / 2, yMax]);

    const barW = Math.max(1.5, (plotW / vd.length) * 0.68);
    vd.forEach((r, i) => {
      if (!r.steps) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW - barW / 2;
      const bh = (r.steps / yMax) * plotH;
      ctx.fillStyle = (i === state.hoverIdx) ? C.red : C.barMuted;
      ctx.fillRect(x, padT + plotH - bh, barW, bh);
    });

    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < vd.length; i++) {
      let s = 0; let c = 0;
      for (let j = Math.max(0, i - 6); j <= i; j++) if (vd[j].steps != null) { s += vd[j].steps; c++; }
      if (!c) continue;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      const y = padT + plotH - ((s / c) / yMax) * plotH;
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    drawOverlayCrosshair(ctx, w, h, vd);
  }

  function drawHrTrack() {
    const vd = state.viewDaily;
    const { ctx, w, h } = setupHiDPI($('canvasHr'), 145);
    if (!vd.length) return;
    const yMin = 40; const yMax = 180;
    const { padT, plotW, plotH } = drawSyncGrid(ctx, w, h, vd, yMin, yMax, [50, 80, 120, 160]);
    const yOf = (val) => padT + plotH - ((Math.max(yMin, Math.min(yMax, val)) - yMin) / (yMax - yMin)) * plotH;

    vd.forEach((r, i) => {
      if (r.hrMin == null || r.hrMax == null) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      ctx.strokeStyle = (i === state.hoverIdx) ? C.red : C.hrBand;
      ctx.lineWidth = Math.max(1.5, Math.min(5, (plotW / vd.length) * 0.45));
      ctx.beginPath(); ctx.moveTo(x, yOf(r.hrMax)); ctx.lineTo(x, yOf(r.hrMin)); ctx.stroke();
    });

    ctx.strokeStyle = C.red;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let started = false;
    vd.forEach((r, i) => {
      if (r.hrAvg == null) { started = false; return; }
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      const y = yOf(r.hrAvg);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let rStart = false;
    vd.forEach((r, i) => {
      if (r.rhr == null) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      const y = yOf(r.rhr);
      if (!rStart) { ctx.moveTo(x, y); rStart = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();

    const highDates = new Set((state.data.events.highHeartRate || []).map((e) => e.date));
    vd.forEach((r, i) => {
      if (!highDates.has(r.d)) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      ctx.fillStyle = C.red;
      ctx.beginPath(); ctx.moveTo(x, padT + 2); ctx.lineTo(x - 4, padT + 8); ctx.lineTo(x + 4, padT + 8); ctx.closePath(); ctx.fill();
    });

    drawOverlayCrosshair(ctx, w, h, vd);
  }

  function drawVitalsTrack() {
    const vd = state.viewDaily;
    const { ctx, w, h } = setupHiDPI($('canvasVitals'), 120);
    if (!vd.length) return;
    const yMax = Math.ceil(Math.max(80, ...vd.map((r) => r.hrv || 0)) / 20) * 20;
    const { padT, plotW, plotH } = drawSyncGrid(ctx, w, h, vd, 0, yMax, [0, yMax / 2, yMax]);

    vd.forEach((r, i) => {
      if (r.hrv == null) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      const y = padT + plotH - (r.hrv / yMax) * plotH;
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(x, padT + plotH); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = (i === state.hoverIdx) ? C.red : C.green;
      ctx.fillRect(x - 2, y - 2, 4, 4);
    });

    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let started = false;
    vd.forEach((r, i) => {
      if (r.spo2Avg == null) { started = false; return; }
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW;
      const y = padT + plotH - Math.max(0, Math.min(1, (r.spo2Avg - 85) / 15)) * (plotH * 0.85);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();

    drawOverlayCrosshair(ctx, w, h, vd);
  }

  function drawSleepTrack() {
    const vd = state.viewDaily;
    const { ctx, w, h } = setupHiDPI($('canvasSleepTrack'), 120);
    if (!vd.length) return;
    const yMax = 12;
    const { padT, plotW, plotH } = drawSyncGrid(ctx, w, h, vd, 0, yMax, [0, 4, 8, 12], 'h', true);
    const pxPerHr = plotH / yMax;

    ctx.save();
    ctx.strokeStyle = C.ink3;
    ctx.setLineDash([4, 3]);
    const y8 = padT + plotH - 8 * pxPerHr;
    ctx.beginPath(); ctx.moveTo(SYNC_PAD_L, y8); ctx.lineTo(w - SYNC_PAD_R, y8); ctx.stroke();
    ctx.restore();

    const barW = Math.max(2, (plotW / vd.length) * 0.68);
    vd.forEach((r, i) => {
      const s = state.sleepMap.get(r.d);
      if (!s) return;
      const x = SYNC_PAD_L + ((i + 0.5) / vd.length) * plotW - barW / 2;
      let yCurr = padT + plotH;
      [[s.deepMin, C.sleepDeep], [s.coreMin + s.unspecMin, C.blue], [s.remMin, C.sleepRem], [s.awakeMin, C.ochre]].forEach(([m, col]) => {
        if (!m || m <= 0) return;
        const bh = (m / 60) * pxPerHr;
        ctx.fillStyle = col;
        ctx.fillRect(x, yCurr - bh, barW, bh);
        yCurr -= bh;
      });
    });

    drawOverlayCrosshair(ctx, w, h, vd);
  }

  function bindTimelineInteractions() {
    const canvases = ['canvasSteps', 'canvasHr', 'canvasVitals', 'canvasSleepTrack'].map($);
    for (const cv of canvases) {
      cv.addEventListener('pointerdown', (e) => {
        if (!state.viewDaily.length) return;
        const rect = cv.getBoundingClientRect();
        state.brush = { active: true, startX: e.clientX - rect.left, currX: e.clientX - rect.left };
        cv.setPointerCapture(e.pointerId);
      });

      cv.addEventListener('pointermove', (e) => {
        const vd = state.viewDaily;
        if (!vd.length) return;
        const rect = cv.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const plotW = rect.width - SYNC_PAD_L - SYNC_PAD_R;
        const rel = (x - SYNC_PAD_L) / plotW;
        if (rel >= 0 && rel <= 1) {
          const idx = Math.max(0, Math.min(vd.length - 1, Math.floor(rel * vd.length)));
          state.hoverIdx = idx;
          updateHudForIndex(idx);
        }
        if (state.brush.active) state.brush.currX = x;
        renderTimelineAll();
      });

      cv.addEventListener('pointerup', (e) => {
        const vd = state.viewDaily;
        if (!vd.length) return;
        const rect = cv.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const plotW = rect.width - SYNC_PAD_L - SYNC_PAD_R;

        if (state.brush.active) {
          const dx = Math.abs(x - state.brush.startX);
          state.brush.active = false;
          if (dx > 12) {
            const x1 = Math.min(state.brush.startX, x);
            const x2 = Math.max(state.brush.startX, x);
            const i1 = Math.max(0, Math.floor(((x1 - SYNC_PAD_L) / plotW) * vd.length));
            const i2 = Math.min(vd.length - 1, Math.floor(((x2 - SYNC_PAD_L) / plotW) * vd.length));
            if (i2 - i1 >= 2) {
              state.customSlice = [state.dailyIndexMap.get(vd[i1].d), state.dailyIndexMap.get(vd[i2].d)];
              $('resetBrushBtn').classList.remove('hidden');
              computeViewDaily();
              renderTimelineAll();
              renderSleepArch();
              return;
            }
          } else {
            const rel = (x - SYNC_PAD_L) / plotW;
            if (rel >= 0 && rel <= 1) {
              const idx = Math.max(0, Math.min(vd.length - 1, Math.floor(rel * vd.length)));
              openDayDrawer(vd[idx].d);
            }
          }
          renderTimelineAll();
        }
      });

      cv.addEventListener('pointerleave', () => { if (!state.brush.active) renderTimelineAll(); });
    }
  }

  // ---------- 04 / Heatmap & Sleep Architecture ----------
  function initHeatmapControls() {
    const years = Array.from(new Set((state.data.daily || []).map((r) => r.d.slice(0, 4)))).sort().reverse();
    const sel = $('heatmapYear');
    sel.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
    state.heatmapYear = years[0] || String(new Date().getFullYear());
    sel.value = state.heatmapYear;
  }

  function renderHeatmap() {
    const { ctx, w, h } = setupHiDPI($('canvasHeatmap'), 164);
    ctx.clearRect(0, 0, w, h);

    const year = state.heatmapYear;
    const metric = state.heatmapMetric;
    if (!year) return;

    const valMap = new Map();
    for (const r of state.data.daily || []) {
      if (r.d.startsWith(year) && r[metric] > 0) valMap.set(r.d, r[metric]);
    }

    const thresholds = {
      steps: [2000, 5000, 8000, 11000],
      ringMove: [150, 280, 420, 600],
      sleepMin: [300, 390, 450, 510],
      hrAvg: [65, 78, 92, 108],
    }[metric] || [1, 2, 3, 4];

    const palettes = isDarkTheme() ? {
      steps: [C.heatEmpty, '#48484A', '#6E6E73', '#AEAEB2', '#F5F5F7'],
      ringMove: [C.heatEmpty, '#54211E', '#8F3029', '#CC392E', '#FF453A'],
      sleepMin: [C.heatEmpty, '#183454', '#1F5591', '#0A74DA', '#5AC8FA'],
      hrAvg: [C.heatEmpty, '#54211E', '#8F3029', '#CC392E', '#FF453A'],
    }[metric] : {
      steps: [C.heatEmpty, '#C8C5BD', '#8F8D85', '#52504B', '#141413'],
      ringMove: [C.heatEmpty, '#ECC9C2', '#E28A7B', '#FF3B30', '#A81F17'],
      sleepMin: [C.heatEmpty, '#C7D6E4', '#7DA2C4', '#007AFF', '#0B468C'],
      hrAvg: [C.heatEmpty, '#E9CFCA', '#DE8E80', '#FF3B30', '#A81F17'],
    }[metric];

    $('heatmapLegend').innerHTML = '<span class="muted">少</span>' +
      palettes.map((c) => `<span class="legend-box" style="background:${c}"></span>`).join('') +
      '<span class="muted">多</span>';

    const start = new Date(`${year}-01-01T12:00:00`);
    const end = new Date(`${year}-12-31T12:00:00`);
    const padL = 22; const padT = 18;
    const cell = Math.max(7, Math.min(13, Math.floor((w - padL - 6) / 54) - 2));
    const step = cell + 2;

    ctx.fillStyle = C.ink3;
    ctx.font = '9.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [[1, '一'], [3, '三'], [5, '五']].forEach(([dow, lbl]) => ctx.fillText(lbl, padL - 4, padT + dow * step + cell / 2));

    state.heatmapCells = [];
    let week = 0; let lastMonth = -1;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dow = d.getDay();
      if (dow === 0 && d.getTime() !== start.getTime()) week++;
      const ds = d.toISOString().slice(0, 10);
      const m = d.getMonth();
      const x = padL + week * step;
      const y = padT + dow * step;

      if (m !== lastMonth && dow <= 2) {
        ctx.fillStyle = C.ink3; ctx.textAlign = 'left'; ctx.fillText(`${m + 1}月`, x, 8);
        lastMonth = m;
      }
      const v = valMap.get(ds);
      let lv = 0;
      if (v != null) {
        lv = 1;
        if (v >= thresholds[1]) lv = 2;
        if (v >= thresholds[2]) lv = 3;
        if (v >= thresholds[3]) lv = 4;
      }
      ctx.fillStyle = palettes[lv];
      ctx.fillRect(x, y, cell, cell);
      state.heatmapCells.push({ x, y, size: cell, date: ds, val: v });
    }
  }

  function bindHeatmapEvents() {
    const cv = $('canvasHeatmap');
    cv.addEventListener('pointermove', (e) => {
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left; const my = e.clientY - rect.top;
      const hit = state.heatmapCells.find((c) => mx >= c.x && mx <= c.x + c.size && my >= c.y && my <= c.y + c.size);
      if (hit) {
        let s = '无记录';
        if (hit.val != null) {
          s = state.heatmapMetric === 'sleepMin' ? formatMinToHm(hit.val) : (state.heatmapMetric === 'hrAvg' ? `${hit.val} bpm` : fmtNum(Math.round(hit.val)));
        }
        $('heatmapHoverInfo').textContent = `${hit.date} (${weekdayLabel(hit.date)}): ${s}`;
        cv.style.cursor = 'pointer';
      } else {
        cv.style.cursor = 'default';
      }
    });
    cv.addEventListener('click', (e) => {
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left; const my = e.clientY - rect.top;
      const hit = state.heatmapCells.find((c) => mx >= c.x && mx <= c.x + c.size && my >= c.y && my <= c.y + c.size);
      if (hit) openDayDrawer(hit.date);
    });
  }

  function renderSleepArch() {
    const { ctx, w, h } = setupHiDPI($('canvasSleepArch'), 178);
    ctx.clearRect(0, 0, w, h);

    const vdDates = new Set(state.viewDaily.map((r) => r.d));
    const nights = (state.data.sleep || []).filter((s) => vdDates.has(s.date));
    if (!nights.length) {
      ctx.fillStyle = C.ink3; ctx.font = '12px sans-serif';
      ctx.fillText('当前区间无睡眠记录（可切换 90D / ALL 查看）', 16, 40);
      $('sleepArchFooter').textContent = '无睡眠数据';
      return;
    }

    const padL = 44; const padR = 14; const padT = 12; const padB = 18;
    const plotW = w - padL - padR; const plotH = h - padT - padB;

    if (state.sleepMode === 'clock') {
      const hrMin = -4; const hrMax = 14;
      const yOf = (hr) => padT + ((hr - hrMin) / (hrMax - hrMin)) * plotH;

      ctx.strokeStyle = C.grid; ctx.font = '9.5px ui-monospace, Menlo, monospace';
      ctx.fillStyle = C.ink3; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      [-2, 0, 3, 6, 9, 12].forEach((hr) => {
        const y = yOf(hr);
        ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(w - padR, Math.round(y) + 0.5); ctx.stroke();
        ctx.fillText(`${String((hr + 24) % 24).padStart(2, '0')}:00`, padL - 5, y);
      });

      ctx.save();
      ctx.strokeStyle = C.red; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(padL, yOf(0)); ctx.lineTo(w - padR, yOf(0)); ctx.stroke();
      ctx.restore();

      const bw = Math.max(2, (plotW / nights.length) * 0.65);
      nights.forEach((n, i) => {
        if (n.bedRelHr == null || n.wakeRelHr == null) return;
        const x = padL + ((i + 0.5) / nights.length) * plotW - bw / 2;
        const y1 = yOf(Math.max(hrMin, n.bedRelHr));
        const y2 = yOf(Math.min(hrMax, n.wakeRelHr));
        ctx.fillStyle = C.blue;
        ctx.fillRect(x, y1, bw, Math.max(2, y2 - y1));
      });
    } else {
      const bw = Math.max(2, (plotW / nights.length) * 0.7);
      nights.forEach((n, i) => {
        const tot = n.deepMin + n.coreMin + n.remMin + n.awakeMin + n.unspecMin;
        if (tot <= 0) return;
        const x = padL + ((i + 0.5) / nights.length) * plotW - bw / 2;
        let y = padT + plotH;
        [[n.deepMin, C.sleepDeep], [n.coreMin + n.unspecMin, C.blue], [n.remMin, C.sleepRem], [n.awakeMin, C.ochre]].forEach(([m, col]) => {
          const sh = (m / tot) * plotH;
          ctx.fillStyle = col;
          ctx.fillRect(x, y - sh, bw, sh);
          y -= sh;
        });
      });
    }

    const avgAsleep = nights.reduce((s, n) => s + n.asleepMin, 0) / nights.length;
    const avgDeep = nights.reduce((s, n) => s + n.deepMin, 0) / nights.length;
    const avgRem = nights.reduce((s, n) => s + n.remMin, 0) / nights.length;
    $('sleepArchFooter').textContent = `${nights.length} 晚 · 均值 ${formatMinToHm(avgAsleep)} · 深睡 ${Math.round(avgDeep)}m · REM ${Math.round(avgRem)}m`;
  }

  // ---------- 05 / ECG Oscilloscope & R-R Caliper ----------
  function renderEcgList() {
    const list = $('ecgList');
    const ecgs = state.data.ecgsMeta || [];
    state.ecgList = ecgs;
    if (!ecgs.length) {
      list.innerHTML = '<div class="muted small">无心电图记录</div>';
      return;
    }

    list.innerHTML = ecgs.map((e, i) => {
      const cls = e.classification || '';
      const badgeCls = (cls.includes('竇') || cls.includes('Sinus')) ? 'sinus' : ((cls.includes('高') || cls.includes('High')) ? 'high' : 'poor');
      return `
        <button type="button" class="ecg-item ${i === 0 ? 'active' : ''}" data-ecg-idx="${i}">
          <div class="ecg-item-top">
            <span class="mono">${e.recordedDate.slice(0, 16)}</span>
            <span class="ecg-badge ${badgeCls}">${cls}</span>
          </div>
          <div class="mono muted small">~${e.estimatedBpm || '—'} BPM · ${e.durationSec}s ${e.symptoms ? `<br><span style="color:var(--red)">症状: ${e.symptoms}</span>` : ''}</div>
        </button>
      `;
    }).join('');

    list.querySelectorAll('.ecg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        list.querySelectorAll('.ecg-item').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        loadEcg(Number(btn.dataset.ecgIdx));
      });
    });
  }

  async function loadEcg(idx) {
    const ecg = (state.data.ecgs || [])[idx];
    if (!ecg) return;
    state.ecgCurrent = ecg;
    state.ecgOffsetSec = 0;
    state.ecgCaliper = null;

    const owner = state.privacyMask ? '已隐藏' : (ecg.name || '—');
    $('ecgMetaSummary').textContent = `${ecg.recordedDate} · ${ecg.classification} · ${owner} · ${ecg.sampleRateHz} Hz · ~${ecg.estimatedBpm || '—'} BPM`;
    drawEcgCanvas();
    drawEcgMinimap();
  }

  function getEcgVisibleWindowSec(w) {
    const pxPerMm = 5.6;
    const pxPerSec = state.ecgSpeedMmS * pxPerMm;
    return { pxPerMm, pxPerSec, visibleSec: w / pxPerSec };
  }

  function drawEcgCanvas() {
    const { ctx, w, h } = setupHiDPI($('canvasEcg'), 260);
    ctx.clearRect(0, 0, w, h);
    const ecg = state.ecgCurrent;
    if (!ecg || !ecg.samples?.length) return;

    const { pxPerMm, pxPerSec, visibleSec } = getEcgVisibleWindowSec(w);
    state.ecgOffsetSec = Math.max(0, Math.min(Math.max(0, ecg.durationSec - visibleSec), state.ecgOffsetSec));

    const mm = pxPerMm;
    ctx.lineWidth = 1;
    ctx.strokeStyle = C.ecgMinor;
    ctx.beginPath();
    for (let x = 0; x < w; x += mm) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); }
    for (let y = 0; y < h; y += mm) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); }
    ctx.stroke();

    ctx.strokeStyle = C.ecgMajor;
    ctx.beginPath();
    for (let x = 0; x < w; x += mm * 5) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); }
    for (let y = 0; y < h; y += mm * 5) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); }
    ctx.stroke();

    ctx.fillStyle = C.ink2; ctx.font = '10px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'bottom';
    for (let s = Math.floor(state.ecgOffsetSec); s <= state.ecgOffsetSec + visibleSec + 1; s++) {
      const x = (s - state.ecgOffsetSec) * pxPerSec;
      if (x >= 0 && x <= w) ctx.fillText(`${s}s`, x + 3, h - 4);
    }

    const fs = ecg.sampleRateHz || 512;
    const iStart = Math.max(0, Math.floor(state.ecgOffsetSec * fs));
    const iEnd = Math.min(ecg.samples.length - 1, Math.ceil((state.ecgOffsetSec + visibleSec) * fs));
    const sorted = ecg.samples.slice(iStart, iEnd + 1).sort((a, b) => a - b);
    const medianUv = sorted[Math.floor(sorted.length / 2)] || 0;
    const pxPerUv = (state.ecgGainMmMv * pxPerMm) / 1000.0;
    const centerY = h * 0.54;

    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = iStart; i <= iEnd; i++) {
      const x = ((i / fs) - state.ecgOffsetSec) * pxPerSec;
      const y = centerY - (ecg.samples[i] - medianUv) * pxPerUv;
      if (i === iStart) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (state.ecgCaliper) {
      const { t1, t2 } = state.ecgCaliper;
      const x1 = (t1 - state.ecgOffsetSec) * pxPerSec;
      const x2 = (t2 - state.ecgOffsetSec) * pxPerSec;
      ctx.fillStyle = 'rgba(217, 56, 30, 0.08)';
      ctx.fillRect(Math.min(x1, x2), 0, Math.abs(x2 - x1), h);
      ctx.strokeStyle = C.red; ctx.lineWidth = 1.4;
      [x1, x2].forEach((cx) => { ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.stroke(); });

      const dtMs = Math.abs(t2 - t1) * 1000;
      if (dtMs > 20) {
        const bpm = 60000 / dtMs;
        const i1 = Math.max(0, Math.min(ecg.samples.length - 1, Math.round(t1 * fs)));
        const i2 = Math.max(0, Math.min(ecg.samples.length - 1, Math.round(t2 * fs)));
        const dv = ecg.samples[i2] - ecg.samples[i1];
        $('caliperReadout').textContent = `Δt = ${dtMs.toFixed(0)} ms · ${bpm.toFixed(1)} BPM · ΔV = ${dv >= 0 ? '+' : ''}${dv.toFixed(1)} µV`;
      }
    }
  }

  function drawEcgMinimap() {
    const { ctx, w, h } = setupHiDPI($('canvasEcgMini'), 42);
    ctx.clearRect(0, 0, w, h);
    const ecg = state.ecgCurrent;
    if (!ecg || !ecg.samples?.length) return;

    const samples = ecg.samples;
    const bins = Math.max(100, Math.floor(w));
    const step = samples.length / bins;
    ctx.strokeStyle = C.ink2; ctx.lineWidth = 1;
    for (let b = 0; b < bins; b++) {
      const a = Math.floor(b * step);
      const z = Math.min(samples.length, Math.floor((b + 1) * step));
      let mn = Infinity; let mx = -Infinity;
      for (let i = a; i < z; i++) { if (samples[i] < mn) mn = samples[i]; if (samples[i] > mx) mx = samples[i]; }
      ctx.beginPath();
      ctx.moveTo(b + 0.5, h / 2 - Math.max(-17, Math.min(17, mx / 60)));
      ctx.lineTo(b + 0.5, h / 2 - Math.max(-17, Math.min(17, mn / 60)));
      ctx.stroke();
    }

    const { visibleSec } = getEcgVisibleWindowSec($('canvasEcg').clientWidth || 700);
    const x1 = (state.ecgOffsetSec / ecg.durationSec) * w;
    const x2 = ((state.ecgOffsetSec + visibleSec) / ecg.durationSec) * w;
    ctx.fillStyle = 'rgba(217, 56, 30, 0.14)';
    ctx.fillRect(x1, 0, x2 - x1, h);
    ctx.strokeStyle = C.red;
    ctx.strokeRect(x1 + 0.5, 0.5, Math.max(4, x2 - x1), h - 1);
  }

  function bindEcgEvents() {
    const cv = $('canvasEcg');
    const mini = $('canvasEcgMini');

    cv.addEventListener('pointerdown', (e) => {
      if (!state.ecgCurrent) return;
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const { pxPerSec } = getEcgVisibleWindowSec(rect.width);
      if (state.ecgTool === 'caliper') {
        const t = state.ecgOffsetSec + x / pxPerSec;
        state.ecgCaliper = { t1: t, t2: t };
        state.ecgDrag = { mode: 'caliper' };
      } else {
        state.ecgDrag = { mode: 'pan', startX: x, startOffset: state.ecgOffsetSec, pxPerSec };
      }
      cv.setPointerCapture(e.pointerId);
      drawEcgCanvas();
    });

    cv.addEventListener('pointermove', (e) => {
      if (!state.ecgDrag || !state.ecgCurrent) return;
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      if (state.ecgDrag.mode === 'caliper') {
        state.ecgCaliper.t2 = state.ecgOffsetSec + x / getEcgVisibleWindowSec(rect.width).pxPerSec;
        drawEcgCanvas();
      } else {
        state.ecgOffsetSec = state.ecgDrag.startOffset - (x - state.ecgDrag.startX) / state.ecgDrag.pxPerSec;
        drawEcgCanvas();
        drawEcgMinimap();
      }
    });
    cv.addEventListener('pointerup', () => { state.ecgDrag = null; });
    cv.addEventListener('wheel', (e) => {
      if (!state.ecgCurrent) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (d !== 0) { e.preventDefault(); state.ecgOffsetSec += d * 0.008; drawEcgCanvas(); drawEcgMinimap(); }
    }, { passive: false });

    let miniDrag = false;
    const jump = (e) => {
      if (!state.ecgCurrent) return;
      const rect = mini.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const { visibleSec } = getEcgVisibleWindowSec($('canvasEcg').clientWidth || 700);
      state.ecgOffsetSec = frac * state.ecgCurrent.durationSec - visibleSec / 2;
      drawEcgCanvas();
      drawEcgMinimap();
    };
    mini.addEventListener('pointerdown', (e) => { miniDrag = true; mini.setPointerCapture(e.pointerId); jump(e); });
    mini.addEventListener('pointermove', (e) => { if (miniDrag) jump(e); });
    mini.addEventListener('pointerup', () => { miniDrag = false; });
  }

  // ---------- 06 / Workouts & GPX ----------
  function renderWorkoutTable() {
    const tbody = $('workoutTable').querySelector('tbody');
    const all = state.data.workouts || [];
    const filtered = all.map((w, idx) => ({ w, idx })).filter(({ w }) => {
      if (state.workoutFilter === 'all') return true;
      if (state.workoutFilter === 'gpx') return !!w.routeSummary;
      return w.type === state.workoutFilter;
    });

    tbody.innerHTML = filtered.map(({ w, idx }) => {
      const dist = w.distanceKm ?? (w.routeSummary ? w.routeSummary.distanceKm : null);
      const hrStr = w.hrAvg ? `${Math.round(w.hrAvg)} / ${w.hrMax}` : '—';
      const gpxBadge = w.routeSummary ? `<span class="tag" style="color:var(--blue);border-color:#9DB7CE">GPX</span>` : '—';
      return `
        <tr class="clickable ${idx === state.selectedWorkoutIdx ? 'selected' : ''}" data-widx="${idx}">
          <td class="mono">${w.startDate.slice(0, 16)}</td>
          <td>${w.type}</td>
          <td class="num">${w.durationMin}m</td>
          <td class="num">${dist != null ? dist + 'km' : '—'}</td>
          <td class="num">${w.activeKcal != null ? Math.round(w.activeKcal) : '—'}</td>
          <td class="num">${hrStr}</td>
          <td>${gpxBadge}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr').forEach((tr) => tr.addEventListener('click', () => selectWorkout(Number(tr.dataset.widx))));
  }

  async function selectWorkout(idx) {
    state.selectedWorkoutIdx = idx;
    renderWorkoutTable();
    const w = state.data.workouts[idx];
    if (!w) return;

    if (!w.routeSummary) {
      state.gpxData = null;
      $('gpxTitle').textContent = `${w.startDate.slice(0, 16)} · ${w.type} (${w.durationMin}m) — 无 GPX 轨迹`;
      $('gpxResetBtn').classList.add('hidden');
      $('gpxScrubReadout').textContent = '仅含汇总统计';
      drawGpxMap();
      drawGpxProfile();
      return;
    }

    const gpx = (state.data.routes || {})[w.routeSummary.slug];
    if (!gpx) return;
    state.gpxData = gpx;
    state.gpxView = { zoom: 1, panX: 0, panY: 0, drag: false, lastX: 0, lastY: 0 };
    state.gpxScrubIdx = 0;

    $('gpxResetBtn').classList.remove('hidden');
    $('gpxTitle').textContent = `${w.type} · ${gpx.stats.distanceKm} km · 爬升 +${gpx.stats.elevGainM}m · 均速 ${gpx.stats.avgSpeedKmh} km/h`;
    drawGpxMap();
    drawGpxProfile();
  }

  function drawGpxMap() {
    const { ctx, w, h } = setupHiDPI($('canvasGpxMap'), 240);
    ctx.clearRect(0, 0, w, h);
    const gpx = state.gpxData;
    if (!gpx || !gpx.points?.length) {
      ctx.fillStyle = C.ink3; ctx.font = '12px sans-serif';
      ctx.fillText('选择含 GPX 标签的运动记录以渲染轨迹', 18, 42);
      return;
    }

    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
    for (let y = 32; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }

    const b = gpx.bounds;
    const lonScale = Math.cos(((b.minLat + b.maxLat) / 2) * Math.PI / 180);
    const spanX = Math.max(0.0005, (b.maxLon - b.minLon) * lonScale);
    const spanY = Math.max(0.0005, b.maxLat - b.minLat);
    const scale = Math.min((w - 48) / spanX, (h - 48) / spanY) * state.gpxView.zoom;
    const cx = (b.minLon + b.maxLon) / 2; const cy = (b.minLat + b.maxLat) / 2;
    const toXY = (lat, lon) => ({
      x: w / 2 + (lon - cx) * lonScale * scale + state.gpxView.panX,
      y: h / 2 - (lat - cy) * scale + state.gpxView.panY,
    });

    const pts = gpx.points;
    ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const p0 = toXY(pts[i - 1][0], pts[i - 1][1]);
      const p1 = toXY(pts[i][0], pts[i][1]);
      const spd = pts[i][4] || 0;
      ctx.strokeStyle = spd < 3.5 ? C.slate : (spd < 6.5 ? C.blue : (spd < 12 ? C.green : C.red));
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }

    const p0 = toXY(pts[0][0], pts[0][1]);
    const p1 = toXY(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    ctx.fillStyle = C.green; ctx.fillRect(p0.x - 4, p0.y - 4, 8, 8);
    ctx.fillStyle = C.ink; ctx.fillRect(p1.x - 4, p1.y - 4, 8, 8);

    if (state.gpxScrubIdx != null && pts[state.gpxScrubIdx]) {
      const pc = toXY(pts[state.gpxScrubIdx][0], pts[state.gpxScrubIdx][1]);
      ctx.strokeStyle = C.red; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(pc.x, pc.y, 6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(pc.x, pc.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    const pxPerM = scale / 111320;
    const barM = [20, 50, 100, 200, 500, 1000, 2000].find((m) => m * pxPerM >= 40) || 500;
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(14, h - 16); ctx.lineTo(14 + barM * pxPerM, h - 16); ctx.stroke();
    ctx.fillStyle = C.ink; ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.fillText(barM >= 1000 ? `${barM / 1000} km` : `${barM} m`, 14, h - 22);
  }

  function drawGpxProfile() {
    const { ctx, w, h } = setupHiDPI($('canvasGpxProfile'), 90);
    ctx.clearRect(0, 0, w, h);
    const gpx = state.gpxData;
    if (!gpx || !gpx.points?.length) return;
    const pts = gpx.points;
    const eles = pts.map((p) => p[2]).filter((v) => v != null);
    const minEle = eles.length ? Math.min(...eles) : 0;
    const maxEle = eles.length ? Math.max(...eles, minEle + 10) : 50;
    const maxSpd = Math.max(8, ...pts.map((p) => p[4] || 0));

    const padL = 36; const padR = 10; const padT = 8; const padB = 14;
    const plotW = w - padL - padR; const plotH = h - padT - padB;

    ctx.fillStyle = C.gpxEleFill;
    ctx.beginPath(); ctx.moveTo(padL, padT + plotH);
    pts.forEach((p, i) => {
      const x = padL + (i / (pts.length - 1)) * plotW;
      const y = padT + plotH - (((p[2] ?? minEle) - minEle) / (maxEle - minEle)) * plotH;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(padL + plotW, padT + plotH); ctx.closePath(); ctx.fill();

    ctx.strokeStyle = C.ink; ctx.lineWidth = 1.2; ctx.beginPath();
    pts.forEach((p, i) => {
      const x = padL + (i / (pts.length - 1)) * plotW;
      const y = padT + plotH - ((p[4] || 0) / maxSpd) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = C.ink3; ctx.font = '9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(maxEle)}m`, padL - 4, padT + 8);
    ctx.fillText(`${Math.round(minEle)}m`, padL - 4, padT + plotH);

    if (state.gpxScrubIdx != null && pts[state.gpxScrubIdx]) {
      const cur = pts[state.gpxScrubIdx];
      const x = padL + (state.gpxScrubIdx / (pts.length - 1)) * plotW;
      ctx.strokeStyle = C.red; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      const coord = state.privacyMask ? '坐标已脱敏' : `${cur[0].toFixed(4)}, ${cur[1].toFixed(4)}`;
      $('gpxScrubReadout').textContent = `${cur[5]} km · 海拔 ${cur[2] ?? '—'}m · ${cur[4]} km/h · (${coord})`;
    }
  }

  function bindGpxEvents() {
    const mapCv = $('canvasGpxMap');
    const profCv = $('canvasGpxProfile');
    mapCv.addEventListener('pointerdown', (e) => {
      if (!state.gpxData) return;
      state.gpxView.drag = true; state.gpxView.lastX = e.clientX; state.gpxView.lastY = e.clientY;
      mapCv.setPointerCapture(e.pointerId);
    });
    mapCv.addEventListener('pointermove', (e) => {
      if (!state.gpxView.drag) return;
      state.gpxView.panX += e.clientX - state.gpxView.lastX;
      state.gpxView.panY += e.clientY - state.gpxView.lastY;
      state.gpxView.lastX = e.clientX; state.gpxView.lastY = e.clientY;
      drawGpxMap();
    });
    mapCv.addEventListener('pointerup', () => { state.gpxView.drag = false; });
    mapCv.addEventListener('wheel', (e) => {
      if (!state.gpxData) return;
      e.preventDefault();
      state.gpxView.zoom = Math.max(0.5, Math.min(12, state.gpxView.zoom * (e.deltaY < 0 ? 1.15 : 0.87)));
      drawGpxMap();
    }, { passive: false });

    let scrubbing = false;
    const scrub = (e) => {
      if (!state.gpxData?.points?.length) return;
      const rect = profCv.getBoundingClientRect();
      const rel = Math.max(0, Math.min(1, (e.clientX - rect.left - 36) / (rect.width - 46)));
      state.gpxScrubIdx = Math.round(rel * (state.gpxData.points.length - 1));
      drawGpxProfile();
      drawGpxMap();
    };
    profCv.addEventListener('pointerdown', (e) => { scrubbing = true; profCv.setPointerCapture(e.pointerId); scrub(e); });
    profCv.addEventListener('pointermove', (e) => { if (scrubbing || e.buttons === 0) scrub(e); });
    profCv.addEventListener('pointerup', () => { scrubbing = false; });
  }

  // ---------- 07 / Audiogram & Gait ----------
  function renderAudiogramSection() {
    const ags = state.data.audiograms || [];
    const toggle = $('audiogramToggle');
    if (!ags.length) {
      toggle.innerHTML = '';
      $('audioSummary').textContent = '无纯音测听数据';
      return;
    }
    let html = ags.map((a, i) => `<button type="button" data-ag="${i}" class="${i === 0 ? 'active' : ''}">${a.date}</button>`).join('');
    if (ags.length > 1) html += `<button type="button" data-ag="compare">双次叠加</button>`;
    toggle.innerHTML = html;
    state.audiogramMode = '0';

    toggle.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggle.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.audiogramMode = btn.dataset.ag;
        drawAudiogram();
      });
    });

    drawAudiogram();
    const envDays = state.viewDaily.map((r) => r.envDbAvg).filter((x) => x != null);
    const envAvg = envDays.length ? (envDays.reduce((a, b) => a + b, 0) / envDays.length).toFixed(1) : '—';
    $('audioSummary').textContent = `环境声压均值 ${envAvg} dBASPL · 高音量事件 ${(state.data.events.audioExposure || []).length} 次`;
  }

  function drawAudiogram() {
    const { ctx, w, h } = setupHiDPI($('canvasAudiogram'), 205);
    ctx.clearRect(0, 0, w, h);
    const ags = state.data.audiograms || [];
    if (!ags.length) return;

    const padL = 42; const padR = 16; const padT = 18; const padB = 24;
    const plotW = w - padL - padR; const plotH = h - padT - padB;
    const freqs = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
    const xOfHz = (hz) => padL + ((Math.log2(hz) - Math.log2(250)) / (Math.log2(8000) - Math.log2(250))) * plotW;
    const yOfDb = (db) => padT + ((Math.max(-10, Math.min(50, db)) + 10) / 60) * plotH;

    ctx.fillStyle = C.whoNormal; ctx.fillRect(padL, yOfDb(-10), plotW, yOfDb(20) - yOfDb(-10));
    ctx.fillStyle = C.whoMild; ctx.fillRect(padL, yOfDb(20), plotW, yOfDb(35) - yOfDb(20));

    ctx.strokeStyle = C.grid; ctx.font = '9.5px ui-monospace, Menlo, monospace'; ctx.fillStyle = C.ink3;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    [-10, 0, 10, 20, 30, 40, 50].forEach((db) => {
      const y = yOfDb(db);
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(w - padR, Math.round(y) + 0.5); ctx.stroke();
      ctx.fillText(`${db}`, padL - 5, y);
    });
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    freqs.forEach((hz) => {
      const x = xOfHz(hz);
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, padT); ctx.lineTo(Math.round(x) + 0.5, padT + plotH); ctx.stroke();
      ctx.fillText(hz >= 1000 ? `${hz / 1000}k` : `${hz}`, x, padT + plotH + 6);
    });

    const indices = state.audiogramMode === 'compare' ? ags.map((_, i) => i) : [Number(state.audiogramMode) || 0];
    indices.forEach((idx, ord) => {
      const ag = ags[idx];
      if (!ag) return;
      ctx.save();
      if (ord > 0) ctx.setLineDash([4, 3]);
      ctx.strokeStyle = C.blue; ctx.lineWidth = 1.6;
      ctx.beginPath(); ag.points.forEach((p, i) => i === 0 ? ctx.moveTo(xOfHz(p.hz), yOfDb(p.leftDb)) : ctx.lineTo(xOfHz(p.hz), yOfDb(p.leftDb))); ctx.stroke();
      ctx.strokeStyle = C.red;
      ctx.beginPath(); ag.points.forEach((p, i) => i === 0 ? ctx.moveTo(xOfHz(p.hz), yOfDb(p.rightDb)) : ctx.lineTo(xOfHz(p.hz), yOfDb(p.rightDb))); ctx.stroke();
      ctx.restore();

      ag.points.forEach((p) => {
        const x = xOfHz(p.hz); const yl = yOfDb(p.leftDb); const yr = yOfDb(p.rightDb);
        ctx.strokeStyle = C.blue; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x - 3.5, yl - 3.5); ctx.lineTo(x + 3.5, yl + 3.5); ctx.moveTo(x + 3.5, yl - 3.5); ctx.lineTo(x - 3.5, yl + 3.5); ctx.stroke();
        ctx.strokeStyle = C.red; ctx.beginPath(); ctx.arc(x, yr, 3.8, 0, Math.PI * 2); ctx.stroke();
      });
    });

    ctx.fillStyle = C.ink2; ctx.textAlign = 'left';
    ctx.fillText('× 左耳 (dBHL)   ○ 右耳 (dBHL)   浅绿带 ≤20dB 正常听力', padL, 4);
  }

  function renderGaitSection() {
    const vd = state.viewDaily;
    const avg = (k) => {
      const vals = vd.map((r) => r[k]).filter((x) => x != null);
      return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };
    const sixM = state.data.manifest.latestVitals?.sixMinWalk;
    const cells = [
      ['步行速度', avg('walkSpeed'), 'km/h', 2],
      ['步长均值', avg('stepLen'), 'cm', 1],
      ['双足支撑', avg('doubleSupport'), '%', 1],
      ['步态对称差', avg('asymmetry'), '%', 1],
      ['步行稳定度', avg('steadiness'), '%', 1],
      ['6 分钟步行', sixM ? sixM.val : null, 'm', 0],
    ];
    $('gaitGrid').innerHTML = cells.map(([k, v, u, dec]) => `
      <div class="gait-cell">
        <div class="gait-k">${k}</div>
        <div class="gait-v">${v != null ? fmtNum(v, dec) : '—'} <span class="bento-unit">${u}</span></div>
      </div>
    `).join('');
  }

  // ---------- Day Inspector Slide-Over Drawer ----------
  async function openDayDrawer(dateStr) {
    state.drawerDate = dateStr;
    $('dayDrawer').classList.remove('hidden');
    $('dayDrawer').setAttribute('aria-hidden', 'false');
    $('drawerDateTitle').textContent = `${dateStr} (${weekdayLabel(dateStr)})`;

    const idx = state.dailyIndexMap.get(dateStr);
    const daySummary = idx != null ? state.data.daily[idx] : {};
    const sleepSum = state.sleepMap.get(dateStr);

    $('drawerKpis').innerHTML = [
      ['步数', daySummary.steps != null ? fmtNum(daySummary.steps) : '—'],
      ['活动千卡', (daySummary.ringMove ?? daySummary.activeKcal) != null ? Math.round(daySummary.ringMove ?? daySummary.activeKcal) + ' kcal' : '—'],
      ['静息 / 均心率', `${daySummary.rhr ?? '—'} / ${daySummary.hrAvg ?? '—'}`],
      ['HRV', daySummary.hrv != null ? daySummary.hrv + ' ms' : '—'],
      ['血氧 SpO₂', daySummary.spo2Avg != null ? daySummary.spo2Avg + '%' : '—'],
      ['睡眠', sleepSum ? formatMinToHm(sleepSum.asleepMin) : '—'],
    ].map(([k, v]) => `
      <div class="gait-cell">
        <div class="gait-k">${k}</div>
        <div class="gait-v" style="font-size:13px">${v}</div>
      </div>
    `).join('');

    const detail = extractLocalDayDetail(dateStr);
    drawDayHr(detail, dateStr);
    drawDaySteps(detail);
    drawDaySleep(detail, sleepSum);
    renderDayExtras(dateStr);
  }

  function extractLocalDayDetail(dateStr) {
    const ym = dateStr.slice(0, 7);
    const m = (state.data.months || {})[ym] || {};
    const hr = [];
    for (const pt of m.hr || []) {
      if (pt[0] === dateStr) hr.push([pt[1], pt[2]]);
    }
    hr.sort((a, b) => a[0] - b[0]);

    const stepsByHour = new Array(24).fill(0);
    if (m.steps && m.steps[dateStr]) {
      for (const [h, v] of Object.entries(m.steps[dateStr])) {
        stepsByHour[Number(h)] = v;
      }
    }

    const sleepSegments = [];
    for (const seg of m.sleep || []) {
      if (seg[0] === dateStr) {
        sleepSegments.push({ startTs: seg[1], endTs: seg[2], stage: seg[3] });
      }
    }
    sleepSegments.sort((a, b) => a.startTs - b.startTs);
    return { date: dateStr, hr, stepsByHour, sleepSegments };
  }

  function drawDayHr(detail, dateStr) {
    const { ctx, w, h } = setupHiDPI($('canvasDayHr'), 145);
    ctx.clearRect(0, 0, w, h);
    const padL = 32; const padR = 10; const padT = 8; const padB = 18;
    const plotW = w - padL - padR; const plotH = h - padT - padB;
    const yOf = (v) => padT + plotH - ((Math.max(40, Math.min(180, v)) - 40) / 140) * plotH;

    ctx.strokeStyle = C.grid; ctx.font = '9.5px ui-monospace, Menlo, monospace'; ctx.fillStyle = C.ink3; ctx.textAlign = 'right';
    [50, 80, 120, 160].forEach((v) => {
      const y = yOf(v); ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(w - padR, Math.round(y) + 0.5); ctx.stroke();
      ctx.fillText(String(v), padL - 4, y + 3);
    });
    ctx.textAlign = 'center';
    [0, 6, 12, 18, 24].forEach((hr) => ctx.fillText(`${String(hr).padStart(2, '0')}h`, padL + (hr / 24) * plotW, h - 4));

    ctx.fillStyle = C.red;
    (detail.hr || []).forEach(([sec, val]) => ctx.fillRect(padL + (sec / 86400) * plotW - 1, yOf(val) - 1, 2.2, 2.2));
    (state.data.events.highHeartRate || []).filter((e) => e.date === dateStr).forEach((ev) => {
      const hh = Number(ev.start.slice(11, 13)) * 3600 + Number(ev.start.slice(14, 16)) * 60;
      const x = padL + (hh / 86400) * plotW;
      ctx.strokeStyle = C.red; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
    });
  }

  function drawDaySteps(detail) {
    const { ctx, w, h } = setupHiDPI($('canvasDaySteps'), 110);
    ctx.clearRect(0, 0, w, h);
    const arr = detail.stepsByHour || [];
    const maxS = Math.max(500, ...arr);
    const padL = 32; const padR = 10; const padT = 8; const padB = 18;
    const plotW = w - padL - padR; const plotH = h - padT - padB;
    const bw = (plotW / 24) * 0.72;
    arr.forEach((v, hr) => {
      const x = padL + ((hr + 0.5) / 24) * plotW - bw / 2;
      const bh = (v / maxS) * plotH;
      ctx.fillStyle = v > 0 ? C.slate : C.grid;
      ctx.fillRect(x, padT + plotH - Math.max(1, bh), bw, Math.max(1, bh));
    });
    ctx.fillStyle = C.ink3; ctx.font = '9.5px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
    [0, 6, 12, 18, 23].forEach((hr) => ctx.fillText(`${hr}h`, padL + ((hr + 0.5) / 24) * plotW, h - 4));
  }

  function drawDaySleep(detail, sleepSum) {
    const { ctx, w, h } = setupHiDPI($('canvasDaySleep'), 90);
    ctx.clearRect(0, 0, w, h);
    const segs = detail.sleepSegments || [];
    if (!segs.length) { $('drawerSleepText').textContent = '当日无睡眠记录'; return; }

    const minTs = Math.min(...segs.map((s) => s.startTs));
    const maxTs = Math.max(...segs.map((s) => s.endTs));
    const span = Math.max(3600, maxTs - minTs);
    const rowY = { awake: 12, rem: 28, core: 44, unspec: 44, deep: 60, inBed: 74 };
    const colorMap = { awake: C.ochre, rem: C.sleepRem, core: C.blue, unspec: C.blue, deep: C.sleepDeep, inBed: C.inBed };

    segs.forEach((s) => {
      const x1 = 10 + ((s.startTs - minTs) / span) * (w - 20);
      const x2 = 10 + ((s.endTs - minTs) / span) * (w - 20);
      ctx.fillStyle = colorMap[s.stage] || C.blue;
      ctx.fillRect(x1, rowY[s.stage] ?? 44, Math.max(2, x2 - x1), 10);
    });

    $('drawerSleepText').textContent = sleepSum
      ? `入睡 ${sleepSum.startStr} → 醒来 ${sleepSum.endStr} · 有效 ${formatMinToHm(sleepSum.asleepMin)}`
      : '';
  }

  function renderDayExtras(dateStr) {
    const workouts = (state.data.workouts || []).filter((w) => w.date === dateStr);
    const highHr = (state.data.events.highHeartRate || []).filter((e) => e.date === dateStr);
    const symp = (state.data.events.symptoms || []).filter((e) => e.date === dateStr);

    let html = '<div class="card-label">当日训练与事件</div>';
    if (!workouts.length && !highHr.length && !symp.length) {
      html += '<div class="muted small">无训练或异常事件</div>';
    } else {
      workouts.forEach((w) => { html += `<div class="note-pill">${w.startDate.slice(11, 16)} ${w.type} · ${w.durationMin}m</div>`; });
      highHr.forEach((e) => { html += `<div class="note-pill alert">高心率提醒: ${e.start.slice(11, 19)}</div>`; });
      symp.forEach((s) => { html += `<div class="note-pill alert">症状: ${s.type} @ ${s.start.slice(11, 19)}</div>`; });
    }
    $('drawerExtraBlock').innerHTML = html;
  }

  // ---------- Import Modal & Ephemeral Parse ----------
  function openImportModal() { $('importModal').classList.remove('hidden'); }
  function closeImportModal() { $('importModal').classList.add('hidden'); }

  async function uploadAndImportFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['zip', 'xml'].includes(ext)) { alert('仅支持 .zip 或 .xml'); return; }
    $('importProgress').classList.remove('hidden');
    const chunkSize = 768 * 1024; // 768 KB chunks
    const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
    const uploadId = 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    let uploadedInfo = null;

    try {
      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const fd = new FormData();
        fd.append('uploadId', uploadId);
        fd.append('chunkIndex', String(i));
        fd.append('totalChunks', String(totalChunks));
        fd.append('filename', file.name);
        fd.append('chunk', file.slice(start, end), file.name);

        $('importStatusText').textContent = `分片上传 (${i + 1} / ${totalChunks}) — ${(end / 1048576).toFixed(1)} MB`;
        $('importProgressBar').style.width = `${Math.round(((i + 1) / totalChunks) * 70)}%`;

        const res = await fetch('api.php?action=upload_chunk', { method: 'POST', body: fd });
        const json = await safeJson(res);
        if (!res.ok) throw new Error(json.error || '上传失败');
        if (json.ready) uploadedInfo = json;
      }

      if (!uploadedInfo || !uploadedInfo.tempToken) {
        throw new Error('分片上传完成但未获得服务端凭证，请刷新页面重试');
      }
      await parseEphemeralUpload(uploadedInfo.tempToken, uploadedInfo.displayName || file.name);
    } catch (err) {
      $('importStatusText').textContent = `导入失败: ${err.message}`;
      $('importProgressBar').style.width = '0%';
    }
  }

  async function parseEphemeralUpload(tempToken, displayName) {
    $('importProgress').classList.remove('hidden');
    $('importStatusText').textContent = `服务端正在流式解析 ${displayName}（解析后立即清理服务器临时文件）...`;
    $('importProgressBar').style.width = '85%';

    try {
      const form = new URLSearchParams();
      form.set('tempToken', tempToken);
      form.set('displayName', displayName);
      const res = await fetch('api.php?action=import', {
        method: 'POST',
        body: form,
      });
      const json = await safeJson(res);
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

      const bundle = json.bundle;
      await idbPut(bundle);
      $('importProgressBar').style.width = '100%';
      $('importStatusText').textContent = `完成：${fmtNum(bundle.manifest.counts.records)} 条记录 (${bundle.manifest.parseSeconds}s)，已存入浏览器本地`;

      await refreshDatasets(false);
      $('datasetSelect').value = bundle.manifest.id;
      await applyBundle(bundle);
      switchPage('dashboard');
      setTimeout(() => { closeImportModal(); $('importProgress').classList.add('hidden'); }, 450);
    } catch (err) {
      $('importStatusText').textContent = `解析失败: ${err.message}`;
      $('importProgressBar').style.width = '0%';
    }
  }

  // ---------- Synthetic Demo Data Generator (100% Client-Side, Zero Personal Data) ----------
  async function loadSyntheticDemo() {
    const days = 60;
    const today = new Date();
    const daily = [];
    const sleep = [];
    const months = {};
    const hpDaily = [];
    const devs = [
      { key: 'Demo Pods Pro||Demo Phone', name: 'Demo Pods Pro', source: 'Demo Phone', manufacturer: 'Demo' },
      { key: 'Studio Over-Ear||Demo Phone', name: 'Studio Over-Ear', source: 'Demo Phone', manufacturer: 'Demo' },
      { key: 'Sport Earbuds||Demo Watch', name: 'Sport Earbuds', source: 'Demo Watch', manufacturer: 'Demo' },
    ];
    const devTotals = { 'Demo Pods Pro||Demo Phone': { s: 0, w: 0, wt: 0, mx: 0, c: 0, minD: '', maxD: '' }, 'Studio Over-Ear||Demo Phone': { s: 0, w: 0, wt: 0, mx: 0, c: 0, minD: '', maxD: '' }, 'Sport Earbuds||Demo Watch': { s: 0, w: 0, wt: 0, mx: 0, c: 0, minD: '', maxD: '' } };

    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(today.getTime() - i * 86400000);
      const d = dt.toISOString().slice(0, 10);
      const ym = d.slice(0, 7);
      if (!months[ym]) months[ym] = { hr: [], steps: {}, sleep: [] };

      const steps = Math.round(5200 + Math.sin(i * 0.45) * 2600 + (i % 7 === 0 ? 3200 : 800));
      const hrAvg = Math.round(72 + Math.sin(i * 0.3) * 6);
      const rhr = Math.round(60 + Math.cos(i * 0.2) * 3);
      const hrv = Number((44 + Math.sin(i * 0.4) * 11).toFixed(1));
      const spo2Avg = Number((97.4 + Math.sin(i * 0.5) * 1.2).toFixed(1));
      const deepMin = Math.round(68 + Math.sin(i * 0.35) * 18);
      const remMin = Math.round(92 + Math.cos(i * 0.25) * 20);
      const coreMin = Math.round(255 + Math.sin(i * 0.2) * 28);
      const awakeMin = 16;
      const asleepMin = deepMin + remMin + coreMin;

      daily.push({
        d, steps, distKm: Number((steps * 0.00072).toFixed(2)),
        ringMove: Math.round(steps * 0.045), ringEx: Math.round(22 + (i % 5) * 8), ringStand: 9 + (i % 3),
        hrAvg, hrMin: rhr - 4, hrMax: hrAvg + 42, rhr, hrv, spo2Avg,
        walkSpeed: Number((4.5 + Math.sin(i * 0.3) * 0.4).toFixed(2)),
        stepLen: Number((70 + Math.cos(i * 0.2) * 3).toFixed(1)),
        doubleSupport: 28.4, asymmetry: 2.1, steadiness: 96.2,
        hpDbAvg: Number((62 + (i % 4) * 3).toFixed(1)), hpDbMax: 78.4, envDbAvg: 54.2, sleepMin: asleepMin,
      });

      const bedRel = -0.5 + Math.sin(i * 0.4) * 0.8;
      const wakeRel = bedRel + (asleepMin + awakeMin) / 60;
      sleep.push({
        date: d, asleepMin, inBedMin: asleepMin + 30, coreMin, deepMin, remMin, awakeMin, unspecMin: 0,
        bedRelHr: Number(bedRel.toFixed(2)), wakeRelHr: Number(wakeRel.toFixed(2)), startStr: '23:30', endStr: '07:20',
      });

      // Intraday demo HR & steps
      months[ym].steps[d] = {};
      for (let h = 7; h <= 22; h++) {
        months[ym].steps[d][h] = Math.round((steps / 16) * (h === 18 ? 2.1 : 0.8));
        months[ym].hr.push([d, h * 3600 + 900, Math.round(hrAvg + Math.sin(h) * 14)]);
      }
      const midnightTs = Math.floor(new Date(d + 'T00:00:00').getTime() / 1000);
      months[ym].sleep.push(
        [d, midnightTs - 1800, midnightTs + 3600, 'core'],
        [d, midnightTs + 3600, midnightTs + 7800, 'deep'],
        [d, midnightTs + 7800, midnightTs + 13200, 'rem'],
        [d, midnightTs + 13200, midnightTs + 25200, 'core']
      );

      // Headphone demo listening per day
      const dev = devs[i % 2 === 0 ? 0 : (i % 5 === 0 ? 2 : 1)];
      const durSec = Math.round((75 + (i % 6) * 28) * 60);
      const db = Number((58 + (i % 5) * 3.8).toFixed(1));
      const hMap = { 9: Math.round(durSec * 0.2), 14: Math.round(durSec * 0.25), 21: Math.round(durSec * 0.35), 22: Math.round(durSec * 0.2) };
      hpDaily.push({ d, k: dev.key, s: durSec, w: db * durSec, wt: durSec, mx: db + 9.2, c: 12, h: hMap });
      const dtRec = devTotals[dev.key];
      dtRec.s += durSec; dtRec.w += db * durSec; dtRec.wt += durSec; dtRec.c += 12;
      if (db + 9.2 > dtRec.mx) dtRec.mx = db + 9.2;
      if (!dtRec.minD || d < dtRec.minD) dtRec.minD = d;
      if (!dtRec.maxD || d > dtRec.maxD) dtRec.maxD = d;
    }

    // Synthetic 512 Hz ECG waveform (30s)
    const fs = 512;
    const samples = [];
    for (let n = 0; n < fs * 30; n++) {
      const phase = ((n / fs) % 0.82) / 0.82;
      let uv = Math.sin(phase * Math.PI * 2) * 18;
      if (phase > 0.38 && phase < 0.42) uv += 620 * Math.exp(-Math.pow((phase - 0.40) / 0.008, 2));
      if (phase > 0.42 && phase < 0.45) uv -= 140 * Math.exp(-Math.pow((phase - 0.43) / 0.008, 2));
      if (phase > 0.56 && phase < 0.68) uv += 110 * Math.exp(-Math.pow((phase - 0.62) / 0.03, 2));
      samples.push(Number(uv.toFixed(1)));
    }

    // Synthetic GPX loop
    const gpxPts = [];
    for (let i = 0; i <= 120; i++) {
      const ang = (i / 120) * Math.PI * 2;
      const lat = 31.2304 + Math.sin(ang) * 0.006;
      const lon = 121.4737 + Math.cos(ang) * 0.008;
      const ele = Number((12 + Math.sin(ang * 2) * 8).toFixed(1));
      const spd = Number((5.2 + Math.cos(ang * 3) * 2.1).toFixed(1));
      gpxPts.push([lat, lon, ele, i * 25, spd, Number(((i / 120) * 4.2).toFixed(2)), 5.0]);
    }

    const demoBundle = {
      manifest: {
        id: 'demo_synthetic',
        displayName: '匿名演示数据集 (Demo)',
        importedAt: new Date().toISOString(),
        parseSeconds: 0.01,
        exportDate: today.toISOString().slice(0, 16),
        profile: { dob: '—', sex: 'HKBiologicalSexNotSet' },
        latestVitals: { height: { val: 174 }, weight: { val: 65.0 }, bmi: { val: 21.5 }, vo2Max: { val: 42.1 }, sixMinWalk: { val: 520 } },
        dateRange: { min: daily[0].d, max: daily[daily.length - 1].d },
        counts: { records: 48200, recordTypes: 18, activitySummaries: 60, sleepNights: 60, workouts: 2, audiograms: 1, sources: 3 },
        recordTypes: { HKQuantityTypeIdentifierStepCount: { count: 18400, unit: 'count', minDate: daily[0].d, maxDate: daily[daily.length - 1].d } },
        sources: { 'Demo Phone': 32000, 'Demo Watch': 16200 },
        ecgCount: 1, routeCount: 1, audiogramCount: 1, workoutCount: 2,
        anomalies: ['当前加载的是纯前端生成的匿名模拟数据，仅用于演示交互细节。'],
      },
      daily, sleep,
      workouts: [
        { type: 'Walking', date: daily[daily.length - 2].d, startDate: daily[daily.length - 2].d + ' 18:15:00', durationMin: 48.5, distanceKm: 4.2, activeKcal: 210, hrAvg: 112, hrMax: 134, routeSummary: { slug: 'demo_loop', distanceKm: 4.2 } },
        { type: 'Cycling', date: daily[daily.length - 6].d, startDate: daily[daily.length - 6].d + ' 08:20:00', durationMin: 35.0, distanceKm: 11.4, activeKcal: 265, hrAvg: 128, hrMax: 152 },
      ],
      audiograms: [{
        date: daily[daily.length - 5].d,
        points: [250, 500, 1000, 2000, 3000, 4000, 6000, 8000].map((hz, k) => ({ hz, leftDb: Number((2 + k * 1.1).toFixed(1)), rightDb: Number((1 + k * 0.9).toFixed(1)) })),
      }],
      ecgsMeta: [{ index: 0, recordedDate: daily[daily.length - 1].d + ' 09:30:00', classification: '竇性心律', device: 'Demo Watch', sampleRateHz: 512, durationSec: 30, estimatedBpm: 73, symptoms: '' }],
      ecgs: [{ index: 0, name: 'Demo', recordedDate: daily[daily.length - 1].d + ' 09:30:00', classification: '竇性心律', sampleRateHz: 512, durationSec: 30, estimatedBpm: 73, samples }],
      routes: {
        demo_loop: {
          bounds: { minLat: 31.2244, maxLat: 31.2364, minLon: 121.4657, maxLon: 121.4817 },
          stats: { distanceKm: 4.2, elevGainM: 32, avgSpeedKmh: 5.2 },
          points: gpxPts,
        },
      },
      events: { highHeartRate: [], audioExposure: [], symptoms: [] },
      headphones: {
        devices: devs.map((d) => ({
          ...d,
          durSec: devTotals[d.key].s,
          count: devTotals[d.key].c,
          avgDb: devTotals[d.key].wt > 0 ? Number((devTotals[d.key].w / devTotals[d.key].wt).toFixed(1)) : 60,
          maxDb: Number(devTotals[d.key].mx.toFixed(1)),
          minDate: devTotals[d.key].minD || daily[0].d,
          maxDate: devTotals[d.key].maxD || daily[daily.length - 1].d,
        })),
        daily: hpDaily,
        sessions: hpDaily.map((r) => [r.d, r.k, r.s]),
      },
      months,
    };

    await idbPut(demoBundle);
    await refreshDatasets(false);
    $('datasetSelect').value = demoBundle.manifest.id;
    await applyBundle(demoBundle);
    closeImportModal();
    switchPage('dashboard');
  }

  function redrawAllVisibleCharts() {
    if (!state.data) return;
    renderHeroAndLedger();
    drawHpDial();
    drawHpDailyChart();
    if (state.data.headphones) {
      const selectedDev = state.hpAggregatedDevices.find((d) => d.key === state.hpSelectedKey);
      renderHpMonthMatrix(selectedDev ? selectedDev.matchKeys : null);
    }
    renderTimelineAll();
    renderHeatmap();
    renderSleepArch();
    drawEcgCanvas();
    drawEcgMinimap();
    drawGpxMap();
    drawGpxProfile();
    drawAudiogram();
    if (state.drawerDate && !$('dayDrawer').classList.contains('hidden')) {
      openDayDrawer(state.drawerDate);
    }
  }

  // ---------- Event Wiring ----------
  function bindUIEvents() {
    refreshThemeColors();
    if ($('themeToggleBtn')) {
      $('themeToggleBtn').addEventListener('click', () => {
        const next = isDarkTheme() ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('pulse_theme', next); } catch (e) {}
        refreshThemeColors();
        redrawAllVisibleCharts();
      });
    }
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        try { if (localStorage.getItem('pulse_theme')) return; } catch (err) {}
        document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
        refreshThemeColors();
        redrawAllVisibleCharts();
      });
    }

    $('datasetSelect').addEventListener('change', (e) => loadDataset(e.target.value));

    // Product Landing <-> Dashboard page switching + Mobile Collapsible Topbar
    const topbarEl = document.querySelector('.topbar');
    const setMobileMenu = (open) => {
      if (!topbarEl) return;
      topbarEl.classList.toggle('mobile-open', open);
      const btn = $('mobileMenuBtn');
      if (btn) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = open ? '收起 ▴' : '工具 ▾';
      }
    };
    if ($('mobileMenuBtn')) {
      $('mobileMenuBtn').addEventListener('click', () => {
        setMobileMenu(!topbarEl.classList.contains('mobile-open'));
      });
    }
    window.addEventListener('scroll', () => {
      if (topbarEl && topbarEl.classList.contains('mobile-open')) {
        setMobileMenu(false);
      }
    }, { passive: true });
    $('topbarActions').addEventListener('click', (e) => {
      if (e.target.closest('button')) setMobileMenu(false);
    });

    $('pageSwitch').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => { setMobileMenu(false); switchPage(btn.dataset.page); });
    });
    $('brandHomeBtn').addEventListener('click', () => switchPage('landing'));
    if ($('cycleToneBtn')) {
      $('cycleToneBtn').addEventListener('click', () => {
        state.storyToneIdx = (state.storyToneIdx + 1) % 3;
        renderPoeticStories();
      });
    }
    $('landingImportBtn').addEventListener('click', openImportModal);
    $('landingEnterDashBtn').addEventListener('click', () => switchPage('dashboard'));
    $('landingDemoBtn').addEventListener('click', loadSyntheticDemo);
    $('modalDemoBtn').addEventListener('click', loadSyntheticDemo);
    $('clearLocalDataBtn').addEventListener('click', async () => {
      if (!confirm('确定清空当前浏览器本地保存的所有健康数据缓存吗？')) return;
      await idbClear();
      state.data = null;
      state.datasetId = null;
      $('datasetSelect').innerHTML = '';
      switchPage('landing');
    });

    // Nav pill active state
    $('navPills').querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', () => {
        $('navPills').querySelectorAll('a').forEach((x) => x.classList.remove('active'));
        a.classList.add('active');
      });
    });

    // Global presets & custom date pickers
    $('rangeSelector').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('rangeSelector').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.rangeDays = btn.dataset.range === 'all' ? 'all' : Number(btn.dataset.range);
        state.customSlice = null;
        state.customDateStart = null;
        state.customDateEnd = null;
        $('resetBrushBtn').classList.add('hidden');
        computeViewDaily();
        renderHeroAndLedger();
        renderTimelineAll();
        renderSleepArch();
        renderGaitSection();
        if (state.viewDaily.length > 0) updateHudForIndex(state.viewDaily.length - 1);
      });
    });

    const onGlobalDateChange = () => {
      const s = $('globalStartDate').value;
      const e = $('globalEndDate').value;
      if (s && e && s <= e) {
        $('rangeSelector').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        state.customSlice = null;
        state.customDateStart = s;
        state.customDateEnd = e;
        $('resetBrushBtn').classList.remove('hidden');
        computeViewDaily();
        renderHeroAndLedger();
        renderTimelineAll();
        renderSleepArch();
        renderGaitSection();
      }
    };
    $('globalStartDate').addEventListener('change', onGlobalDateChange);
    $('globalEndDate').addEventListener('change', onGlobalDateChange);

    $('resetBrushBtn').addEventListener('click', () => {
      state.customSlice = null;
      state.customDateStart = null;
      state.customDateEnd = null;
      $('resetBrushBtn').classList.add('hidden');
      computeViewDaily();
      renderHeroAndLedger();
      renderTimelineAll();
      renderSleepArch();
    });

    $('privacyBtn').addEventListener('click', () => {
      state.privacyMask = !state.privacyMask;
      $('privacyBtn').classList.toggle('active-privacy', state.privacyMask);
      if (state.data) {
        renderHeroAndLedger();
        if (state.ecgCurrent) {
          const owner = state.privacyMask ? '已隐藏' : (state.ecgCurrent.name || '—');
          $('ecgMetaSummary').textContent = `${state.ecgCurrent.recordedDate} · ${state.ecgCurrent.classification} · ${owner} · ${state.ecgCurrent.sampleRateHz} Hz`;
        }
        drawGpxProfile();
      }
    });

    // Headphone Studio controls
    $('hpGroupMode').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('hpGroupMode').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.hpGroupMode = btn.dataset.mode;
        state.hpSelectedKey = '__ALL__';
        rebuildHeadphoneDeviceList();
        updateHeadphoneStudioView();
      });
    });

    $('hpQuickRange').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('hpQuickRange').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        setHeadphoneDateRange(btn.dataset.hpRange);
      });
    });

    const onHpDateChange = () => {
      const s = $('hpStartDate').value;
      const e = $('hpEndDate').value;
      if (s && e && s <= e) {
        $('hpQuickRange').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        state.hpQuickRange = 'custom';
        state.hpStartDate = s;
        state.hpEndDate = e;
        updateHeadphoneStudioView();
      }
    };
    $('hpStartDate').addEventListener('change', onHpDateChange);
    $('hpEndDate').addEventListener('change', onHpDateChange);

    if ($('hpTrendGranularity')) {
      $('hpTrendGranularity').querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          $('hpTrendGranularity').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          state.hpTrendGranularity = btn.dataset.gran;
          state.hpDailyHoverIdx = null;
          $('hpChartTitle').textContent = state.hpTrendGranularity === 'month' ? '每月时长与峰值' : '每日时长与音量';
          drawHpDailyChart();
        });
      });
    }
    if ($('sharePersonaBtn')) {
      $('sharePersonaBtn').addEventListener('click', exportPersonaPng);
    }

    $('toggleProvenanceBtn').addEventListener('click', () => {
      const hidden = $('provenanceDrawer').classList.toggle('hidden');
      $('toggleProvenanceBtn').textContent = hidden ? '展开完整字段与设备清单' : '收起字段与设备清单';
    });

    $('heatmapMetric').addEventListener('change', (e) => { state.heatmapMetric = e.target.value; renderHeatmap(); });
    $('heatmapYear').addEventListener('change', (e) => { state.heatmapYear = e.target.value; renderHeatmap(); });

    $('sleepModeToggle').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('sleepModeToggle').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.sleepMode = btn.dataset.mode;
        renderSleepArch();
      });
    });

    $('ecgToolMode').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('ecgToolMode').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ecgTool = btn.dataset.tool;
      });
    });
    $('ecgSpeedToggle').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('ecgSpeedToggle').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ecgSpeedMmS = Number(btn.dataset.speed);
        drawEcgCanvas();
        drawEcgMinimap();
      });
    });
    $('ecgGainToggle').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('ecgGainToggle').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ecgGainMmMv = Number(btn.dataset.gain);
        drawEcgCanvas();
      });
    });

    $('workoutFilter').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('workoutFilter').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.workoutFilter = btn.dataset.filter;
        renderWorkoutTable();
      });
    });
    $('gpxResetBtn').addEventListener('click', () => {
      state.gpxView = { zoom: 1, panX: 0, panY: 0, drag: false, lastX: 0, lastY: 0 };
      drawGpxMap();
    });

    $('drawerCloseBtn').addEventListener('click', () => {
      $('dayDrawer').classList.add('hidden');
      $('dayDrawer').setAttribute('aria-hidden', 'true');
    });
    $('drawerPrevBtn').addEventListener('click', () => {
      const idx = state.dailyIndexMap.get(state.drawerDate);
      if (idx != null && idx > 0) openDayDrawer(state.data.daily[idx - 1].d);
    });
    $('drawerNextBtn').addEventListener('click', () => {
      const idx = state.dailyIndexMap.get(state.drawerDate);
      if (idx != null && idx < state.data.daily.length - 1) openDayDrawer(state.data.daily[idx + 1].d);
    });

    $('openImportBtn').addEventListener('click', openImportModal);
    $('closeImportBtn').addEventListener('click', closeImportModal);
    $('pickFileBtn').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', (e) => {
      if (e.target.files[0]) uploadAndImportFile(e.target.files[0]).catch((err) => alert(err.message));
    });
    const dz = $('dropzone');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault(); dz.classList.remove('dragover');
      if (e.dataTransfer.files[0]) uploadAndImportFile(e.dataTransfer.files[0]).catch((err) => alert(err.message));
    });

    bindHeadphoneEvents();
    bindTimelineInteractions();
    bindHeatmapEvents();
    bindEcgEvents();
    bindGpxEvents();

    window.addEventListener('resize', () => {
      if (!state.data) return;
      renderHeroAndLedger();
      drawHpDial();
      drawHpDailyChart();
      renderTimelineAll();
      renderHeatmap();
      renderSleepArch();
      drawEcgCanvas();
      drawEcgMinimap();
      drawGpxMap();
      drawGpxProfile();
      drawAudiogram();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
