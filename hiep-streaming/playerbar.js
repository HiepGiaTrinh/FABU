'use strict';
// Thanh phat: bai dang phat (trai) - dieu khien + tua (giua, canh giua cua so) - am luong (phai).

// Vi tri 0..1 <-> dB, cong theo cam nhan cua tai.
function volToDb(p) { return p <= 0 ? -100 : Math.min(0, 50 * Math.log10(0.99 * p + 0.01)); }
function dbToVol(db) { return db <= -100 ? 0 : Math.min(1, Math.max(0, (Math.pow(10, db / 50) - 0.01) / 0.99)); }

const ORDER = { normal: 0, repeatAll: 1, repeatOne: 2, shuffle: 4 };
const ORDER_NAMES = ['Play in order', 'Repeat playlist', 'Repeat track', 'Random', 'Shuffle tracks', 'Shuffle albums', 'Shuffle folders'];
const CURSOR = { arrow: 32512, hand: 32649 };
const WHITE = RGB(255, 255, 255);

class PlayerBar extends Component {
    constructor() {
        super();
        this.box = {};              // vung bam: left, shuffle, prev, play, next, repeat, seek, volIcon, vol
        this.queued = 0; this.queueOn = false;      // so bai trong hang doi; khung hang doi co dang hien khong
        this.hot = '';              // ten vung dang re chuot
        this.pressed = '';          // nut dang giu
        this.drag = null;           // { id: 'seek' | 'vol', p }
        this.peek = 0;              // cho dang tro tren thanh tua (0..1), chi dung khi hot la 'seek'
        this.hold = null;           // vi tri vua tua, giu den khi foobar bao thoi gian moi
        this.cover = null; this.coverImg = null; this.coverSize = 0;
        this.longTime = false;
        this.nameW = this.artW = 0; this.slide = null; this.textKey = '';      // be ngang that cua ten bai, nghe si; doan da troi (px), null: dung yen
        this.timer = 0; this.lastPx = -1; this.lastSec = -1;
        this.lastDb = fb.Volume > -100 ? fb.Volume : null;
        this.tip = window.Tooltip;
        setTimeout(() => { HS.out.read(); this.countQueue(); this.layout(); this.repaint(); }, 1200);      // doc danh sach thiet bi sau khi giao dien da hien
        this.tip.SetFont(HS.familyBook, S(12), 0);
    }
    rescale() { this.tip.SetFont(HS.familyBook, S(12), 0); this.lastPx = -1; }

    // ---------- Trang thai ----------
    get length() { const l = fb.PlaybackLength; return fb.IsPlaying && l > 0 && isFinite(l) ? l : 0; }
    get seekable() { return this.length > 0; }
    elapsed() {
        if (this.drag && this.drag.id === 'seek') return this.drag.p * this.length;
        if (!fb.IsPlaying) return 0;
        if (this.hold && Date.now() < this.hold.until) return this.hold.t;
        return fb.PlaybackTime;
    }
    seekPos() { const l = this.length; return l ? Math.min(1, Math.max(0, this.elapsed() / l)) : 0; }
    volPos() { return this.drag && this.drag.id === 'vol' ? this.drag.p : dbToVol(fb.Volume); }

