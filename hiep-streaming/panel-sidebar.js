'use strict';
window.DefinePanel('Hiep Streaming - Thu vien', { author: 'Hiep', features: { drag_n_drop: true } });
include('common.js');
include('undo.js');
include('menu.js');
include('fav.js');
include('look.js');
include('playlists.js');
include('sidebar.js');
(function () {
    HS.artKeep = 0; HS.tintShared = true; HS.frame.use('side');
    const c = new Sidebar();
    HS.host.start([c, c.pane], (w, h, x, y) => c.setBounds(x, y, w, h), T.rail);
    HS.useMenu(); setTimeout(() => { window.NotifyOthers('hs_side', window.Width); window.NotifyOthers('hs_sleep', ''); window.NotifyOthers('hs_bg', JSON.stringify(HS.bg.opt)); if (HS.keys.text() !== '{}') window.NotifyOthers('hs_keys', HS.keys.text()); }, 1500);      // phim tat dat o khung nay: nhac lai cho cac khung khac
    HS.lockSize({ MinWidth: 280, MaxWidth: 4000 });      // 4000: keo rong tuy y
    HS.watchScreen(false); HS.menuWhere = () => { const m = c.b && c.b.menu; return m && { x: m.x, y: m.y + m.h + S(4) }; };
})();
