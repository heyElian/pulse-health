<?php
declare(strict_types=1);

$phpWarnings = [];
if (!class_exists('ZipArchive')) {
    $phpWarnings[] = '缺少 PHP ext-zip 扩展（ZipArchive），无法解压 .zip 导出包。';
}
if (!class_exists('XMLReader')) {
    $phpWarnings[] = '缺少 PHP ext-xmlreader 扩展（XMLReader），无法流式解析 XML。';
}
?>
<!DOCTYPE html>
<html lang="zh-Hans">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>轻脉健康 · Apple Health 私有可视化工作台</title>
  <script>
    (function () {
      try {
        var saved = localStorage.getItem('pulse_theme');
        var dark = saved ? (saved === 'dark') : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      } catch (e) {}
    })();
  </script>
  <link rel="stylesheet" href="assets/style.css?v=9">
</head>
<body>
  <!-- iOS Airy Navigation Bar -->
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand" id="brandHomeBtn" role="button" tabindex="0">
        <span class="brand-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M12 21s-7-4.4-9.3-9C1 8.5 3.1 4.5 7 4.5c2.1 0 3.8 1.2 5 2.7 1.2-1.5 2.9-2.7 5-2.7 3.9 0 6 4 4.3 7.5C19 16.6 12 21 12 21z" fill="#FF3B30"/>
          </svg>
        </span>
        <div class="brand-text">
          <span class="brand-title">轻脉健康</span>
          <span class="brand-sub" id="headerExportMeta">私有化 Apple 健康可视化工作台</span>
        </div>
      </div>

      <div class="ios-segment" id="pageSwitch">
        <button type="button" data-page="landing" class="active">首页</button>
        <button type="button" data-page="dashboard">面板</button>
      </div>

      <button type="button" id="mobileMenuBtn" class="mobile-menu-btn" aria-expanded="false">工具 ▾</button>

      <div class="topbar-actions" id="topbarActions">
        <select id="datasetSelect" class="ios-select hidden" title="切换当前浏览器已导入的数据包"></select>
        <button type="button" id="themeToggleBtn" class="ios-pill-btn" title="切换深色 / 浅色外观">
          <span class="theme-icon" id="themeIcon">◐</span><span id="themeLabel">深色</span>
        </button>
        <button type="button" id="clearLocalDataBtn" class="ios-pill-btn hidden" title="从当前浏览器 IndexedDB 删除已保存数据">清空数据</button>
        <button type="button" id="privacyBtn" class="ios-pill-btn hidden active-privacy" title="隐藏姓名、出生日期与精确 GPS 坐标">
          <span class="dot-indicator"></span>隐私保护
        </button>
        <a class="ios-pill-btn" href="https://github.com/heyElian/pulse-health" target="_blank" rel="noopener" title="GitHub 开源仓库 · heyElian/pulse-health" style="text-decoration:none">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>GitHub
        </a>
        <button type="button" id="openImportBtn" class="ios-btn-primary">导入健康数据</button>
      </div>
    </div>
  </header>

  <?php if (!empty($phpWarnings)): ?>
    <div class="banner-alert">
      <?php foreach ($phpWarnings as $w): ?>
        <div><?= htmlspecialchars($w, ENT_QUOTES, 'UTF-8') ?></div>
      <?php endforeach; ?>
    </div>
  <?php endif; ?>

  <!-- ==================== 1. PRODUCT SHOWCASE LANDING VIEW ==================== -->
  <div id="landingView" class="landing-wrap">
    <section class="landing-hero">
      <div class="hero-copy">
        <span class="ios-badge">专为 Apple 健康导出包打造 · 运行于你的 PHP 服务器</span>
        <h1 class="landing-h1">把零散的健康记录，<br>变成轻盈可读的日常图景。</h1>
        <p class="landing-desc">
          导入 iPhone「健康」App 导出的 <code>.zip</code> 或 <code>.xml</code> 文件，自动识别你的每一副耳机听歌时长、全天步数与心率脉搏、夜间睡眠规律、512 Hz 心电波形与户外 GPX 路线。无需第三方云端，全部在你的私有空间内解析呈现。
        </p>
        <div class="landing-cta-row">
          <button type="button" class="ios-btn-primary large" id="landingImportBtn">导入导出包 (.zip / .xml)</button>
          <button type="button" class="ios-btn-secondary large" id="landingEnterDashBtn">查看数据面板 →</button>
          <button type="button" class="ios-pill-btn" id="landingDemoBtn" style="padding:10px 16px;font-size:13px">加载匿名演示数据</button>
        </div>
        <div class="landing-trust-row">
          <span>流式解析百兆级 XML</span>
          <span>·</span>
          <span>服务器零留存（解析完即删）</span>
          <span>·</span>
          <span>仅保存在你的浏览器本地</span>
        </div>
      </div>

      <!-- Clean Non-Personal iOS Product Widget Preview -->
      <div class="hero-showcase">
        <div class="showcase-card">
          <div class="sc-top">
            <span class="sc-icon bg-orange">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 13a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-1.5v-6H20m-16 0h3.5v6H6a2 2 0 0 1-2-2v-5z" stroke="#FF9500" stroke-width="2" stroke-linecap="round"/></svg>
            </span>
            <span class="sc-title">耳机聆听声景</span>
            <span class="sc-pill">自由选时段</span>
          </div>
          <div class="sc-metric">3h 24m <span class="sc-sub">今日聆听 · 61.4 dB</span></div>
          <div class="sc-bars" aria-hidden="true">
            <span style="height:35%"></span><span style="height:60%"></span><span style="height:48%"></span>
            <span style="height:82%"></span><span style="height:70%"></span><span style="height:95%" class="accent-orange"></span>
            <span style="height:55%"></span><span style="height:42%"></span>
          </div>
        </div>

        <div class="showcase-row-2">
          <div class="showcase-card mini">
            <div class="sc-top">
              <span class="sc-icon bg-red">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M3 12h4l2.5-6 4 12 2.5-6H21" stroke="#FF3B30" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
              <span class="sc-title">心电与卡尺</span>
            </div>
            <div class="sc-metric sm">72 <span class="sc-sub">bpm · 512 Hz</span></div>
          </div>

          <div class="showcase-card mini">
            <div class="sc-top">
              <span class="sc-icon bg-blue">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" stroke="#007AFF" stroke-width="2" stroke-linecap="round"/></svg>
              </span>
              <span class="sc-title">睡眠节律</span>
            </div>
            <div class="sc-metric sm">7h 45m <span class="sc-sub">深睡 + REM</span></div>
          </div>
        </div>
      </div>
    </section>

    <!-- Feature Bento Grid -->
    <section class="landing-section">
      <div class="landing-sec-head">
        <h2>为个人回顾与细腻交互而设计</h2>
        <p>摒弃繁杂表格堆砌，以轻盈的 iOS 卡片组织每一类生命体征与声学体验</p>
      </div>

      <div class="feature-bento">
        <div class="feature-card">
          <div class="feat-icon bg-orange">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 13a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-1.5v-6H20m-16 0h3.5v6H6a2 2 0 0 1-2-2v-5z" stroke="#FF9500" stroke-width="1.9" stroke-linecap="round"/></svg>
          </div>
          <h3>每一副耳机的听歌时长</h3>
          <p>自动区分并合并你的不同蓝牙与有线耳机，点击任意一副即可筛选任意日期区间，呈现 24 小时圆形聆听时钟与声压变化。</p>
        </div>

        <div class="feature-card">
          <div class="feat-icon bg-green">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 18h16M7 14v-4m5 4V6m5 8v-6" stroke="#34C759" stroke-width="2" stroke-linecap="round"/></svg>
          </div>
          <h3>多轨联动与单日抽屉</h3>
          <p>步数、心率、HRV、血氧与睡眠共享同一条时间准线。横向拖拽即可放大区间，点击任意一天弹出 24 小时散点与分期明细。</p>
        </div>

        <div class="feature-card">
          <div class="feat-icon bg-red">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M3 12h4l2.5-6 4 12 2.5-6H21" stroke="#FF3B30" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <h3>512 Hz 心电波形与卡尺</h3>
          <p>还原真实走纸网格，自由切换 25/50 mm/s 与增益；按住拖拽两个波峰，立刻算出 R-R 毫秒间距与瞬时心率。</p>
        </div>

        <div class="feature-card">
          <div class="feat-icon bg-blue">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 17l5-5 4 3 7-8" stroke="#007AFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <h3>GPX 轨迹与纯音听力图</h3>
          <p>把运动路径、海拔爬升与实时速度联动在同一画布上滑动回放，并收录 AirPods 纯音测听曲线对比听力状态。</p>
        </div>
      </div>
    </section>

    <!-- Visual iPhone Export Guide + 3-Step Workflow -->
    <section class="landing-section">
      <div class="landing-sec-head">
        <h2>只需一分钟，导出你的 Apple 健康资料</h2>
        <p>无需越狱或安装第三方 App，使用 iPhone 自带「健康」即可直接导出</p>
      </div>

      <div class="export-guide-card">
        <div class="guide-path-bar">
          <span class="guide-chip"><span class="guide-dot"></span>1. 打开手机「健康」App</span>
          <span class="guide-arrow">→</span>
          <span class="guide-chip"><span class="guide-dot"></span>2. 点击右上角个人头像</span>
          <span class="guide-arrow">→</span>
          <span class="guide-chip"><span class="guide-dot"></span>3. 滑到底部「导出所有健康资料」</span>
          <span class="guide-arrow">→</span>
          <span class="guide-chip accent"><span class="guide-dot"></span>4. 存储到“文件”并上传 .zip</span>
        </div>

        <div class="steps-grid-4">
          <div class="step-mini-card">
            <div class="step-visual">
              <div class="ios-mock-icon red-heart">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-4.4-9.3-9C1 8.5 3.1 4.5 7 4.5c2.1 0 3.8 1.2 5 2.7 1.2-1.5 2.9-2.7 5-2.7 3.9 0 6 4 4.3 7.5C19 16.6 12 21 12 21z" fill="#FF3B30"/></svg>
              </div>
              <span class="step-idx">STEP 01</span>
            </div>
            <h4>打开手机「健康」App</h4>
            <p>在 iPhone 主屏幕找到白底红心的「健康」App，进入「摘要」页面。</p>
          </div>

          <div class="step-mini-card">
            <div class="step-visual">
              <div class="ios-mock-icon blue-avatar">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="4" stroke="#007AFF" stroke-width="2"/><path d="M4 20c0-3.3 3.6-5.5 8-5.5s8 2.2 8 5.5" stroke="#007AFF" stroke-width="2" stroke-linecap="round"/></svg>
              </div>
              <span class="step-idx">STEP 02</span>
            </div>
            <h4>点击右上角个人头像</h4>
            <p>点击页面右上角的圆形头像图标，打开你的健康资料与设置页。</p>
          </div>

          <div class="step-mini-card">
            <div class="step-visual">
              <div class="ios-mock-icon orange-export">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 15V4m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke="#FF9500" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </div>
              <span class="step-idx">STEP 03</span>
            </div>
            <h4>滑到底部「导出所有资料」</h4>
            <p>一直向下滑动到页面最底部，点击「导出所有健康资料」并确认导出（iOS 会打包数十秒）。</p>
          </div>

          <div class="step-mini-card">
            <div class="step-visual">
              <div class="ios-mock-icon green-zip">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7z" stroke="#34C759" stroke-width="2"/><path d="M12 11v5m0 0l-2-2m2 2l2-2" stroke="#34C759" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </div>
              <span class="step-idx">STEP 04</span>
            </div>
            <h4>保存 .zip 并直接拖入</h4>
            <p>在系统分享面板点击「存储到“文件”」，得到压缩包（如 <code>export.zip</code> / <code>輸出.zip</code>），直接拖入上传，无需提前解压。</p>
          </div>
        </div>
      </div>
    </section>
  </div>

  <!-- ==================== 2. IOS-STYLE HEALTH DASHBOARD VIEW ==================== -->
  <div id="dashboardView" class="hidden">
    <!-- Sticky iOS Filter & Section Bar -->
    <div class="dash-toolbar-wrap">
      <div class="dash-toolbar">
        <nav class="nav-pills" id="navPills">
          <a href="#secHero" class="active">概览</a>
          <a href="#secHeadphone">耳机听歌</a>
          <a href="#secTimeline">节律趋势</a>
          <a href="#secSleep">睡眠热力</a>
          <a href="#secEcg">心电图</a>
          <a href="#secWorkouts">运动轨迹</a>
          <a href="#secHearing">听力与明细</a>
        </nav>

        <div class="dash-date-tools">
          <div class="ios-date-pill">
            <input type="date" id="globalStartDate" class="date-input" title="起始日期">
            <span class="muted">至</span>
            <input type="date" id="globalEndDate" class="date-input" title="结束日期">
          </div>

          <div class="ios-segment compact" id="rangeSelector" role="group" aria-label="快速时间范围">
            <button type="button" data-range="7">7天</button>
            <button type="button" data-range="30" class="active">30天</button>
            <button type="button" data-range="90">90天</button>
            <button type="button" data-range="365">1年</button>
            <button type="button" data-range="all">全部</button>
          </div>

          <button type="button" id="resetBrushBtn" class="ios-pill-btn hidden">重置缩放</button>
        </div>
      </div>

      <!-- Subtle Live Focus Pill Strip -->
      <div class="hud-bar">
        <span class="hud-label">准线聚焦</span>
        <span class="hud-chip" id="hudDate">—</span>
        <span class="hud-chip" id="hudSteps">—</span>
        <span class="hud-chip" id="hudHr">—</span>
        <span class="hud-chip" id="hudSleep">—</span>
        <span class="hud-chip" id="hudAudio">—</span>
        <span class="hud-tip muted">拖拽图表横向框选缩放 · 点击日期柱检视单日明细</span>
      </div>
    </div>

    <main class="container" id="appMain">
      <!-- 01 / iOS Bento Overview -->
      <section class="section" id="secHero">
        <div class="hero-top-row">
          <div>
            <h1 class="dash-title" id="heroTitle">健康数据概览</h1>
            <p class="dash-subtitle" id="heroSub">正在读取本地缓存...</p>
          </div>
          <div class="hero-meta-pills" id="profileTags"></div>
        </div>

        <div class="bento-hero">
          <article class="ios-card bento-wide" id="bentoHeadphone">
            <div class="bento-head">
              <span class="card-badge orange">耳机累计聆听</span>
              <a href="#secHeadphone" class="bento-link">筛选设备与时段 →</a>
            </div>
            <div class="bento-num-row">
              <span class="bento-big tnum" id="heroHpHours">—</span>
              <span class="bento-unit">小时</span>
              <span class="bento-delta tnum" id="heroHpMeta">—</span>
            </div>
            <div class="device-share-bar" id="heroHpBar"></div>
            <div class="bento-foot tnum muted" id="heroHpTop">—</div>
          </article>

          <article class="ios-card">
            <div class="bento-head">
              <span class="card-badge green">日均步数</span>
              <span class="bento-tag tnum" id="heroMoveTag">—</span>
            </div>
            <div class="bento-num-row">
              <span class="bento-big tnum" id="heroSteps">—</span>
              <span class="bento-unit">步</span>
            </div>
            <canvas id="sparkSteps" height="44"></canvas>
          </article>

          <article class="ios-card">
            <div class="bento-head">
              <span class="card-badge red">平均心率</span>
              <span class="bento-tag tnum" id="heroHrvTag">—</span>
            </div>
            <div class="bento-num-row">
              <span class="bento-big tnum" id="heroHr">—</span>
              <span class="bento-unit">bpm</span>
            </div>
            <canvas id="sparkHr" height="44"></canvas>
          </article>

          <article class="ios-card">
            <div class="bento-head">
              <span class="card-badge blue">平均夜间睡眠</span>
              <span class="bento-tag tnum" id="heroSleepTag">—</span>
            </div>
            <div class="bento-num-row">
              <span class="bento-big tnum" id="heroSleep">—</span>
              <span class="bento-unit">小时</span>
            </div>
            <canvas id="sparkSleep" height="44"></canvas>
          </article>
        </div>

        <div class="stat-ribbon tnum" id="statRibbon"></div>

        <!-- Poetic Data-Driven Wrapped Narrative -->
        <div class="ios-card story-card" id="storyCard">
          <div class="story-head">
            <span class="card-badge red">时间诗行 · 你的身体与旋律备忘录</span>
            <button type="button" class="ios-pill-btn" id="cycleToneBtn">换一组措辞</button>
          </div>
          <div class="story-grid" id="storyGrid"></div>
        </div>
      </section>

      <!-- 02 / Headphone Listening Studio -->
      <section class="section" id="secHeadphone">
        <div class="section-head">
          <div>
            <h2>耳机听歌时长与声景</h2>
            <p class="sec-sub">点选任意一副耳机，自由指定日期区间，查看每天聆听时长、24 小时时段偏好与音量变化</p>
          </div>
          <div class="ios-segment compact" id="hpGroupMode">
            <button type="button" data-mode="merged" class="active">按耳机名合并</button>
            <button type="button" data-mode="split">区分设备来源</button>
          </div>
        </div>

        <div class="hp-studio">
          <aside class="ios-card hp-device-panel">
            <div class="panel-head-tight">
              <span class="panel-title-sm">我的耳机设备</span>
              <span class="tnum muted small" id="hpDeviceCountLabel">—</span>
            </div>
            <div class="hp-device-list" id="hpDeviceList"></div>
          </aside>

          <div class="ios-card hp-stage">
            <div class="hp-toolbar">
              <div class="hp-active-title">
                <span class="hp-dot"></span>
                <div>
                  <div class="hp-selected-name" id="hpSelectedName">全部耳机</div>
                  <div class="tnum muted small" id="hpSelectedSpan">—</div>
                </div>
              </div>

              <div class="hp-time-controls">
                <div class="ios-date-pill">
                  <input type="date" id="hpStartDate" class="date-input">
                  <span class="muted">至</span>
                  <input type="date" id="hpEndDate" class="date-input">
                </div>
                <div class="ios-segment compact" id="hpQuickRange">
                  <button type="button" data-hp-range="7">7天</button>
                  <button type="button" data-hp-range="30">30天</button>
                  <button type="button" data-hp-range="90">90天</button>
                  <button type="button" data-hp-range="active">活跃期</button>
                  <button type="button" data-hp-range="all" class="active">全部</button>
                </div>
              </div>
            </div>

            <div class="hp-poetic-line" id="hpPoeticLine">—</div>

            <div class="hp-kpis">
              <div class="hp-kpi">
                <span class="hp-kpi-k">选中区间累计聆听</span>
                <span class="hp-kpi-v tnum" id="hpTotalDur">—</span>
              </div>
              <div class="hp-kpi">
                <span class="hp-kpi-k">有听歌日均值</span>
                <span class="hp-kpi-v tnum" id="hpDailyAvg">—</span>
              </div>
              <div class="hp-kpi">
                <span class="hp-kpi-k">加权平均音量</span>
                <span class="hp-kpi-v tnum" id="hpAvgDb">—</span>
              </div>
              <div class="hp-kpi">
                <span class="hp-kpi-k">峰值声压 / 最常听时段</span>
                <span class="hp-kpi-v tnum" id="hpPeakAndHour">—</span>
              </div>
            </div>

            <div class="hp-charts-grid">
              <div class="hp-subpanel">
                <div class="panel-head-tight">
                  <span class="panel-title-sm">24 小时聆听时钟</span>
                  <span class="tnum muted small" id="hpDialHover">悬停扇区查看</span>
                </div>
                <canvas id="canvasHpDial" height="230"></canvas>
                <div class="hp-weekday-note tnum muted small" id="hpWeekdayPeak">—</div>
              </div>

              <div class="hp-subpanel">
                <div class="panel-head-tight">
                  <div class="hp-chart-head-left">
                    <span class="panel-title-sm" id="hpChartTitle">每日时长与音量</span>
                    <div class="ios-segment compact" id="hpTrendGranularity">
                      <button type="button" data-gran="day" class="active">按日</button>
                      <button type="button" data-gran="month">按月</button>
                    </div>
                  </div>
                  <span class="tnum muted small" id="hpDailyHover">悬停查看 · 点击检视</span>
                </div>
                <canvas id="canvasHpDaily" height="230"></canvas>
              </div>
            </div>

            <!-- 6-Grid Session Highlights & Listening Persona + Monthly Matrix -->
            <div class="hp-insights-row">
              <div class="hp-subpanel hp-persona-panel" id="hpPersonaCard">
                <div class="panel-head-tight">
                  <span class="card-badge blue">聆听人格</span>
                  <button type="button" class="ios-pill-btn" id="sharePersonaBtn">导出人格卡 PNG</button>
                </div>
                <div class="persona-code tnum" id="personaCode">—</div>
                <div class="persona-title" id="personaTitle">—</div>
                <div class="persona-quote" id="personaQuote">—</div>
                <div class="persona-axes" id="personaAxes"></div>
              </div>

              <div class="hp-right-insights">
                <div class="hp-session-grid" id="hpSessionGrid"></div>
                <div class="hp-subpanel" id="hpMonthMatrixCard">
                  <div class="panel-head-tight">
                    <span class="panel-title-sm">月度聆听日历（点击格子筛选该月）</span>
                    <span class="tnum muted small" id="hpStreakLabel">—</span>
                  </div>
                  <div id="hpMonthMatrix" class="hp-month-matrix"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 03 / Multi-Track Timeline -->
      <section class="section" id="secTimeline">
        <div class="section-head">
          <div>
            <h2>全天节律多轨对比</h2>
            <p class="sec-sub tnum" id="timelineWindowLabel">横向拖拽可缩放日期 · 点击柱条弹出单日详情</p>
          </div>
        </div>

        <div class="ios-card timeline-stack">
          <div class="track-header">
            <div class="track-title"><span class="swatch swatch-slate"></span>每日步数与 7 日趋势</div>
            <div class="track-readout tnum" id="readoutTrackA">—</div>
          </div>
          <canvas class="sync-canvas" id="canvasSteps" height="126"></canvas>

          <div class="track-divider"></div>

          <div class="track-header">
            <div class="track-title"><span class="swatch swatch-red"></span>心率区间 (最低–最高 / 均值) · 静息心率 · 高心率提醒</div>
            <div class="track-readout tnum" id="readoutTrackB">—</div>
          </div>
          <canvas class="sync-canvas" id="canvasHr" height="142"></canvas>

          <div class="track-divider"></div>

          <div class="track-header">
            <div class="track-title"><span class="swatch swatch-green"></span>心率变异性 HRV (ms) 与血氧饱和度 (%)</div>
            <div class="track-readout tnum" id="readoutTrackC">—</div>
          </div>
          <canvas class="sync-canvas" id="canvasVitals" height="118"></canvas>

          <div class="track-divider"></div>

          <div class="track-header">
            <div class="track-title"><span class="swatch swatch-blue"></span>睡眠分期构成 (深睡 / 核心 / REM / 清醒)</div>
            <div class="track-readout tnum" id="readoutTrackD">—</div>
          </div>
          <canvas class="sync-canvas" id="canvasSleepTrack" height="118"></canvas>
        </div>
      </section>

      <!-- 04 / Annual Matrix & Sleep Clock Drift -->
      <section class="section two-col" id="secSleep">
        <div class="ios-card">
          <div class="panel-head">
            <div>
              <h3>年度健康日历</h3>
              <span class="muted small">点击小方格查看当天 24 小时明细</span>
            </div>
            <div class="panel-controls">
              <select id="heatmapMetric" class="ios-select compact">
                <option value="steps">步数</option>
                <option value="ringMove">活动消耗 (kcal)</option>
                <option value="sleepMin">睡眠时长</option>
                <option value="hrAvg">日均心率</option>
              </select>
              <select id="heatmapYear" class="ios-select compact"></select>
            </div>
          </div>
          <canvas id="canvasHeatmap" height="164"></canvas>
          <div class="heatmap-footer">
            <span class="tnum muted" id="heatmapHoverInfo">悬停查看单日</span>
            <div class="legend-steps" id="heatmapLegend"></div>
          </div>
        </div>

        <div class="ios-card">
          <div class="panel-head">
            <div>
              <h3>作息时刻与分期比例</h3>
              <span class="muted small">观察入睡时间是否后移</span>
            </div>
            <div class="ios-segment compact" id="sleepModeToggle">
              <button type="button" data-mode="clock" class="active">入睡-醒来时刻</button>
              <button type="button" data-mode="stages">分期比例</button>
            </div>
          </div>
          <canvas id="canvasSleepArch" height="176"></canvas>
          <div class="sleep-summary-bar tnum" id="sleepArchFooter">—</div>
        </div>
      </section>

      <!-- 05 / ECG Waveform Studio -->
      <section class="section" id="secEcg">
        <div class="section-head">
          <div>
            <h2>心电波形与 R-R 卡尺</h2>
            <p class="sec-sub">512 Hz 原始采样 · 在卡尺模式下按住拖拽两个波峰即可测出间期与瞬时心率</p>
          </div>
          <div class="sec-actions">
            <div class="ios-segment compact" id="ecgToolMode">
              <button type="button" data-tool="caliper" class="active">卡尺测距</button>
              <button type="button" data-tool="pan">拖拽波形</button>
            </div>
            <div class="ios-segment compact" id="ecgSpeedToggle">
              <button type="button" data-speed="25" class="active">25 mm/s</button>
              <button type="button" data-speed="50">50 mm/s</button>
            </div>
            <div class="ios-segment compact" id="ecgGainToggle">
              <button type="button" data-gain="10" class="active">10 mm/mV</button>
              <button type="button" data-gain="20">20 mm/mV</button>
              <button type="button" data-gain="5">5 mm/mV</button>
            </div>
          </div>
        </div>

        <div class="ecg-workspace ios-card">
          <aside class="ecg-list" id="ecgList"></aside>
          <div class="ecg-stage">
            <div class="ecg-meta-bar">
              <div class="tnum" id="ecgMetaSummary">选择左侧心电记录...</div>
              <div class="caliper-readout tnum" id="caliperReadout">按住拖拽两个 R 波峰测量心率</div>
            </div>
            <div class="ecg-canvas-frame">
              <canvas id="canvasEcg" height="255"></canvas>
            </div>
            <div class="ecg-minimap-row">
              <canvas id="canvasEcgMini" height="42"></canvas>
            </div>
          </div>
        </div>
      </section>

      <!-- 06 / Workouts & GPX Route -->
      <section class="section" id="secWorkouts">
        <div class="section-head">
          <div>
            <h2>体能训练与 GPX 轨迹回放</h2>
            <p class="sec-sub">选中含 GPX 标签的训练记录，下方海拔速度曲线可联动轨迹定位点</p>
          </div>
          <div class="ios-segment compact" id="workoutFilter">
            <button type="button" data-filter="all" class="active">全部</button>
            <button type="button" data-filter="gpx">含 GPX 轨迹</button>
            <button type="button" data-filter="Walking">步行</button>
            <button type="button" data-filter="Cycling">骑行</button>
            <button type="button" data-filter="Other">其他</button>
          </div>
        </div>

        <div class="workout-workspace">
          <div class="ios-card workout-table-card">
            <div class="table-scroll tall">
              <table class="data-table" id="workoutTable">
                <thead>
                  <tr>
                    <th>开始时间</th>
                    <th>类型</th>
                    <th class="num">时长</th>
                    <th class="num">距离</th>
                    <th class="num">热量</th>
                    <th class="num">心率</th>
                    <th>轨迹</th>
                  </tr>
                </thead>
                <tbody></tbody>
              </table>
            </div>
          </div>

          <div class="ios-card gpx-panel">
            <div class="panel-head">
              <div>
                <div class="gpx-title" id="gpxTitle">点击左侧「GPX」训练记录加载轨迹</div>
              </div>
              <button type="button" id="gpxResetBtn" class="ios-pill-btn hidden">居中</button>
            </div>
            <canvas id="canvasGpxMap" height="236"></canvas>
            <div class="gpx-profile-wrap">
              <div class="track-header">
                <span class="muted small">海拔与速度剖面</span>
                <span class="tnum small" id="gpxScrubReadout">—</span>
              </div>
              <canvas id="canvasGpxProfile" height="88"></canvas>
            </div>
          </div>
        </div>
      </section>

      <!-- 07 / Audiogram & Data Ledger -->
      <section class="section" id="secHearing">
        <div class="two-col">
          <div class="ios-card">
            <div class="panel-head">
              <div>
                <h3>纯音听力图</h3>
                <span class="muted small">来自 AirPods 听力测试</span>
              </div>
              <div class="ios-segment compact" id="audiogramToggle"></div>
            </div>
            <canvas id="canvasAudiogram" height="200"></canvas>
            <div class="audio-stats tnum" id="audioSummary">—</div>
          </div>

          <div class="ios-card">
            <div class="panel-head">
              <div>
                <h3>步态与数据总账</h3>
                <span class="muted small">步行指标与数据质量标注</span>
              </div>
              <button type="button" class="ios-pill-btn" id="toggleProvenanceBtn">展开全部字段与数据源</button>
            </div>
            <div class="gait-grid" id="gaitGrid"></div>
            <div class="notes-strip" id="anomaliesStrip"></div>
          </div>
        </div>

        <div class="ios-card provenance-drawer hidden" id="provenanceDrawer">
          <div class="prov-cols">
            <div>
              <div class="panel-title-sm" style="margin-bottom:8px">HealthKit 记录类型统计</div>
              <div class="table-scroll">
                <table class="data-table" id="recordTypesTable">
                  <thead>
                    <tr>
                      <th>类型标识符</th>
                      <th class="num">条数</th>
                      <th>单位</th>
                      <th>日期跨度</th>
                    </tr>
                  </thead>
                  <tbody></tbody>
                </table>
              </div>
            </div>
            <div>
              <div class="panel-title-sm" style="margin-bottom:8px">来源设备统计</div>
              <div class="table-scroll">
                <table class="data-table" id="sourcesTable">
                  <thead>
                    <tr>
                      <th>来源名称</th>
                      <th class="num">条数</th>
                      <th class="num">占比</th>
                    </tr>
                  </thead>
                  <tbody></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>

  <footer style="text-align:center;padding:28px 16px 36px">
    <a href="https://github.com/heyElian/pulse-health" target="_blank" rel="noopener" title="GitHub 开源仓库 · heyElian/pulse-health" style="display:inline-flex;align-items:center;gap:7px;color:var(--ink-2,#666);text-decoration:none;font-size:13px">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
      heyElian/pulse-health · GitHub 开源
    </a>
  </footer>

  <!-- iOS Sheet Day Inspector Drawer -->
  <aside class="drawer hidden" id="dayDrawer" aria-hidden="true">
    <div class="drawer-header">
      <div>
        <span class="muted small">单日明细</span>
        <h3 class="tnum" id="drawerDateTitle">—</h3>
      </div>
      <div class="drawer-nav">
        <button type="button" class="ios-pill-btn" id="drawerPrevBtn">← 前一天</button>
        <button type="button" class="ios-pill-btn" id="drawerNextBtn">后一天 →</button>
        <button type="button" class="ios-pill-btn" id="drawerCloseBtn">完成</button>
      </div>
    </div>
    <div class="drawer-body">
      <div class="drawer-kpis" id="drawerKpis"></div>

      <div class="drawer-block">
        <div class="panel-title-sm">24 小时瞬时心率</div>
        <canvas id="canvasDayHr" height="145"></canvas>
      </div>

      <div class="drawer-block">
        <div class="panel-title-sm">24 小时分时步数</div>
        <canvas id="canvasDaySteps" height="110"></canvas>
      </div>

      <div class="drawer-block">
        <div class="panel-title-sm">夜间睡眠结构</div>
        <canvas id="canvasDaySleep" height="90"></canvas>
        <div class="tnum muted small" id="drawerSleepText">—</div>
      </div>

      <div class="drawer-block" id="drawerExtraBlock"></div>
    </div>
  </aside>

  <!-- iOS Modal Importer -->
  <div class="modal-backdrop hidden" id="importModal">
    <div class="modal-card">
      <div class="modal-head">
        <div>
          <h3>导入 Apple 健康导出包</h3>
          <span class="muted small">支持 .zip 完整导出包或单独的导出 XML 文件</span>
        </div>
        <button type="button" class="ios-pill-btn" id="closeImportBtn">关闭</button>
      </div>

      <div class="modal-guide-box">
        <div class="modal-guide-title">如何从 iPhone 获取导出文件？</div>
        <div class="modal-guide-steps">
          <span><b>1.</b> 打开手机「健康」App</span>
          <span class="muted">→</span>
          <span><b>2.</b> 点右上角头像</span>
          <span class="muted">→</span>
          <span><b>3.</b> 滑到底部点「导出所有健康资料」</span>
          <span class="muted">→</span>
          <span><b>4.</b> 存储到“文件”后直接上传该 <code>.zip</code>（无需解压）</span>
        </div>
      </div>

      <div class="dropzone" id="dropzone">
        <input type="file" id="fileInput" accept=".zip,.xml" class="hidden">
        <div class="dropzone-title">将健康导出压缩包 (.zip) 或 XML 拖入此处</div>
        <div class="dropzone-sub">768 KB 分片上传 + 服务端流式解析 · 解析完成后立即删除服务器临时文件</div>
        <button type="button" class="ios-btn-primary" id="pickFileBtn">选择本地文件</button>
      </div>

      <div class="import-progress hidden" id="importProgress">
        <div class="progress-label tnum" id="importStatusText">准备上传...</div>
        <div class="progress-track"><div class="progress-fill" id="importProgressBar"></div></div>
      </div>

      <div class="workspace-files">
        <div class="local-file-row">
          <div class="small muted">服务器不保存任何个人数据，解析结果仅存放在当前浏览器的 IndexedDB。你也可以先体验纯前端生成的匿名模拟数据：</div>
          <button type="button" class="ios-pill-btn" id="modalDemoBtn" style="flex-shrink:0">体验匿名演示</button>
        </div>
      </div>
    </div>
  </div>

  <script src="assets/app.js?v=9"></script>
</body>
</html>