    // ---------- Bo cuc ----------
    layout() {
        const W = this.w, H = this.h, b = {}, X = this.x, Y = this.y, pad = S(16);
        // Cum giua luon can giua cua so; hai ben chia deu phan con lai.
        let cw = W < S(700) ? Math.max(S(232), Math.round(W * 0.42)) : Math.min(S(640), Math.round(W * 0.4));
        cw = Math.min(cw, Math.max(0, W - S(16)));
        const cx = X + Math.floor((W - cw) / 2), side = cx - X;

        // Hang nut + hang tua, can giua theo chieu doc
        const seekH = S(20), playD = Math.max(S(24), Math.min(S(40), H - seekH - S(4)));
        const gap = Math.max(0, Math.min(S(4), Math.floor((H - playD - seekH) / 4)));
        const top = Y + Math.max(0, Math.floor((H - playD - gap - seekH) / 2));
        const btn = Math.min(S(36), playD), step = Math.min(S(12), Math.max(0, Math.floor((cw - playD - btn * 4) / 4)));
        const mid = cx + Math.floor(cw / 2), py = top + Math.floor((playD - btn) / 2);
        b.play = { x: mid - Math.floor(playD / 2), y: top, w: playD, h: playD };
        b.prev = { x: b.play.x - step - btn, y: py, w: btn, h: btn };
        b.shuffle = { x: b.prev.x - step - btn, y: py, w: btn, h: btn };
        b.next = { x: b.play.x + playD + step, y: py, w: btn, h: btn };
        b.repeat = { x: b.next.x + btn + step, y: py, w: btn, h: btn };

        this.longTime = this.length >= 3600;
        const tw = this.longTime ? S(58) : S(44), sy = top + playD + gap;
        this.elapsedBox = { x: cx, y: sy, w: tw - S(8), h: seekH };
        this.totalBox = { x: cx + cw - tw + S(8), y: sy, w: tw - S(8), h: seekH };
        b.seek = { x: cx + tw, y: sy, w: Math.max(0, cw - tw * 2), h: seekH };
        this.seekRow = { x: cx - S(8), y: sy - S(2), w: cw + S(16), h: seekH + S(4) };

        // Trai: bia + ten bai
        this.coverBox = null; this.textBox = null;
        const cs = Math.min(S(56), H - S(16)), lead = Math.max(S(8), Math.min(pad, Math.floor((H - cs) / 2)));      // bia cach deu ba mep the
        if (side >= lead + cs + S(8)) {
            this.coverBox = { x: X + lead, y: Y + Math.floor((H - cs) / 2), w: cs, h: cs };
            const tx = X + lead + cs + S(12), avail = cx - pad - tx;
            if (avail >= S(48)) this.textBox = { x: tx, y: this.coverBox.y, w: avail, h: cs };
            const now = HS.now, hw = S(34); if (!this.pen) this.pen = GX.CreateImage(1, 1).GetGraphics();
            this.nameW = Math.ceil(this.pen.CalcTextWidth(now.title || ' ', TYPE.name())); this.artW = Math.ceil(this.pen.CalcTextWidth(now.artist || ' ', TYPE.side()));
            if (now.handle && avail >= S(48) + hw) {              // tim dung ngay sau ten bai
                const tw = Math.max(this.nameW, this.artW) + S(4);
                this.textBox.w = Math.max(S(48), Math.min(avail - hw - S(4), tw)); b.fav = { x: tx + this.textBox.w + S(4), y: Y + Math.floor((H - hw) / 2), w: hw, h: hw };
            }
            b.left = { x: this.coverBox.x, y: this.coverBox.y, w: this.textBox ? tx + this.textBox.w - this.coverBox.x : cs, h: cs };      // ca bia lan chu
        }

        // Phai: thong tin | loa | thanh am luong
        const right = X + W - pad, from = cx + cw + pad, iconW = S(32), rowY = Y + Math.floor((H - iconW) / 2);
        const sw = Math.min(S(right - from < S(300) ? 80 : 110), right - from - iconW - S(8));
        if (sw >= S(48)) {
            b.vol = { x: right - sw, y: rowY, w: sw, h: iconW };
            b.volIcon = { x: b.vol.x - S(8) - iconW, y: rowY, w: iconW, h: iconW };
        } else if (right - from >= iconW) b.volIcon = { x: right - iconW, y: rowY, w: iconW, h: iconW };

        // Chat luong am thanh cua bai dang phat, ngay truoc loa
        let qr = b.volIcon ? b.volIcon.x - S(10) : 0;
        // Nut che do phat, giua thong tin chat luong va loa
        const ow = S(84), oh = S(28);
        if (HS.out.known && qr - from >= ow) { b.output = { x: qr - ow, y: Y + Math.floor((H - oh) / 2), w: ow, h: oh }; qr -= ow + S(12); }
        if (qr - from >= S(34)) { b.queue = { x: qr - S(34), y: Y + Math.floor((H - S(34)) / 2), w: S(34), h: S(34) }; qr -= S(34) + S(8); }
        if (HS.sleep.on && qr - from >= S(34)) { b.sleep = { x: qr - S(34), y: Y + Math.floor((H - S(34)) / 2), w: S(34), h: S(34) }; qr -= S(34) + S(8); }      // chi hien khi dang hen gio
        this.qualBox = qr - from >= S(120) ? { x: from, y: rowY, w: qr - from, h: iconW } : null;

        this.box = b;
        const k = this.textBox ? [HS.now.title, HS.now.artist, this.textBox.w].join('|') : ''; if (k !== this.textKey) { this.textKey = k; this.roll(false); this.roll(this.hot === 'left'); }
        this.buildCover();
        this.syncTimer();
    }
    buildCover() {
        const img = HS.now.img, size = this.coverBox ? this.coverBox.w : 0;
        if (img === this.coverImg && size === this.coverSize) return;
        const was = this.fade && this.fade.k < 0.5 ? this.fade.im : this.cover, soft = size > 0 && size === this.coverSize && img !== this.coverImg && HS.seen(); this.fade = null;
        this.coverImg = img; this.coverSize = size; this.cover = null;
        if (img && size > 0) try { this.cover = HS.coverBitmap(img, size, S(6)); } catch (e) { console.log('HS playerbar: ' + e); }
        if (!soft || was === this.cover) return; const F = this.fade = { im: was, k: 0 };        // doi bai: tan sang bia moi cung nhip voi bia lon; im null: truoc do khong co bia
        HS.tween('barcover', HS.PACE.track, e => { if (this.fade !== F) return false; F.k = e; if (e === 1) this.fade = null; const c = this.coverBox; if (c) window.RepaintRect(c.x, c.y, c.w, c.h); });
    }

