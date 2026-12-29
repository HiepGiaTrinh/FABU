'use strict';
window.DefinePanel('Hiep Streaming - Loi bai hat', { author: 'Hiep', features: { drag_n_drop: true } });
include('common.js');
include('undo.js');
include('menu.js');
include('lyrics.js');
include('fav.js');
include('covers.js');
include('shuffle.js');
include('upnext.js');
(function () {
    HS.artKeep = 0; HS.tintShared = true; HS.frame.use('lyr');
    const plan = HS.plan = new Planner(), c = new LyricsMini(), up = new UpNext(() => sw.pick(false)), bar = new LyricsBar(), sw = new Component(); let on = false, before = false;
    // none: bai nay khong co loi, the chia cho Up next va mot dong LyricsBar. The qua thap thi de khung loi tu bao nhu cu
    const HOLD = 400; let none = false, noneT = 0, noneAt = -HOLD;
    const place = (w, h, x, y) => {
        const bh = S(48), two = none && !on && h >= S(180); up.bare = two; up.tall = two ? h : 0;
        if (on || two) { c.setBounds(0, 0, 0, 0); up.setBounds(x, y, w, two ? h - bh : h); } else { up.setBounds(0, 0, 0, 0); c.setBounds(x, y, w, h); }
        if (two) bar.put(x, y + h - bh, w, bh, y, h); else bar.setBounds(0, 0, 0, 0);
    };
    bar.wheel = step => up.wheel(step);
    /** true: chac chan khong co loi; false: co loi, hoac khung loi can bao dieu khac; null: dang tim, giu nguyen nhu dang hien. */
    const lacks = () => { const L = HS.lyrics; return !fb.IsPlaying || L.state === 'off' || L.data.lines.length ? false : L.state === 'ok' ? true : null; };
    /** Doi giua loi va Up next: ket qua phai dung yen 400 ms moi doi; tim thay loi thi doi ngay, tru khi vua doi xong. Dang keo, dang mo menu thi khoan. */
    const look = () => {
        clearTimeout(noneT); noneT = 0; const v = lacks(); if (v === null || v === none) return;
        noneT = setTimeout(() => {
            noneT = 0; if (HS.host.captured || HS.dragLive || (HS.menuBox && HS.menuBox.open)) { noneT = setTimeout(look, 300); return; }
            none = v; noneAt = Date.now(); if (on) return; c.release(); c.stopEdit(false); HS.pan.stop(); HS.tip(''); HS.host.hot = null; HS.host.relay(); window.Repaint();
        }, HS.lyrics.data.lines.length ? Math.max(0, HOLD - (Date.now() - noneAt)) : HOLD);
    };
    // Loi dang mo lon o giua, hoac nguoi dung bam nut Queue: khung nay chuyen sang hang doi va cac bai ke tiep
    sw.set = v => { if (v === on) return; on = v; c.release(); c.stopEdit(false); HS.pan.stop(); HS.tip(''); HS.host.hot = null; HS.host.relay(); window.NotifyOthers('hs_queueon', on); window.Repaint(); };
    sw.pick = v => { before = v; sw.set(v); };
    let auto = false;                                      // hang doi tu hien ra vi dang keo nhac vao: khong tha thi tra lai loi
    sw.event = (name, v) => {
        if (name === 'lyrics' || name === 'track' || name === 'state') look();
        if (name === 'dragopen') { if (!on) { auto = true; sw.set(true); } return; }
        if (name === 'dragshut') { if (auto) { auto = false; if (!up.big) sw.set(false); } return; }
        if (name === 'dragkeep') { if (auto) { auto = false; before = true; } return; }
        if (name === 'queueview') sw.pick(!on);
        else if (name === 'lyrbig' && v !== up.big) { up.big = v; if (v) { before = on; if (on) up.soon(); else sw.set(true); } else { if (on && before) up.soon(); sw.set(before); } }
    };
    HS.host.start([plan, c, up, bar, sw], place, T.base);
    HS.useMenu(); window.DlgCode = 4;
    // Khong co muc nay thi keo khung bia xuong het co la the nay cao 0 px, thanh chia dinh vao thanh chia cua thanh phat va khong keo len lai duoc
    HS.lockSize({ MinHeight: 120 });
    HS.watchScreen(false);
    HS.connectLyrics(4);
})();
function on_script_unload() { if (HS.plan) HS.plan.close(); const L = HS.lyrics; HS.lyTime.flush(); if (L.es) try { L.es.SetPlayingLyricChangedCallback(null); } catch (e) { } L.es = null; }
