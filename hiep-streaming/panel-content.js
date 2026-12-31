'use strict';
window.DefinePanel('Hiep Streaming - Danh sach bai', { author: 'Hiep', features: { drag_n_drop: true } });
include('common.js');
include('undo.js');
include('menu.js');
include('content.js');
include('stats.js');
include('fav.js');
include('look.js');
include('find.js');
include('covers.js');
include('youtube.js');
include('lyrics.js');
include('lyrfind.js');
include('history.js');
(function () {
    HS.artKeep = 0; HS.tintShared = true; HS.frame.use('list');
    const c = new Content(), find = new FindPop(c, () => { const k = HS.frame.card; if (k) place(k.w, k.h, k.x, k.y); }), toast = new Toast(), pick = new CoverPicker(), view = new CoverView(), lyr = new LyricsView(), seek = new LyricsFinder(); HS.finder = seek;
    c.find = find; COV.owner = true; try { if (!utils.IsDirectory(COV.DIR)) utils.CreateFolder(COV.DIR); } catch (e) { console.log('HS covers: ' + e); }
    const place = (w, h, x, y) => { const f = find.width; find.setBounds(x, y, f, f ? h : 0); c.setBounds(x + f, y, w - f, h); };
    HS.host.start([c, find, lyr, view, pick, seek, toast, new YTWatch()], (w, h, x, y) => { const was = find.on; find.set(HS.nav.query); place(w, h, x, y); if (was !== find.on) c.sync(); view.setArea(x, y, w, h); lyr.setArea(x, y, w, h); pick.setArea(x, y, w, h); seek.setArea(x, y, w, h); toast.setArea(x, y, w, h); }, T.base);
    HS.useMenu(); HS.menuHost = true; HS.hist.start(c, { lyrics: lyr, view, pick });
    HS.watchScreen(false);
    setTimeout(() => HS.fav.ensure(), 1500);
    setTimeout(() => HS.thumb.tidy(), 8000);
    setTimeout(() => { if (!HS.lyrics.raw) window.NotifyOthers('hs_lyrask', ''); }, 2500);
})();