    // ---------- Ve ----------
    paint(gr) {
        const b = this.box, now = HS.now, playing = fb.IsPlaying;
        if (!b.play) return;
        if (!HS.bg.on) gr.FillGradRect(this.x, this.y, this.w, this.h, 0, HS.tone(0.35), HS.tone(0.22), 1);

        if (this.coverBox) {
            const c = this.coverBox, F = this.fade, put = (im, a) => gr.DrawImage(im, c.x, c.y, c.w, c.h, 0, 0, im.Width, im.Height, 0, a);
            if (!this.cover || (F && !F.im)) HS.drawNoCover(gr, c.x, c.y, c.w, S(6));
            if (F && F.im) put(F.im, this.cover ? 255 : Math.round(255 * (1 - F.k))); if (this.cover) put(this.cover, F ? Math.round(255 * F.k) : 255);
        }
        if (this.textBox) {
            const t = this.textBox, h1 = S(22), h2 = S(20), y = t.y + Math.floor((t.h - h1 - h2) / 2), c = this.hot === 'left' ? T.text : T.sub;
            if (!now.handle) text(gr, 'Nothing playing', TYPE.name(), T.sub, t.x, t.y, t.w, t.h);
            else if (!now.artist) this.line(gr, now.title, TYPE.name(), T.text, t.x, t.y + Math.floor((t.h - h1) / 2), t.w, h1, this.nameW);
            else {
                this.line(gr, now.title, TYPE.name(), T.text, t.x, y, t.w, h1, this.nameW);
                this.line(gr, now.artist, TYPE.side(), c, t.x, y + h1, t.w, h2, this.artW);
            }
        }

        const order = plman.PlaybackOrder;
        this.drawToggle(gr, 'shuffle', ICON.shuffle, order >= 3);
        this.drawToggle(gr, 'repeat', order === ORDER.repeatOne ? ICON.repeatOne : ICON.repeat, order === ORDER.repeatAll || order === ORDER.repeatOne);
        this.drawIcon(gr, 'prev', ICON.prev, 18);
        this.drawIcon(gr, 'next', ICON.next, 18);
        const p = b.play, grow = this.pressed === 'play' ? -S(1) : (this.hot === 'play' ? S(1) : 0);
        circle(gr, p.x - grow, p.y - grow, p.w + grow * 2 - 1, this.hot === 'play' ? WHITE : T.text);
        icon(gr, playing && !fb.IsPaused ? ICON.pause : ICON.play, 18, T.rail, p.x, p.y, p.w, p.h);

        if (b.fav) { const on = HS.fav.has(now.handle); HS.heart(gr, on, 18, this.hot === 'fav' ? HS.RED : T.sub, b.fav.x, b.fav.y, b.fav.w, b.fav.h, on && HS.fav.grow(now.handle)); }
        this.paintSeek(gr);

        const q = this.qualBox, ql = now.handle && now.quality;
        if (q && ql && ql.label) {
            const f = TYPE.small(), tw = Math.min(q.w, Math.ceil(gr.CalcTextWidth(ql.label, f)) + S(2)), tx = q.x + q.w - tw;
            text(gr, ql.label, f, T.sub, tx, q.y, tw, q.h);
        }

        if (b.output) {
            const o = b.output, ex = HS.out.excl === true, hot = this.hot === 'output', c = ex ? T.accent : hot ? T.text : T.sub;
            roundRect(gr, o.x, o.y, o.w, o.h, Math.floor(o.h / 2), ex ? withAlpha(T.accent, hot ? 72 : 46) : RGBA(255, 255, 255, hot ? 34 : 18));
            text(gr, HS.out.label(), TYPE.small(), c, o.x, o.y, o.w, o.h, DT.C);
        }
        if (b.queue) {
            const o = b.queue, n = this.queued; icon(gr, ICON.queue, 16, this.queueOn ? T.accent : this.hot === 'queue' ? T.text : T.sub, o.x, o.y, o.w, o.h);
            if (n) { const s = n > 99 ? '99+' : String(n), f = TYPE.badge(), w = Math.max(S(16), Math.ceil(gr.CalcTextWidth(s, f)) + S(8)), x = o.x + o.w - S(14), y = o.y - S(1); roundRect(gr, x, y, w, S(16), S(8), T.accent); text(gr, s, f, T.onAccent, x, y, w, S(16), DT.C); }
        }
        if (b.sleep) { const o = b.sleep; icon(gr, ICON.moon, 16, this.hot === 'sleep' ? mix(T.accent, WHITE, 0.25) : T.accent, o.x, o.y, o.w, o.h); }
        if (b.volIcon) {
            const v = this.volPos();
            this.drawIcon(gr, 'volIcon', v <= 0 ? ICON.mute : v < 0.34 ? ICON.volumeLow : v < 0.67 ? ICON.volumeMid : ICON.volume, 16);
            if (b.vol) this.drawSlider(gr, 'vol', v, true);
        }

        if (this.drag) {
            const d = this.drag;
            this.drawBubble(gr, b[d.id], d.p, d.id === 'seek' ? fmtTime(this.elapsed()) : Math.round(d.p * 100) + '%');
        } else if (this.hot === 'seek' && this.seekable) this.drawBubble(gr, b.seek, this.peek, fmtTime(this.peek * this.length));
    }
    /** Dong chu nay dai hon cho. */
    over(full) { const t = this.textBox; return !!t && full > t.w; }
    /** Mot dong ten; dang troi thi ve hai ban noi duoi nhau, hai mep mo dan vao nen. */
    line(gr, s, f, c, x, y, w, h, full) {
        const gap = S(48), off = this.slide ? Math.round(this.slide) : 0; if (!off || !this.over(full) || off >= full + gap) { text(gr, s, f, c, x, y, w, h); return; }
        gr.PushClip(x, y - S(2), w, h + S(4)); text(gr, s, f, c, x - off, y, full + S(4), h); if (off > full + gap - w) text(gr, s, f, c, x - off + full + gap, y, full + S(4), h); gr.PopClip();
        const e = S(14), at = v => mix(HS.tone(0.35), HS.tone(0.22), Math.min(1, Math.max(0, (v - this.x) / this.w))), l = at(x), r = at(x + w), k = Math.min(1, off / e, (full + gap - off) / e);
        if (HS.bg.on) { const n = 7, s = e / n; for (let i = 0; i < n; i++) { const p = Math.round(i * s), q = Math.round((i + 1) * s), v = 1 - (i + 0.5) / n; HS.bg.put(gr, x + p, y - S(2), q - p, h + S(4), Math.round(255 * k * v)); HS.bg.put(gr, x + w - q, y - S(2), q - p, h + S(4), Math.round(255 * v)); } return; }
        gr.FillGradRect(x, y - S(2), e, h + S(4), 0, withAlpha(l, Math.round(255 * k)), withAlpha(l, 0), 1); gr.FillGradRect(x + w - e, y - S(2), e, h + S(4), 0, withAlpha(r, 0), r, 1);
    }
    /** Ro chuot vao ten bai dai: chu troi cham dung mot vong roi ve cho cu; roi chuot thi dung ngay. */
    roll(on) {
        const n = on && HS.now.handle ? Math.max(this.over(this.nameW) ? this.nameW : 0, this.over(this.artW) ? this.artW : 0) : 0;
        if (!n) { if (this.slide !== null) { this.slide = null; HS.stopAnim('bartext'); this.repaintText(); } return; }
        if (this.slide !== null) return; let wait = 0.5; this.slide = 0;
        HS.animate('bartext', dt => {
            if (this.slide === null) return false; if ((wait -= dt) > 0) return true;
            const was = Math.round(this.slide); this.slide += dt * 46 * HS.scale; const go = this.slide < n + S(48); if (!go) this.slide = 0;      // 0: da xong mot vong, khong chay lai toi khi roi chuot
            if (Math.round(this.slide) !== was) this.repaintText(); return go;
        });
    }
    repaintText() { const t = this.textBox; if (t) window.RepaintRect(t.x, t.y, t.w, t.h); }
    paintSeek(gr) {
        const len = this.length, t = this.elapsed(), e = this.elapsedBox, a = this.totalBox;
        text(gr, fb.IsPlaying ? fmtTime(t) : '--:--', TYPE.small(), T.sub, e.x, e.y, e.w, e.h, DT.R);
        text(gr, len ? fmtTime(len) : '--:--', TYPE.small(), T.sub, a.x, a.y, a.w, a.h, DT.L);
        this.lastPx = Math.round(this.seekPos() * this.box.seek.w); this.lastSec = Math.floor(t);
        this.drawSlider(gr, 'seek', this.seekPos(), len > 0);
    }
    drawIcon(gr, id, glyph, px) {
        const b = this.box[id];
        icon(gr, glyph, px, this.hot === id && this.pressed !== id ? T.text : T.sub, b.x, b.y, b.w, b.h);
    }
    drawToggle(gr, id, glyph, on) {
        const b = this.box[id];
        icon(gr, glyph, 16, on ? (this.hot === id ? mix(T.accent, WHITE, 0.25) : T.accent) : (this.hot === id ? T.text : T.sub), b.x, b.y, b.w, b.h);
        if (on) { const d = S(4); circle(gr, b.x + Math.floor((b.w - d) / 2), b.y + b.h - d - S(1), d, T.accent); }
    }
    drawSlider(gr, id, p, enabled) {
        const b = this.box[id]; if (b.w <= 0) return;
        const on = enabled && (this.hot === id || (this.drag && this.drag.id === id));
        const h = id === 'seek' ? (on ? S(7) : S(5)) : on ? S(6) : S(4), y = b.y + Math.floor((b.h - h) / 2), fill = Math.round(b.w * p);
        roundRect(gr, b.x, y, b.w, h, Math.floor(h / 2), RGBA(255, 255, 255, enabled ? 40 : 20));
        if (!enabled) return;
        // Phan da chay chuyen sac theo mau bia: dam o dau, sang dan toi cho dang phat
        const c0 = mix(HS.tone(0.35), HS.shade(T.accent, -26, -0.12), 0.72), c1 = T.accent, c2 = HS.shade(T.accent, 16, 0.42), r = Math.floor(h / 2), seek = id === 'seek';
        if (seek && fill > h) roundRect(gr, b.x - S(2), y - S(3), fill + S(4), h + S(6), r + S(3), withAlpha(T.accent, on ? 44 : 28));        // quang sang nhe quanh phan da chay
        if (fill > h) {
            const half = (fill - 2 * r) >> 1; roundRect(gr, b.x, y, h, h, r, c0); roundRect(gr, b.x + fill - h, y, h, h, r, c2);
            gr.FillGradRect(b.x + r, y, half, h, 0, c0, c1, 1); gr.FillGradRect(b.x + r + half, y, fill - 2 * r - half, h, 0, c1, c2, 1);
        } else if (fill > 0) roundRect(gr, b.x, y, fill, h, r, c1);
        if (!on && !seek) return;
        const d = on ? S(14) : S(10), at = b.x + Math.max(0, Math.min(b.w, fill)), my = y + h / 2;
        circle(gr, at - (d >> 1) - S(3), Math.round(my - d / 2) - S(3), d + S(6), withAlpha(c2, 60)); circle(gr, at - (d >> 1), Math.round(my - d / 2), d, on ? T.text : c2);
    }
    drawBubble(gr, b, p, label) {
        const w = label.length > 5 ? S(64) : S(48), h = S(22);
        const x = Math.min(this.x + this.w - w - S(4), Math.max(this.x + S(4), b.x + Math.round(b.w * p) - Math.floor(w / 2)));
        const y = Math.max(this.y, b.y + Math.floor(b.h / 2) - S(10) - h);
        roundRect(gr, x, y, w, h, S(6), T.active);
        text(gr, label, TYPE.smallBold(), T.text, x, y, w, h, DT.C);
    }

