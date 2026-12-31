'use strict';
// The "Dang phat": bia lon, ten bai, nghe si, album. Dai thong so nam ngay ben duoi nen mep duoi luon la T.base.

const ART_IDS = [1, 2, 4];      // sau bia truoc (0): bia sau, dia, nghe si
const NP_SIDES = { 0: 'Front cover', 1: 'Back cover', 2: 'Disc', 4: 'Artist picture' };
const NP = { sizes: [22, 20, 18], edge: 16 };      // cac nac co chu cua ten bai; le trong the

class NowPlaying extends Component {
    constructor() {
        super();
        this.cover = { x: 0, y: 0, w: 0, h: 0 };
        this.slides = [];           // [{ id, bmp }] - chi anh da thu nho, khong giu anh goc
        this.idx = 0;
        this.blank = null; this.blankKey = '';
        this.fadeFrom = null; this.fadeK = 0;
        this.resizeTimer = 0; this.builtSize = 0;
        this.shown = null;          // handle ung voi bia dang hien
        this.ticket = 0;
        this.over = false; this.pressed = false; this.overDot = this.pressedDot = -1;
        this.name = null; this.links = []; this.overLink = ''; this.pressedLink = ''; this.overName = false; this.pressedName = false;       // ten bai: bam de ve dung bai trong playlist
        this.lh = null; this.textKey = '';
    }

    rescale() { this.lh = null; this.textKey = ''; this.blankKey = ''; }

