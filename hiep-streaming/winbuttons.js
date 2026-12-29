'use strict';
// Nut thu nho / phong to / dong, thay cho thanh tieu de cua Windows.
class WinButtons extends Component {
    constructor() { super(); this.hot = -1; this.press = -1; }
    get width() { return S(44) * 3; }
    get height() { return S(36); }
    box(i) { return { x: this.x + S(44) * i, y: this.y, w: S(44), h: this.h }; }
    layout() { const b = this.box(1); if (this.w > 0) try { fb.Window.SetMaximizeButtonArea(b.x, b.y, b.w, b.h); } catch (e) { } }
    at(x, y) { return this.hit(x, y) ? Math.min(2, Math.floor((x - this.x) / S(44))) : -1; }
    paint(gr) {
        [ICON.winMin, fb.Window.IsMaximized ? ICON.winRestore : ICON.winMax, ICON.winClose].forEach((g, i) => {
            const b = this.box(i), on = i === this.hot;
            if (on) gr.FillSolidRect(b.x, b.y, b.w, b.h, i === 2 ? RGB(196, 43, 28) : RGBA(255, 255, 255, this.press === i ? 20 : 32));
            icon(gr, g, 10, on ? RGB(255, 255, 255) : T.sub, b.x, b.y, b.w, b.h);
        });
    }
    move(x, y) { window.SetCursor(32512); const i = this.at(x, y); if (i !== this.hot) { this.hot = i; this.repaint(); } }
    leave() { this.press = -1; if (this.hot >= 0) { this.hot = -1; this.repaint(); } }
    down(x, y) { this.press = this.at(x, y); this.repaint(); }
    dbl(x, y) { this.down(x, y); }
    up(x, y) {
        const i = this.at(x, y), ok = i >= 0 && i === this.press; this.press = -1; this.repaint();
        if (!ok) return;
        const w = fb.Window;
        if (i === 0) w.Minimize(); else if (i === 2) w.Close(); else if (w.IsMaximized) w.Restore(); else w.Maximize();
    }
}