    // ---------- Chuot ----------
    at(x, y) {
        const b = this.box, names = ['shuffle', 'prev', 'play', 'next', 'repeat', 'seek', 'output', 'queue', 'sleep', 'volIcon', 'vol', 'fav', 'left'];
        for (let i = 0; i < names.length; i++) {
            const n = names[i];
            // Thanh tua: vung bam cao hon vach de de trung
            if (!inBox(n === 'seek' && b.seek ? { x: b.seek.x, y: b.seek.y - S(4), w: b.seek.w, h: b.seek.h + S(14) } : b[n], x, y)) continue;
            if ((n === 'seek' && !this.seekable) || (n === 'left' && !HS.now.handle)) return '';
            return n;
        }
        return '';
    }
    setHot(id) {
        window.SetCursor(id ? CURSOR.hand : CURSOR.arrow);
        if (id !== this.hot) { this.hot = id; this.repaint(); this.roll(id === 'left'); }
        this.showTip(this.drag ? '' : this.tipFor(id));
    }
    tipFor(id) {
        const o = plman.PlaybackOrder;
        switch (id) {
            case 'left': return this.over(this.nameW) || this.over(this.artW) ? '' : 'Go to playing track';      // chu dang troi: loi nhac se che mat
            case 'fav': return HS.fav.has(HS.now.handle) ? 'Remove from Favorites' : 'Add to Favorites';
            case 'shuffle': return o >= 3 ? 'Turn off shuffle' : 'Shuffle';
            case 'repeat': return o === ORDER.repeatAll ? 'Repeat track' : o === ORDER.repeatOne ? 'Turn off repeat' : 'Repeat';
            case 'prev': return 'Previous';
            case 'next': return 'Next';
            case 'play': return fb.IsPlaying && !fb.IsPaused ? 'Pause' : 'Play';
            case 'output': return HS.out.label() === 'ASIO' ? 'Playing through ' + HS.out.name(HS.out.now) + '. Click to share with other apps' : HS.out.excl ? 'Only foobar2000 plays on ' + HS.out.name(HS.out.now) + '. Click to share it' : 'Other apps can play too. Click for exclusive';
            case 'queue': return this.queueOn ? 'Hide the queue' : this.queued ? 'Queue, ' + HS.tracks(this.queued) : 'Queue and up next';
            case 'sleep': return HS.sleep.on ? HS.sleep.tip() : '';
            case 'volIcon': return fb.Volume <= -100 ? 'Unmute' : 'Mute';
        }
        return '';
    }
    showTip(s) {
        if (this.tip.Text === s) return;
        this.tip.Text = s;
        if (s) this.tip.Activate(); else this.tip.Deactivate();
    }
    posIn(id, x) { const b = this.box[id]; return b.w > 0 ? Math.min(1, Math.max(0, (x - b.x) / b.w)) : 0; }