    // ---------- Bo cuc ----------
    /** Do chu bang bitmap tam, tranh do trong luc ve. */
    measure(fn) {
        const im = GX.CreateImage(1, 1), g = im.GetGraphics();
        try { return fn(g); } finally { im.ReleaseGraphics(g); }
    }
    layout() {
        const m = S(NP.edge), W = this.w, H = this.h, T0 = HS.TOP;
        if (!this.lh) this.lh = this.measure(g => NP.sizes.reduce((o, p) => { o[p] = g.CalcTextHeight('Ậg', F(p, 'bold')); return o; }, {}));
        this.artistH = S(22); this.albumH = S(22);
        const textH = this.lh[20] * 2 + S(4) + this.artistH + this.albumH;   // luon chua cho 2 dong de bia khong doi co theo bai
        const fit = Math.min(W - m * 2, H - T0 - S(22) - textH - S(8));
        this.stacked = fit >= S(120);
        if (this.stacked) {
            const y = this.y + T0 + Math.floor(Math.max(0, H - T0 - fit - textH - S(64)) * 0.4);      // the cao hon can: chia bot khoang trong len tren bia
            this.cover = { x: this.x + Math.round((W - fit) / 2), y, w: fit, h: fit };
            this.textArea = { x: this.x + m, y: y + fit + S(22), w: W - m * 2, h: this.y + H - y - fit - S(22) };
        } else {
            this.artistH = S(21); this.albumH = S(20); const p = Math.min(m, Math.max(S(8), Math.floor((H - S(120)) / 2)));
            const size = Math.max(0, Math.min(H - p * 2, Math.max(S(120), Math.round(W * 0.4)), W - m * 2));
            this.cover = { x: this.x + m, y: this.y + Math.floor((H - size) / 2), w: size, h: size };
            // Nut cua so de len goc tren phai: chu bat dau ben duoi chung, tru khi the qua thap
            const tx = this.cover.x + size + S(14), top = HS.chrome && H - S(33) >= this.lh[18] + S(4) + this.artistH ? S(33) : S(2);
            this.textArea = { x: tx, y: this.y + top, w: this.x + W - m - tx, h: H - top };
        }
        this.layoutText();

        const size = this.cover.w;
        if (size <= 0 || size === this.builtSize) return;
        if (!this.builtSize) { this.build(false); return; }
        // Dang keo doi co: tam co gian anh cu, dung tay moi dung lai
        this.stopFade();
        if (this.resizeTimer) clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => { this.resizeTimer = 0; if (this.cover.w !== this.builtSize) { this.build(true); this.repaint(); } }, 150);
    }
    /** Ngat s thanh nhieu nhat max dong vua be ngang w; dong cuoi giu het phan con lai. full: khong phai cat chu nao. */
    wrap(g, s, font, w, max) {
        const wide = q => g.CalcTextWidth(q, font) > w, out = []; let rest = s.trim(); if (!wide(rest)) return { lines: [rest], full: true };
        const cut = max > 1 ? g.EstimateLineWrap(rest, font, w) || [] : [];
        for (let i = 0; i < cut.length && out.length < max - 1; i += 2) {
            const one = String(cut[i]).trim(), at = one ? rest.indexOf(one) : -1; if (!one) continue; if (at < 0) break;
            out.push(one); rest = rest.slice(at + one.length).trim(); if (!rest) break;
        }
        if (rest) out.push(rest); return { lines: out, full: !out.some(wide) };
    }
    /**
     * Tinh so dong, co chu va vi tri; chi chay khi doi bai hoac doi kich thuoc.
     * Ten bai dai: ha co tung nac tren mot dong, roi toi hai dong (toi bon dong khi bia nam ben canh va con cho), sau cung moi cat bang dau ...
     */
    layoutText() {
        const a = this.textArea; if (!a) return;
        const n = HS.now, empty = !n.handle;
        const title = empty ? 'Nothing playing' : n.title, artist = empty ? 'Pick a track to start listening' : n.artist, album = empty ? '' : n.album;
        const key = [title, artist, album, a.x, a.y, a.w, a.h, this.cover.y, this.stacked].join('|');
        if (key === this.textKey) return;
        this.textKey = key; this.rows = []; this.name = null; this.links = []; this.cutOff = {};
        if (a.w < S(48)) return;
        const small = NP.sizes[NP.sizes.length - 1], lh = this.lh, aF = TYPE.artist, bF = TYPE.body, w = a.w - S(2);
        let showArtist = !!artist, showAlbum = !!album; const under = () => (showArtist || showAlbum ? S(4) : 0) + (showArtist ? this.artistH : 0) + (showAlbum ? this.albumH : 0);
        if (lh[small] + under() > a.h) showAlbum = false;
        if (lh[small] + under() > a.h) showArtist = false;
        this.measure(g => {
            const room = a.h - under(), most = Math.max(1, Math.min(this.stacked ? 2 : 4, Math.floor(room / lh[small]))), tries = NP.sizes.map(p => [p, 1]); for (let l = 2; l <= most; l++) tries.push([20, l], [small, l]);
            let px = small, t = null; for (const [p, l] of tries) { if (l * lh[p] > room) continue; const q = this.wrap(g, title, F(p, 'bold'), w, l); if (q.full) { px = p; t = q; break; } }
            if (!t) t = this.wrap(g, title, F(small, 'bold'), w, most); const font = () => F(px, 'bold');
            // Bia nam ben canh thi cot chu hep: con cho thi nghe si, album cung duoc xuong dong
            let left = room - t.lines.length * lh[px]; const two = (s, f, h) => { const q = this.wrap(g, s, f(), w, !this.stacked && left >= h ? 2 : 1); left -= (q.lines.length - 1) * h; return q; };
            const r = showArtist && two(artist, aF, this.artistH), b = showAlbum && two(album, bF, this.albumH), all = t.lines.length * lh[px] + under() + (r ? r.lines.length - 1 : 0) * this.artistH + (b ? b.lines.length - 1 : 0) * this.albumH, spare = Math.max(0, a.h - all);
            // Xep doc: chu nam giua mep duoi bia va dai thong so (nut dau tien thap hon mep the nay 8). Xep ngang: ngang giua bia
            const c = this.cover; let y = a.y + (this.stacked ? Math.min(S(20), Math.max(0, Math.floor((spare + S(8) - S(22)) / 2))) : Math.max(0, Math.min(spare, c.y + ((c.h - all) >> 1) - a.y)));
            const wide = (q, f) => Math.min(a.w, Math.max(...q.lines.map(s => Math.ceil(g.CalcTextWidth(s, f())))) + S(2));
            const put = (q, f, h, col, id) => { const box = { id, x: a.x, y, w: wide(q, f), h: q.lines.length * h }; q.lines.forEach(s => { this.rows.push({ s, font: f, col, y, h, id }); y += h; }); this.cutOff[id] = !q.full; return box; };
            const box = put(t, font, lh[px], 'text', 'title'); if (!empty) this.name = box; y += S(4);
            if (r) { const l = put(r, aF, this.artistH, 'text', 'artist'); if (!empty) this.links.push(l); }
            if (b) this.links.push(put(b, bF, this.albumH, 'sub', 'album'));
        });
    }

    // ---------- Bia ----------
    /** keep = true: chi doi kich thuoc, giu cac anh phu dang co den khi ban moi tai xong. */
    build(keep) {
        const size = this.cover.w;
        // Dang an (mo khung thong tin): bo anh cu de luc hien lai dung tu dau, khong giu bia trong hay bia bai truoc
        if (size <= 0) { this.builtSize = 0; this.slides = []; this.idx = 0; ++this.ticket; return; }
        this.builtSize = size;
        const ticket = ++this.ticket, h = HS.now.handle;
        let front = null;
        if (HS.now.img) try { front = HS.coverBitmap(HS.now.img, size, S(12)); } catch (e) { console.log('HS nowplaying: ' + e); }
        const extras = keep ? this.slides.filter(s => s.id !== 0) : [];
        this.slides = (front ? [{ id: 0, bmp: front }] : []).concat(extras);
        if (!keep || this.idx >= this.slides.length) this.idx = 0;
        if (h) this.loadExtras(h, ticket, size, 0);
    }
    /** Tai lan luot cac loai anh khac; thu nho ngay roi bo anh goc. */
    loadExtras(h, ticket, size, i) {
        if (i >= ART_IDS.length) return;
        const id = ART_IDS[i];
        const done = img => {
            if (ticket !== this.ticket) return;
            if (img) {
                try {
                    const bmp = HS.coverBitmap(img, size, S(12)), old = this.slides.find(s => s.id === id);
                    if (old) old.bmp = bmp; else this.slides.push({ id, bmp });
                    this.repaintCover();
                } catch (e) { console.log('HS nowplaying: ' + e); }
            }
            this.loadExtras(h, ticket, size, i + 1);
        };
        HS.art(h, id).then(done);
    }
    /** Khong co bia: o loang tu mau dang dung, chu cai dau cua album (hoac ten bai); khong co gi de lay thi mot not nhac nho. Ve mot lan roi giu. */
    placeholder() {
        const size = this.builtSize, n = HS.now, m = HS.tintMemo, last = HS.tintLast(), c = n.handle && m && m.key === HS.tintKey(n.handle) ? m : last ? { accent: last[0], wash: last[1] } : HS.defaults;      // mau dich, khong lay mau dang troi do
        const letter = n.handle ? (Array.from(n.album || n.title || '').find(q => /[\p{L}\p{N}]/u.test(q)) || '').toUpperCase() : '', key = [size, letter, c.accent, c.wash, HS.textFace].join('|');
        if (this.blank && this.blankKey === key) return this.blank;
        const im = GX.CreateImage(size, size), g = im.GetGraphics(), hi = mix(c.wash, c.accent, 0.27), lo = mix(BASE, c.wash, 0.75), R = S(12);
        g.FillGradRect(0, -1, size, size + 2, 55, hi, lo, 1); g.SetSmoothingMode(4);
        for (let i = 0; i < 14; i++) { const d = Math.round(size * (1.25 - i * 0.075)); g.FillEllipse(Math.round(size * 0.22 - d / 2), Math.round(size * 0.1 - d / 2), d, d, withAlpha(c.accent, 5)); }      // quang sang nhe o goc tren trai
        g.SetSmoothingMode(0); const ink = mix(hi, mix(c.accent, RGB(255, 255, 255), 0.35), 0.82);
        if (letter) {
            g.SetTextRenderingHint(4); g.DrawString(letter, GX.Font(FACE.bold[0], Math.max(8, Math.round(size * 0.4)), FACE.bold[1]), ink, 0, 0, size, size, SF_CENTER); g.SetTextRenderingHint(0);
            if (size >= S(100)) icon(g, ICON.music, 14, withAlpha(ink, 150), size - S(36), size - S(36), S(24), S(24));
        } else icon(g, ICON.music, Math.max(12, Math.round(size / HS.scale * 0.2)), ink, 0, 0, size, size);
        im.ReleaseGraphics(g);
        const mask = GX.CreateImage(size, size), k = mask.GetGraphics(); k.FillSolidRect(0, 0, size, size, 0xffffffff); k.SetSmoothingMode(4); const r = Math.min(R, (size - 1) >> 1); if (r > 0) k.FillRoundRect(0, 0, size - 1, size - 1, r, r, 0xff000000); mask.ReleaseGraphics(k); im.ApplyMask(mask);
        this.blank = im; this.blankKey = key; return im;
    }
    current() { const s = this.slides[this.idx]; return s ? s.bmp : (this.builtSize > 0 ? this.placeholder() : null); }
    /** Hinh dang thay ro nhat, de lan doi sau di tiep tu do khi lan truoc con dang tan. */
    seen() { return this.fadeFrom && this.fadeK < 0.5 ? this.fadeFrom : this.current(); }
    startFade(from, sec) {
        this.stopFade();
        if (!from || !HS.seen()) return;
        this.fadeFrom = from; this.fadeK = 0;
        HS.tween('fade', sec || HS.PACE.track, e => { this.fadeK = e; if (e === 1) this.fadeFrom = null; this.repaintCover(); });
        this.repaintCover();
    }
    stopFade() { HS.stopAnim('fade'); this.fadeFrom = null; }
    repaintCover() { const c = this.cover; window.RepaintRect(c.x - 1, c.y - 1, c.w + 2, c.h + S(24)); }

    // ---------- Ve ----------
    paint(gr) {
        const c = this.cover, a = this.textArea;
        // Ve lan 1px ra ngoai vi GDI+ hay lap mau cuoi o hang dau; chan hang cuoi bang dung T.base.
        if (!HS.bg.on) { gr.FillGradRect(this.x, this.y - 1, this.w, this.h + 1, 90, T.wash, T.base); gr.FillSolidRect(this.x, this.y + this.h - S(2), this.w, S(2), T.base); }

        const put = (bmp, alpha) => { if (bmp && c.w > 0) gr.DrawImage(bmp, c.x, c.y, c.w, c.h, 0, 0, bmp.Width, bmp.Height, 0, alpha); };
        if (c.w > 0) HS.shadow(gr, c.x, c.y, c.w, c.h, S(12));
        if (this.fadeFrom) {
            put(this.fadeFrom, 255);
            put(this.current(), Math.round(255 * this.fadeK));
        } else put(this.current(), 255);
        if (c.w > 0 && HS.now.quality && HS.now.quality.hires) HS.hiResOn(gr, c.x, c.y, c.w);

        if (this.over && c.w > 0 && this.slides.length) {
            const d = S(36), bx = c.x + c.w - d - S(12), by = c.y + S(12);      // goc duoi danh cho logo Hi-Res
            circle(gr, bx, by, d, RGBA(0, 0, 0, 170));
            icon(gr, ICON.expand, 14, T.text, bx, by, d, d);
        }
        if (this.slides.length > 1) {
            const { d, gap, n, x0, dy } = this.dots();
            if (!this.stacked) roundRect(gr, x0 - S(7), dy - S(5), n * d + (n - 1) * gap + S(14), d + S(10), (d + S(10)) >> 1, RGBA(0, 0, 0, 150));
            for (let i = 0; i < n; i++) { const hot = i === this.overDot, e = hot ? S(1) : 0; circle(gr, x0 + i * (d + gap) - e, dy - e, d + 2 * e, i === this.idx ? T.text : RGBA(255, 255, 255, hot ? 170 : 80)); }
        }

        (this.rows || []).forEach(r => text(gr, r.s, r.font(), (this.overName ? r.id === 'title' : r.id === this.overLink) ? T.accent : T[r.col], a.x, r.y, a.w, r.h));
    }

    /** Hang cham bao dang xem mat nao. Bo cuc doc: nam giua bia va ten bai; bo cuc ngang: trong mep duoi bia, co nen toi de luon thay ro. */
    dots() { const c = this.cover, d = S(7), gap = S(9), n = this.slides.length; return { d, gap, n, x0: c.x + Math.floor((c.w - n * d - (n - 1) * gap) / 2), dy: this.stacked ? c.y + c.h + S(8) : c.y + c.h - S(16) }; }
    /** Cham duoi con tro, -1 neu khong co. Vung bam rong hon cham nhieu cho de trung. */
    dotAt(x, y) {
        if (this.slides.length < 2 || !(this.cover.w > 0)) return -1; const { d, gap, n, x0, dy } = this.dots(), m = S(8); if (y < dy - m || y >= dy + d + m || x < x0 - m || x >= x0 + n * d + (n - 1) * gap + m) return -1;
        return Math.max(0, Math.min(n - 1, Math.floor((x - x0 + gap / 2) / (d + gap))));
    }
    hotDot(i) { if (i === this.overDot) return; this.overDot = i; HS.tip(i < 0 ? '' : NP_SIDES[this.slides[i === this.idx ? (i + 1) % this.slides.length : i].id] || ''); this.repaintCover(); }
    /** Sang mat i cua bia; bam dung cham dang sang thi sang mat ke tiep. */
    turn(i) { this.side(i === this.idx ? (i + 1) % this.slides.length : i); this.overDot = -1; }
    side(i) { const from = this.seen(); this.idx = i; this.startFade(from, HS.PACE.quick); this.repaintCover(); }

    // ---------- Chuot ----------
    move(x, y, mask) {
        if (!(mask & 1)) { this.pressed = this.pressedName = false; this.pressedLink = ''; this.pressedDot = -1; }
        const on = inBox(this.cover, x, y), dot = this.dotAt(x, y);
        this.hotName(dot < 0 && this.onName(x, y)); this.hotLink(dot < 0 ? this.linkAt(x, y) : ''); this.hotDot(dot);
        window.SetCursor(dot >= 0 || (on && this.slides.length) || this.overName || this.overLink ? 32649 : 32512);
        if (on !== this.over) { this.over = on; this.repaintCover(); }
    }
    onName(x, y) { return !!this.name && inBox(this.name, x, y); }
    /** Ten nghe si / album: bam de mo trang do o khung giua. */
    linkAt(x, y) { const l = this.links.find(q => inBox(q, x, y)); return l ? l.id : ''; }
    /** Chu bi cat thi loi nhac mo dau bang ten day du. */
    whole(id, s) { return this.cutOff && this.cutOff[id] ? s + '\n' : ''; }
    hotLink(id) { if (id === this.overLink) return; this.overLink = id; if (!this.overName) HS.tip(id ? this.whole(id, HS.now[id]) + (id === 'artist' ? 'Go to artist' : 'Go to album') : ''); this.repaint(); }
    hotName(on) { if (on === this.overName) return; this.overName = on; HS.tip(on ? this.whole('title', HS.now.title) + 'Go to playing track' : ''); this.repaint(); }
    leave() { this.pressed = this.pressedName = false; this.pressedLink = ''; this.pressedDot = -1; this.hotName(false); this.hotLink(''); this.hotDot(-1); window.SetCursor(32512); if (this.over) { this.over = false; this.repaintCover(); } }
    down(x, y) { this.pressedDot = this.dotAt(x, y); if (this.pressedDot >= 0) { this.pressed = this.pressedName = false; this.pressedLink = ''; return; } this.pressed = inBox(this.cover, x, y); this.pressedName = this.onName(x, y); this.pressedLink = this.linkAt(x, y); }
    grab(x, y) { return this.dotAt(x, y) < 0 && !inBox(this.cover, x, y) && !this.onName(x, y) && !this.linkAt(x, y); }
    dbl(x, y) { this.down(x, y); }
    up(x, y) {
        const dot = this.pressedDot; this.pressedDot = -1; if (dot >= 0) { if (dot === this.dotAt(x, y) && dot < this.slides.length) this.turn(dot); return; }
        const go = this.pressed && inBox(this.cover, x, y), find = this.pressedName && this.onName(x, y), link = this.pressedLink;
        this.pressed = this.pressedName = false; this.pressedLink = '';
        if (link && link === this.linkAt(x, y)) { window.NotifyOthers('hs_open', link); return; }
        if (find) { HS.locate(); return; }
        if (go && this.slides.length) HS.viewCover(HS.now.handle);
    }
    wheel(step, x, y) {
        const n = this.slides.length;
        if (n < 2 || !step || !inBox(this.cover, x, y)) return;
        this.side((this.idx + (step > 0 ? n - 1 : 1)) % n);
    }
    rightUp(x, y) {
        const h = fb.IsPlaying ? fb.GetNowPlaying() : null; if (!h) return;
        HS.popup(x, y, [{ t: 'Go to playing track', f: HS.locate }, { t: 'Find another cover', f: () => window.NotifyOthers('hs_pick', h) }, '-'].concat(HS.trackMenu(x, y, HS.oneItem(h), m => m.InitNowPlaying())));
    }

    // ---------- Su kien ----------
    event(name) {
        if (name === 'track') { this.layoutText(); this.repaint(); }
        else if (name === 'now') {
            const h = HS.now.handle, same = h && this.shown ? h.Compare(this.shown) : h === this.shown;
            const from = !same && this.builtSize ? this.seen() : null;
            this.shown = h;
            this.build(false);
            if (from) this.startFade(from); else this.stopFade();
            this.layoutText(); this.repaint();
        } else if (name === 'art') { if (this.builtSize) { this.build(true); this.repaint(); } }      // cung bia, ban lon hon
        else if (name === 'state') this.repaint();
    }
}
