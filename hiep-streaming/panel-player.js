'use strict';
window.DefinePanel('Hiep Streaming - Thanh phat', { author: 'Hiep', features: { drag_n_drop: true } });
include('common.js');
include('undo.js');
include('menu.js');
include('covers.js');
include('fav.js');
include('playerbar.js');
(function () {
    HS.artKeep = 128; HS.frame.use('bar');
    const c = new PlayerBar();
    HS.host.start([c], (w, h, x, y) => c.setBounds(x, y, w, h), T.rail);
    HS.sleep.owner = true; HS.menuRemote = true; window.DlgCode = 4;
    HS.lockSize({ MinHeight: 84, MaxHeight: 84 }); HS.fadeAt = [0.5, 0.5];
    HS.watchScreen(true);
})();
