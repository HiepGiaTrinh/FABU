'use strict';
window.DefinePanel('Hiep Streaming - Dang phat', { author: 'Hiep' });
include('common.js');
include('undo.js');
include('menu.js');
include('fav.js');
include('nowplaying.js');
include('dr.js');
include('specs.js');
include('covers.js');
include('winbuttons.js');
(function () {
    HS.useChrome(); HS.tintOwner = true; HS.frame.use('now');
    const place = (w, h, x, y) => {
        const sh = S(48), open = strip.open;
        (open ? now : specs).setBounds(0, 0, 0, 0);
        (open ? specs : now).setBounds(x, y, w, Math.max(1, h - sh));
        strip.setBounds(x, y + Math.max(0, h - sh), w, sh);
        if (HS.chrome) win.setBounds(x + w - win.width, y, win.width, win.height);
    };
    const show = open => { strip.open = open; HS.host.relay(); window.Repaint(); };
    /** Xem thong tin bai h ma khong phat; null: ve lai bai dang phat. Sau 10 giay khong dung toi thi tu ve bai dang phat. */
    let timer = 0, pinned = false;      // pinned: nguoi dung tu mo khung thong tin, xem bai khac xong van giu
    const wait = () => { clearTimeout(timer); timer = specs.peek ? setTimeout(() => { timer = 0;
        if (HS.host.hot === specs || (HS.menuBox && HS.menuBox.open)) { wait(); return; }
        if (specs.peek && HS.now.handle) peek(null); }, 10000) : 0; };
    const peek = h => { specs.setPeek(h); strip.setPeek(h); show(!!h || pinned); wait(); };
    const now = new NowPlaying(), specs = new Specs(() => { if (!specs.peek) pinned = false; peek(null); }), win = new WinButtons();
    const strip = new SpecStrip(open => { pinned = open; if (open) { DR.ask(HS.now.handle); DR.changed(); show(true); } else peek(null); });
    specs.onUse = wait;                 // dang ro chuot hay cuon trong khung thi tinh lai tu dau
    DR.changed = () => { specs.build(); strip.build(); };
    const link = new Component();       // khong ve gi, chi nghe su kien
    link.event = (name, h) => {
        if (name === 'peek') peek(h || null);
        else if (name === 'autodr') { DR.set(!!h); if (h && specs.peek) { DR.ask(specs.peek); DR.changed(); } }
        // Bai dang xem vua duoc phat: ve man hinh dang phat; bai khac bat dau phat: dem lai 10 giay
        else if (name === 'track' && specs.peek && HS.now.handle) { if (specs.peek.Compare(HS.now.handle)) peek(null); else wait(); }
    };
    HS.host.start([link, now, specs, strip].concat(HS.chrome ? [win] : []), place, T.base);
    HS.useMenu(); window.DlgCode = 4;   // nhan ca phim mui ten, Enter
    HS.lockSize({ MinWidth: 320, MaxWidth: 4000, MinHeight: 120 }); HS.fadeAt = [0.5, 0];
    HS.watchScreen(false);
})();
