/* Tomato2: staff-managed content (notice bar, events, specials, new arrivals).
   Reads from the content service set in t2-config.js and fills the empty
   placeholders in the page. If the service is not set or unreachable,
   nothing is shown and the page looks exactly as before. */
(function () {
  var API = (window.T2_API || '').replace(/\/+$/, '');
  if (!API) return;
  var JA = (document.documentElement.lang || '').indexOf('ja') === 0;
  var TEL = 'tel:7702637838';
  var T = JA
    ? { events: 'イベント・お知らせ', eventsLead: 'トマト2の最新のイベントです。', sales: '今週のセール', salesLead: '店頭でのお値段です。数に限りがあります。', arrivals: '新入荷', arrivalsLead: '入ったばかりの商品です。', call: '電話で問い合わせ', was: '通常' }
    : { events: 'Events & News', eventsLead: "What's happening at Tomato2.", sales: "This Week's Specials", salesLead: 'In-store prices, while supplies last.', arrivals: 'New Arrivals', arrivalsLead: 'Recently added to the shelves.', call: 'Call the store', was: 'Reg.' };

  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  var live = function (x) { return x && x.on && (!x.start || x.start <= today) && (!x.end || today <= x.end); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var pick = function (x, k) { return (JA ? x[k + '_ja'] || x[k + '_en'] : x[k + '_en'] || x[k + '_ja']) || ''; };
  var src = function (p) { return p ? API + p : ''; };
  var nl = function (s) { return esc(s).replace(/\n/g, '<br>'); };

  var css = '' +
    '.t2-notice{position:relative;z-index:5;background:var(--red);color:#fff;text-align:center;font-weight:600;font-size:14px;line-height:1.45;padding:10px 18px}' +
    '.t2-notice.ink{background:var(--ink)}.t2-notice a{color:inherit;text-decoration:underline;text-underline-offset:3px}' +
    '.t2-sec[hidden]{display:none!important}' +
    '.t2-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:var(--gap,20px)}' +
    '.t2-card{background:var(--paper,#fff);border-radius:var(--radius,22px);overflow:hidden;box-shadow:0 1px 0 var(--line),0 18px 40px -28px rgba(28,26,25,.35);display:flex;flex-direction:column}' +
    '.t2-card .ph{aspect-ratio:4/3;background:#efe8dd;overflow:hidden}.t2-card .ph img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.t2-card .bd{padding:16px 18px 20px;display:flex;flex-direction:column;gap:6px;flex:1}' +
    '.t2-card h3{margin:0;font-size:18px;line-height:1.3}.t2-card p{margin:0;color:#4a4541;font-size:15px}' +
    '.t2-when{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--red)}' +
    '.t2-price{display:flex;align-items:baseline;gap:10px;margin-top:auto;padding-top:6px}' +
    '.t2-price b{font-family:var(--serif,serif);font-size:28px;color:var(--red)}.t2-price s{color:var(--muted);font-size:14px}' +
    '.t2-ev{grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}.t2-ev .btn{align-self:flex-start;margin-top:auto}' +
    '.t2-badge{position:absolute;margin:12px;background:var(--red);color:#fff;font-weight:700;font-size:12px;letter-spacing:.06em;padding:5px 10px;border-radius:999px}';

  function head(title, lead) {
    return '<div class="wrap"><div class="head"><div><h2>' + esc(title) + '</h2><p>' + esc(lead) + '</p></div></div>';
  }
  function photo(x, badge) {
    return x.img ? '<div class="ph" style="position:relative">' + (badge ? '<span class="t2-badge">' + esc(badge) + '</span>' : '') + '<img src="' + esc(src(x.img)) + '" alt="" loading="lazy" decoding="async"></div>' : '';
  }

  function render(c) {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    // photos replaced by staff: swap the picture in place (the card viewer picks it up too)
    var ph = c.photos || {};
    Object.keys(ph).forEach(function (k) {
      if (!/^\/img\//.test(ph[k] || '')) return;
      document.querySelectorAll('img[data-slot="' + k + '"]').forEach(function (im) {
        var pic = im.parentNode;
        if (pic && pic.tagName === 'PICTURE') pic.querySelectorAll('source').forEach(function (s) { s.remove(); });
        im.removeAttribute('srcset'); im.removeAttribute('sizes');
        im.src = API + ph[k];
      });
    });

    var n = c.notice, box = document.getElementById('t2-notice');
    if (box && live(n) && (n.en || n.ja)) {
      var txt = esc(JA ? n.ja || n.en : n.en || n.ja);
      box.className = 't2-notice' + (n.style === 'ink' ? ' ink' : '');
      box.innerHTML = n.link ? '<a href="' + esc(n.link) + '">' + txt + '</a>' : txt;
      box.hidden = false;
    }

    var ev = (c.events || []).filter(live);
    var s1 = document.getElementById('t2-events');
    if (s1 && ev.length) {
      s1.innerHTML = head(T.events, T.eventsLead) + '<div class="t2-grid t2-ev">' + ev.map(function (x) {
        var when = pick(x, 'when');
        return '<article class="t2-card">' + photo(x) + '<div class="bd">' + (when ? '<span class="t2-when">' + esc(when) + '</span>' : '') +
          '<h3>' + esc(pick(x, 'title')) + '</h3><p>' + nl(pick(x, 'text')) + '</p>' +
          (x.btn === 'call' ? '<a class="btn btn-red" href="' + TEL + '">' + esc(T.call) + '</a>' : '') + '</div></article>';
      }).join('') + '</div></div>';
      s1.hidden = false;
    }

    var sa = (c.sales || []).filter(live);
    var s2 = document.getElementById('t2-sales');
    if (s2 && sa.length) {
      s2.innerHTML = head(T.sales, T.salesLead) + '<div class="t2-grid">' + sa.map(function (x) {
        return '<article class="t2-card">' + photo(x, JA ? 'セール' : 'SALE') + '<div class="bd"><h3>' + esc(pick(x, 'name')) + '</h3>' +
          (pick(x, 'note') ? '<p>' + esc(pick(x, 'note')) + '</p>' : '') +
          '<div class="t2-price">' + (x.price ? '<b>' + esc(x.price) + '</b>' : '') + (x.was ? '<s>' + esc(T.was) + ' ' + esc(x.was) + '</s>' : '') + '</div></div></article>';
      }).join('') + '</div></div>';
      s2.hidden = false;
    }

    var ar = (c.arrivals || []).filter(live);
    var s3 = document.getElementById('t2-arrivals');
    if (s3 && ar.length) {
      s3.innerHTML = head(T.arrivals, T.arrivalsLead) + '<div class="t2-grid">' + ar.map(function (x) {
        return '<article class="t2-card">' + photo(x, JA ? 'NEW' : 'NEW') + '<div class="bd"><h3>' + esc(pick(x, 'name')) + '</h3>' +
          (pick(x, 'text') ? '<p>' + nl(pick(x, 'text')) + '</p>' : '') +
          (x.price ? '<div class="t2-price"><b>' + esc(x.price) + '</b></div>' : '') + '</div></article>';
      }).join('') + '</div></div>';
      s3.hidden = false;
    }
  }

  var go = function () {
    fetch(API + '/content', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) { if (c) render(c); }).catch(function () {});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