    move(x, y, mask) {
        if (this.drag) {
            if (!(mask & 1)) { this.drag = null; this.repaint(); }   // nha chuot ngoai cua so, khong nhan duoc 'up'
            else {
                this.drag.p = this.posIn(this.drag.id, x);
                if (this.drag.id === 'vol') fb.Volume = volToDb(this.drag.p);
                this.repaint(); return;
            }
        }
        if (this.pressed && !(mask & 1)) this.pressed = '';
        const id = this.at(x, y), p = this.posIn('seek', x), was = this.peek; if (id === 'seek') this.peek = p;
        this.setHot(this.pressed && id !== this.pressed ? '' : id);
        if (this.hot === 'seek' && Math.round(was * this.box.seek.w) !== Math.round(p * this.box.seek.w)) this.repaintPeek();
    }
    /** Tha nhac len nut hang doi (hoac quanh no): them vao cuoi hang doi. */
    dragOver(a, x, y, dropped) {
        const b = this.box.queue, p = S(16), on = HS.dragMine() && !!b && inBox({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p }, x, y); this.setHot(on ? 'queue' : '');
        if (!on || dropped) a.Effect = 0; else HS.allowDrop(a, 'Add to queue'); if (on && dropped) window.NotifyOthers('hs_queuedrop', '');
    }
    dragLeave() { this.setHot(''); }
    leave() { if (!this.drag) { this.pressed = ''; this.setHot(''); } }
    down(x, y) {
        const id = this.at(x, y);
        this.showTip('');
        if (id === 'seek' || id === 'vol') {
            this.drag = { id, p: this.posIn(id, x) }; this.hot = id;
            if (id === 'vol') { if (fb.Volume > -100) this.lastDb = fb.Volume; fb.Volume = volToDb(this.drag.p); }
        } else this.pressed = id;
        this.repaint();
    }
    dbl(x, y, mask) { this.down(x, y, mask); }      // bam nhanh hai lan = hai lan bam
    up(x, y) {
        const d = this.drag, id = this.pressed; if (this.box.seek) this.peek = this.posIn('seek', x);
        this.drag = null; this.pressed = '';
        if (d) {
            if (d.id === 'seek') this.seekTo(this.posIn('seek', x) * this.length);
            else { fb.Volume = volToDb(this.posIn('vol', x)); if (fb.Volume > -100) this.lastDb = fb.Volume; }
        } else if (id && this.at(x, y) === id) this.click(id);
        this.setHot(this.at(x, y));
        this.repaint();
    }
    click(id) {
        const o = plman.PlaybackOrder;
        switch (id) {
            case 'play': fb.PlayOrPause(); break;
            case 'prev': if (HS.autoQ || plman.PlaybackOrder >= 3) window.NotifyOthers('hs_prev', ''); else fb.Prev(); break;     // xao: quay ve bai vua nghe (shuffle.js)
            case 'next': fb.Next(); break;
            case 'shuffle': plman.PlaybackOrder = o >= 3 ? ORDER.normal : ORDER.shuffle; break;
            case 'repeat': plman.PlaybackOrder = o === ORDER.repeatAll ? ORDER.repeatOne : o === ORDER.repeatOne ? ORDER.normal : ORDER.repeatAll; break;
            case 'output': { const o = this.box.output; HS.out.toggle(o.x, o.y); break; }
            case 'queue': window.NotifyOthers('hs_queue', ''); break;
            case 'sleep': { const o = this.box.sleep; HS.popup(o.x, o.y, HS.sleep.items()); break; }
            case 'volIcon': this.toggleMute(); break;
            case 'left': HS.locate(); break;
            case 'fav': HS.fav.flip(HS.now.handle, () => { const f = this.box.fav; if (f) window.RepaintRect(f.x, f.y, f.w, f.h); }); break;
        }
    }
    /** Phim tat bam o bat ky khung nao. */
    act(id) {
        if (id === 'up' || id === 'down') this.nudge(id === 'up' ? 1 : -1); else if (id === 'fwd' || id === 'back') { if (fb.IsPlaying) this.seekTo(this.elapsed() + (id === 'fwd' ? HS.keys.skip : -HS.keys.skip)); }
        else this.click(id === 'mute' ? 'volIcon' : id);
    }
    nudge(step) { fb.Volume = volToDb(Math.min(1, Math.max(0, Math.round((dbToVol(fb.Volume) + step * 0.04) * 1000) / 1000))); if (fb.Volume > -100) this.lastDb = fb.Volume; this.repaint(); }
    toggleMute() {
        if (fb.Volume > -100) { this.lastDb = fb.Volume; fb.VolumeMute(); return; }
        if (this.lastDb !== null) { fb.Volume = this.lastDb; return; }
        fb.VolumeMute();                                    // mo foobar khi dang tat tieng: de foobar tu khoi phuc
        if (fb.Volume <= -100) fb.Volume = -10;
    }
    seekTo(t) {
        const len = this.length; if (!len) return;
        t = Math.min(Math.max(0, len - 0.5), Math.max(0, t));
        this.hold = { t, until: Date.now() + 500 };
        fb.PlaybackTime = t;
        this.repaint();
    }
    wheel(step, x, y) {
        if (this.drag) return;
        const id = this.at(x, y);
        if (id === 'seek') this.seekTo(this.elapsed() + step * 5);
        else if (id === 'vol' || id === 'volIcon') this.nudge(step);
    }
    rightUp(x, y) {
        const id = this.at(x, y);
        this.showTip('');
        if (id === 'shuffle' || id === 'repeat') this.orderMenu(x, y); else if (id === 'output') HS.popup(x, y, HS.out.items()); else if (id === 'sleep') HS.popup(x, y, HS.sleep.items()); else this.trackMenu(x, y);
        this.repaint();
    }
    orderMenu(x, y) {
        HS.popup(x, y, ORDER_NAMES.map((n, i) => ({ t: n, on: plman.PlaybackOrder === i, f: () => { plman.PlaybackOrder = i; } })));
    }
    trackMenu(x, y) {
        const h = fb.IsPlaying ? fb.GetNowPlaying() : null;
        const own = [{ t: 'Stop', off: !fb.IsPlaying, f: () => fb.Stop() }, { t: 'Stop after current', on: fb.StopAfterCurrent, f: () => { fb.StopAfterCurrent = !fb.StopAfterCurrent; } }, { t: 'Sleep timer', hint: HS.sleep.label(), sub: HS.sleep.items() }];
        HS.popup(x, y, own.concat(h ? ['-', { t: 'Go to playing track', f: HS.locate }, '-'].concat(HS.trackMenu(x, y, HS.oneItem(h), m => m.InitNowPlaying())) : []));
    }

