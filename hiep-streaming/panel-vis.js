'use strict';
window.DefinePanel('Hiep Streaming - Visualizer', { author: 'Hiep' });
include('common.js');
include('undo.js');
include('menu.js');
include('covers.js');
include('visualizer.js');
(function () {
    HS.artKeep = 0; HS.tintShared = true; HS.frame.use('vis');
    const c = new Visualizer();
    HS.host.start([c], (w, h, x, y) => c.setBounds(x, y, w, h), T.base);
    HS.menuRemote = HS.menuTop = true; window.DlgCode = 4;      // khung nay thap: menu mo o khung danh sach ngay ben duoi
    HS.watchScreen(false);
})();
