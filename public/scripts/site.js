/* 节点库2027 — 统一外置交互脚本（严格兼容 script-src 'self' 'wasm-unsafe-eval'，无 unsafe-inline） */
(function () {
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function initDrawer() {
    var btn = document.querySelector('[data-drawer-toggle]');
    var drawer = document.querySelector('[data-mobile-drawer]');
    if (!btn || !drawer) return;
    function close() {
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-label', '展开导航菜单');
      drawer.hidden = true;
    }
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      if (open) close();
      else {
        btn.setAttribute('aria-expanded', 'true');
        btn.setAttribute('aria-label', '收起导航菜单');
        drawer.hidden = false;
      }
    });
    drawer.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', close);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !drawer.hidden) close();
    });
  }

  function initCopy() {
    var toast = document.getElementById('jdk-toast');
    var timer = null;
    function showToast(msg) {
      if (!toast) return;
      toast.textContent = msg;
      toast.hidden = false;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { toast.hidden = true; }, 2400);
    }
    document.addEventListener('click', function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest('[data-copy-code]') : null;
      if (!el) return;
      var code = el.getAttribute('data-copy-code') || '';
      if (!code) return;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(code).then(
          function () { showToast('已复制优惠码：' + code); },
          function () { fallbackCopy(code, showToast); }
        );
      } else {
        fallbackCopy(code, showToast);
      }
    });
  }

  function fallbackCopy(code, showToast) {
    try {
      var ta = document.createElement('textarea');
      ta.value = code;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) showToast('已复制优惠码：' + code);
      else showToast('复制未完成，请手动选择：' + code);
    } catch (e) {
      showToast('复制未完成，请手动选择：' + code);
    }
  }

  function initProvidersFilter() {
    var grid = document.getElementById('jdk-provider-grid');
    if (!grid) return;
    var buttons = document.querySelectorAll('[data-filter]');
    var cards = grid.querySelectorAll('[data-brand-slug]');
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = btn.getAttribute('data-filter') || 'all';
        buttons.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        cards.forEach(function (card) {
          if (f === 'all') card.hidden = false;
          else if (f === 'monthly') card.hidden = card.getAttribute('data-has-monthly') !== '1';
          else if (f === 'annual') card.hidden = card.getAttribute('data-has-annual') !== '1';
          else if (f === 'onetime') card.hidden = card.getAttribute('data-has-onetime') !== '1';
        });
      });
    });
  }

  function initPricing() {
    var table = document.getElementById('jdk-pricing-table');
    if (!table) return;
    var btns = document.querySelectorAll('[data-cycle]');
    function applyFilter(cycle) {
      table.querySelectorAll('[data-cycle-group]').forEach(function (row) {
        row.hidden = cycle !== 'all' && row.getAttribute('data-cycle-group') !== cycle;
      });
      table.querySelectorAll('[data-brand-group]').forEach(function (grp) {
        var visibleRows = grp.querySelectorAll('[data-cycle-group]:not([hidden])').length;
        grp.hidden = visibleRows === 0;
      });
    }
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var c = btn.getAttribute('data-cycle') || 'all';
        btns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        applyFilter(c);
      });
    });
    var hashMap = { '#cycle-monthly': 'monthly', '#cycle-annual': 'annual', '#cycle-onetime': 'onetime' };
    if (hashMap[location.hash]) {
      var target = hashMap[location.hash];
      btns.forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-cycle') === target); });
      applyFilter(target);
    }
  }

  function initFaq() {
    var container = document.getElementById('jdk-faq-container');
    if (!container) return;
    var input = document.getElementById('jdk-faq-search');
    var catBtns = document.querySelectorAll('[data-fcat]');
    var status = document.getElementById('jdk-faq-status');
    var items = Array.prototype.slice.call(container.querySelectorAll('[data-faq-item]'));
    var activeCat = '全部';
    function update() {
      var q = (input ? input.value : '').trim().toLowerCase();
      var shown = 0;
      items.forEach(function (el) {
        var cat = el.getAttribute('data-faq-category') || '';
        var brand = el.getAttribute('data-faq-brand') || '';
        var text = (el.textContent || '').toLowerCase() + ' ' + brand.toLowerCase();
        var vis = (activeCat === '全部' || cat === activeCat) && (!q || text.indexOf(q) !== -1);
        el.hidden = !vis;
        if (vis) shown++;
      });
      if (status) status.textContent = '当前显示 ' + shown + ' / ' + items.length + ' 条问答';
    }
    if (input) input.addEventListener('input', update);
    catBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeCat = btn.getAttribute('data-fcat') || '全部';
        catBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        update();
      });
    });
  }

  function initCalculator() {
    var form = document.getElementById('jdk-calc-form');
    if (!form) return;
    var modeEl = document.getElementById('calc-mode');
    var priceEl = document.getElementById('calc-price');
    var gbEl = document.getElementById('calc-gb');
    var factorEl = document.getElementById('calc-factor');
    var gbLabel = document.getElementById('calc-gb-label');
    var outTotal = document.getElementById('out-total');
    var outGb = document.getElementById('out-gb');
    var outMonthly = document.getElementById('out-monthly');
    var outPerGb = document.getElementById('out-pergb');
    var outNote = document.getElementById('out-note');
    function fmtMoney(v) {
      var r = Math.round(v * 100) / 100;
      return Number.isInteger(r) ? '¥' + r : '¥' + r.toFixed(2).replace(/0$/, '');
    }
    function recalc() {
      var mode = modeEl.value;
      var rawPrice = Math.max(0.01, Number(priceEl.value) || 0);
      var rawGb = Math.max(1, Number(gbEl.value) || 1);
      var factor = Math.min(1, Math.max(0.1, Number(factorEl.value) || 1));
      var total = rawPrice * factor;
      var totalGb = rawGb;
      var monthlyText = '不适用（一次性买断）';
      var note = '提示：请结合实际使用频率与结算页实付金额综合判断。';
      if (mode === 'monthly') {
        gbLabel.textContent = '每月重置流量（GB）';
        monthlyText = fmtMoney(total) + '/月';
        note = '按月计费，每月重置流量；未用完部分通常不结转。';
      } else if (mode === 'annual_monthly_reset') {
        gbLabel.textContent = '每月重置流量（GB）';
        totalGb = rawGb * 12;
        monthlyText = '约 ' + fmtMoney(total / 12) + '/月（年付一次支付）';
        note = '年付按月重置：全年累计 ' + totalGb + ' GB，月均成本按年付总额 ÷ 12 计算。';
      } else if (mode === 'annual_pool') {
        gbLabel.textContent = '全年共用总流量（GB）';
        totalGb = rawGb;
        monthlyText = '约 ' + fmtMoney(total / 12) + '/月（年付一次支付）';
        note = '全年共用总量 ' + rawGb + ' GB，不折算为每月流量；费用月均按年付总额 ÷ 12 展示。';
      } else {
        gbLabel.textContent = '买断总流量（GB）';
        totalGb = rawGb;
        note = '一次性买断流量包不按月清零，不适用 ÷ 12 月均价格换算。';
      }
      var perGb = total / totalGb;
      outTotal.textContent = fmtMoney(total);
      outGb.textContent = totalGb + ' GB';
      outMonthly.textContent = monthlyText;
      outPerGb.textContent = perGb < 1 ? '¥' + perGb.toFixed(3).replace(/0$/, '') + '/GB' : '¥' + perGb.toFixed(2) + '/GB';
      outNote.textContent = note;
    }
    [modeEl, priceEl, gbEl, factorEl].forEach(function (el) {
      el.addEventListener('input', recalc);
      el.addEventListener('change', recalc);
    });
    recalc();
  }

  function initCompare() {
    var dataEl = document.getElementById('jdk-cmp-data');
    if (!dataEl) return;
    var brands = JSON.parse(dataEl.textContent || '[]');
    var bySlug = {};
    brands.forEach(function (b) { bySlug[b.slug] = b; });
    var selA = document.getElementById('cmp-a');
    var selB = document.getElementById('cmp-b');
    var headA = document.getElementById('cmp-head-a');
    var headB = document.getElementById('cmp-head-b');
    var tbody = document.getElementById('jdk-cmp-body');
    var plansWrap = document.getElementById('jdk-cmp-plans');
    var qs = new URLSearchParams(location.search);
    if (qs.get('a') && bySlug[qs.get('a')]) selA.value = qs.get('a');
    if (qs.get('b') && bySlug[qs.get('b')]) selB.value = qs.get('b');
    function render() {
      var a = bySlug[selA.value] || brands[0];
      var b = bySlug[selB.value] || brands[1];
      headA.textContent = '#' + a.rank + ' ' + a.name;
      headB.textContent = '#' + b.rank + ' ' + b.name;
      var rows = [
        ['总榜序号', '#' + a.rank, '#' + b.rank],
        ['线路属性', a.lineType, b.lineType],
        ['支持协议', a.protocols.join(' / '), b.protocols.join(' / ')],
        ['归档套餐数', a.planCount + ' 档', b.planCount + ' 档'],
        ['入门参考价', a.lowestText + '（' + a.lowestSub + '）', b.lowestText + '（' + b.lowestSub + '）'],
        ['公开优惠码', a.promoCode || '暂无公开券码', b.promoCode || '暂无公开券码'],
      ];
      tbody.innerHTML = rows.map(function (r) {
        return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>';
      }).join('');
      plansWrap.innerHTML = [a, b].map(function (x) {
        return '<div class="jdk-cmp-col"><h2><a href="/providers/' + esc(x.slug) + '/">#' + x.rank + ' ' + esc(x.name) + ' 全档位</a></h2>' +
          x.plans.map(function (p) {
            return '<div class="jdk-cmp-plan-item"><strong>' + esc(p.name) + '（' + esc(p.billingLabel) + '）</strong><span>' +
              esc(p.primaryText) + ' · ' + esc(p.secondaryText) + '</span><span>' +
              esc(p.quotaLabel) + ' · 单 GB 参考 ' + esc(p.costPerGb) + '</span></div>';
          }).join('') + '</div>';
      }).join('');
    }
    selA.addEventListener('change', render);
    selB.addEventListener('change', render);
    render();
  }

  function initBudgetFinder() {
    var dataEl = document.getElementById('jdk-bf-data');
    if (!dataEl) return;
    var items = JSON.parse(dataEl.textContent || '[]');
    var cycleEl = document.getElementById('bf-cycle');
    var protoEl = document.getElementById('bf-proto');
    var maxEl = document.getElementById('bf-max');
    var statusEl = document.getElementById('bf-status');
    var tbody = document.getElementById('bf-tbody');
    var qs = new URLSearchParams(location.search);
    if (qs.get('cycle')) cycleEl.value = qs.get('cycle');
    if (qs.get('protocol')) protoEl.value = qs.get('protocol');
    if (qs.get('max')) maxEl.value = qs.get('max');
    function render() {
      var c = cycleEl.value;
      var pr = protoEl.value;
      var maxV = maxEl.value ? Number(maxEl.value) : Infinity;
      var matched = items.filter(function (x) {
        return (c === 'all' || x.cycleGroup === c) && (pr === 'all' || x.protocols.indexOf(pr) !== -1) && x.comparePrice <= maxV;
      }).sort(function (a, b) {
        return a.rank - b.rank || a.comparePrice - b.comparePrice;
      });
      statusEl.textContent = '匹配到 ' + matched.length + ' / ' + items.length + ' 档参考方案';
      if (matched.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7">当前筛选条件下暂无匹配套餐，请放宽预算上限或调整周期。</td></tr>';
        return;
      }
      tbody.innerHTML = matched.map(function (x) {
        return '<tr><td class="jdk-mono">#' + x.rank + '</td><td><a href="/providers/' + esc(x.brandSlug) + '/">' +
          esc(x.brandName) + '</a></td><td>' + esc(x.planName) + '</td><td>' + esc(x.billingLabel) +
          '</td><td><strong class="jdk-mono">' + esc(x.primaryText) + '</strong><br/><span style="font-size:0.76rem;color:#5A6860">' +
          esc(x.secondaryText) + '</span></td><td>' + esc(x.quotaLabel) + '</td><td class="jdk-mono">' +
          esc(x.costPerGb) + '</td></tr>';
      }).join('');
    }
    [cycleEl, protoEl, maxEl].forEach(function (el) {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    render();
  }

  function initPagefind() {
    var root = document.getElementById('jdk-pagefind-root');
    if (!root) return;
    var tip = document.getElementById('jdk-search-tip');
    var s = document.createElement('script');
    s.src = '/pagefind/pagefind-ui.js';
    s.onload = function () {
      if (tip) tip.remove();
      new window.PagefindUI({
        element: '#jdk-pagefind-root',
        showSubResults: true,
        showImages: false,
        translations: {
          placeholder: '搜索服务商、协议、套餐或问答关键词…',
          zero_results: '未找到与“[SEARCH_TERM]”相关的档案记录',
          load_more: '展开更多结果',
        },
      });
      var q = new URLSearchParams(location.search).get('q');
      if (q) {
        var inp = document.querySelector('.pagefind-ui__search-input');
        if (inp) {
          inp.value = q;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    };
    s.onerror = function () {
      if (tip) tip.textContent = '本地检索索引暂不可用，请先浏览推荐总榜、资费账本或常见问答中心。';
    };
    document.head.appendChild(s);
  }

  function boot() {
    initDrawer();
    initCopy();
    initProvidersFilter();
    initPricing();
    initFaq();
    initCalculator();
    initCompare();
    initBudgetFinder();
    initPagefind();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