    // ---------- Su kien ----------
    syncTimer() {
        const run = fb.IsPlaying && !fb.IsPaused && this.length > 0 && this.w > 0;
        if (run && !this.timer) this.timer = setInterval(() => this.tick(), 250);
        else if (!run && this.timer) { clearInterval(this.timer); this.timer = 0; }
    }
    tick() {
        if (!fb.IsPlaying || fb.IsPaused) { this.syncTimer(); return; }
        if (!HS.seen() || this.drag) return;
        if (Math.round(this.seekPos() * this.box.seek.w) !== this.lastPx || Math.floor(this.elapsed()) !== this.lastSec) this.repaintSeek();
    }
    repaintSeek() { const r = this.seekRow; if (r) window.RepaintRect(r.x, r.y, r.w, r.h); }
    /** Nhan thoi gian nam tren thanh tua, ngoai seekRow. */
    repaintPeek() { const b = this.box.seek, r = this.seekRow, y = Math.max(this.y, b.y - S(24)); window.RepaintRect(b.x - S(36), y, b.w + S(72), r.y + r.h - y); }
    countQueue() { this.queued = Math.max(0, plman.GetPlaybackQueueContents().length - (HS.autoQ ? 1 : 0)); }
    event(name, a) {
        switch (name) {
            case 'queue': if (!this.queueT) this.queueT = setTimeout(() => { this.queueT = 0; this.countQueue(); this.repaint(); }, 40); break;      // xep mot luc vai tram bai thi chi dem mot lan
            case 'queueon': this.queueOn = a; this.repaint(); break;
            case 'track': case 'now':
                if (name === 'track') this.countQueue();
                if (name === 'track') { this.hold = null; if (this.drag && this.drag.id === 'seek') this.drag = null; }
                this.layout(); this.repaint(); break;
            case 'state':
                if (!fb.IsPlaying) { this.hold = null; if (this.drag && this.drag.id === 'seek') this.drag = null; }
                this.syncTimer(); this.repaint(); break;
            case 'time':
                this.hold = null;
                if ((this.length >= 3600) !== this.longTime) { this.layout(); this.repaint(); }
                this.syncTimer();
                if (!this.drag) this.repaintSeek();
                break;
            case 'volume':
                if (fb.Volume > -100 && !this.drag) this.lastDb = fb.Volume;
                this.repaint(); break;
            case 'order': this.repaint(); break;
            case 'sleep': this.layout(); this.repaint(); break;
            case 'act': this.act(a); break;
            case 'output': this.layout(); this.repaint(); break;
        }
        if (this.tip.Text && !this.drag) this.showTip(this.tipFor(this.hot));   // vd. 'Play' -> 'Pause' ngay sau khi bam
    }
}
