'use strict';
/**
 * Hang doi va cac bai ke tiep. Hien trong khung loi nho khi loi dang mo lon o giua, hoac khi bam nut Queue tren thanh phat.
 * Thu tu: hang doi truoc, roi cac bai sap phat (shuffle.js giu thu tu khi xao, hoac khi nguoi dung keo doi cho).
 * Nut tim: doi sang danh sach yeu thich de them nhanh vao hang doi.
 * Keo bai tu playlist, album, nghe si, thu muc hay o tim kiem tha vao day thi chen vao dung cho do.
 * Hang doi: keo len xuong de doi thu tu, keo sang trai (hoac dau x) de bo mot bai, Clear de xoa het (deu co Undo).
 */
class UpNext extends Component {
    /** shut: tra khung nay ve cho loi bai hat. bare: tu hien vi bai khong co loi, ngay duoi la LyricsBar; tall: chieu cao ca the, khi khung nay chi chiem phan tren. */
    constructor(shut) {
        super(); this.shut = shut; this.big = false; this.bare = false; this.tall = 0; this.fav = false; this.scroll = new Scroller(this); this.list = []; this.n = 0; this.head = ''; this.note = ''; this.sect = '';
        this.hot = null; this.press = null; this.drag = null; this.timer = 0; this.saved = null; this.savedT = 0; this.btns = []; this.over = -1; this.edge = {}; this.wait = null; this.swipe = null; this.fold = null;
        this.covers = new CoverCache(S(40), S(5), 60, () => { if (this.live) this.repaint(); });
    }
    rescale(f) { super.rescale(f); this.cancel(); this.fold = null; this.covers.resize(S(40), S(5)); }
    get live() { return this.w > 0 && this.h > 0; }
    get row() { return S(56); }
    get top() { return this.note && !this.bare ? S(72) : S(54); }
    /** Cho cho dong chu giua hang doi va phan con lai cua playlist. */
    get gap() { return this.sect ? S(42) : 0; }
    layout() { if (!this.live) { this.cancel(); this.covers.clear(); this.list = []; this.n = 0; this.hot = this.press = null; this.scroll.to(0, true); return; } this.build(); }
    frame() { const t = this.top; this.scroll.set(this.list.length * this.row + this.gap + (this.bare ? S(20) : S(12)), Math.max(1, this.h - t), { x: this.x + this.w - S(12), y: this.y + t, w: S(12), h: Math.max(1, this.h - t) }); }
    /** Vi tri tren cua hang i, tinh tu dau danh sach. */
    topOf(i) { return i * this.row + (i >= this.n ? this.gap : 0); }
    inList(q) { return q.PlaylistIndex >= 0 && q.PlaylistIndex < plman.PlaylistCount && q.PlaylistItemIndex >= 0; }
    /** Hang doi hien tai: [{ h, pl, i }], pl = -1 neu bai khong gan voi playlist nao. */
    queue() { return HS.plan.own().map(({ e: q, at }) => this.inList(q) ? { h: q.Handle, pl: q.PlaylistIndex, i: q.PlaylistItemIndex, at } : { h: q.Handle, pl: -1, i: -1, at }); }
    /** Lap lai danh sach. Chi giu vi tri, ten va bia chi doc khi hang do hien ra. */
    build() {
        clearTimeout(this.timer); this.timer = 0; if (!this.live) return; if (this.drag || this.swipe) { this.dirty = true; return; } this.dirty = false; if (this.fav) { this.buildFav(); return; } const was = this.mine && !this.scroll.offset && !this.scroll.moving ? { l: this.list, y: this.top + this.topOf(1) } : null; this.mine = true;
        const P = HS.plan, out = this.queue().map((q, i) => Object.assign(q, { q: i + 1 })), n = out.length, loc = fb.IsPlaying ? plman.GetPlayingItemLocation() : null, order = plman.PlaybackOrder, any = order >= 3;
        let pl = loc && loc.IsValid ? loc.PlaylistIndex : -1, at = pl >= 0 ? loc.PlaylistItemIndex : -1;
        out.forEach(q => { if (q.pl >= 0) { pl = q.pl; at = q.i; } });            // het hang doi thi foobar di tiep tu cho bai cuoi cung trong hang doi
        this.from = pl >= 0 && at >= 0 ? { pl, i: at } : null;
        if (P.on) { P.list(UpNext.MAX).forEach(r => out.push(r)); if (P.pl >= 0) pl = P.pl; }
        else if (pl >= 0 && at >= 0) {
            const items = plman.GetPlaylistItems(pl), c = items.Count, wrap = order === 1, m = Math.min(UpNext.MAX, wrap ? c - 1 : c - 1 - at);
            for (let j = 1; j <= m; j++) { const i = (at + j) % c; out.push({ h: items[i], pl, i, q: 0 }); }
        }
        this.list = out; this.n = n; this.hot = null; this.again = order === 1 || order === 2;
        this.head = n ? 'Queue' : any && out.length ? 'Up next, shuffled' : 'Up next'; this.sect = n && out.length > n ? (any ? 'Then shuffled from ' : 'Then from ') + plman.GetPlaylistName(pl) : '';
        this.note = n || !out.length ? '' : order === 2 ? 'Repeat is on: this track plays again' : 'Drag to reorder, drag left to remove';
        this.frame(); this.repaint(); if (was && out.length) this.follow(was);
    }
    /** Danh sach yeu thich, moi nhat o tren; q: vi tri trong hang doi neu da them. */
    buildFav() {
        const l = HS.fav.items(), pl = HS.fav.pl, at = new Map(), out = [], q = this.queue(); q.forEach((e, k) => { const s = HS.fav.key(e.h); if (!at.has(s)) at.set(s, k + 1); });
        if (l) for (let i = l.Count - 1; i >= 0; i--) { const h = l[i]; out.push({ h, pl, i, q: at.get(HS.fav.key(h)) || 0 }); }
        this.list = out; this.mine = false; this.fold = null; this.n = 0; this.hot = null; this.again = false; this.head = 'Favorites'; this.sect = ''; this.note = out.length ? (q.length ? HS.tracks(q.length) + ' in the queue' : 'Press + to add a track to the queue') : ''; this.frame(); this.repaint();
    }
    showFav(on) { if (this.fav === on) return; this.cancel(); this.fav = on; this.scroll.to(0, true); this.build(); }
    addAll() { const l = this.list.filter(r => !r.q); if (!l.length) return; HS.plan.hold(() => l.forEach(r => { if (this.here(r)) plman.AddPlaylistItemToPlaybackQueue(r.pl, r.i); else plman.AddItemToPlaybackQueue(r.h); })); HS.say('Added ' + HS.tracks(l.length) + ' to the queue'); this.soon(); }
    /** Nhieu tin den lien nhau (them ca thu muc vao playlist) chi lap lai mot lan. */
    soon() { if (this.live && !this.timer) this.timer = setTimeout(() => this.build(), 80); }
    info(r) { if (r.t === undefined) { r.t = TF.title.EvalWithMetadb(r.h); r.a = TF.artist.EvalWithMetadb(r.h); r.len = TF.length.EvalWithMetadb(r.h); r.key = HS.artKey(r.h); } return r; }
    ground(y) { return HS.lyGround(y, this.y, this.tall || this.h); }

    // ---------- Ve ----------
    paint(gr) {
        if (!HS.bg.put(gr, this.x, this.y, this.w, this.h)) gr.FillGradRect(this.x, this.y, this.w, this.h, 90, this.ground(this.y), this.ground(this.y + this.h), 1);
        const m = S(16), top = this.y + this.top, H = this.row, off = this.scroll.offset, g = TYPE.small(), D = this.drag;
        if (!this.list.length) text(gr, this.fav ? 'No favorites yet. Press the heart next to a song.' : !fb.IsPlaying ? 'Nothing playing' : this.again ? 'This track plays again' : 'This is the last track', g, T.sub, this.x + m, this.y, this.w - 2 * m, this.h, DT.C);
        const Z = this.fold, W = this.swipe;                                 // fold: cac bai duoi bai vua bo troi len lap cho trong
        for (let i = 0; i < this.list.length; i++) { const y = top + this.topOf(i) - off + (Z && i >= Z.i ? Math.round(Z.h * Z.k) : 0); if (y + H <= top) continue; if (y >= this.y + this.h) break; const dx = W && W.r === this.list[i] ? Math.round(W.dx) : 0; if (dx) this.paintTrash(gr, y, -dx, W.armed); this.paintRow(gr, i, y, dx); }
        if (this.sect) { const y = top + this.n * H - off + (Z && this.n > Z.i ? Math.round(Z.h * Z.k) : 0); if (y < this.y + this.h && y + this.gap > top) text(gr, this.sect, TYPE.smallBold(), mix(this.ground(y), T.text, 0.7), this.x + m, y + S(12), this.w - 2 * m, S(24)); }
        if (D && (D.slot >= 0 || D.to >= 0)) { const y = Math.max(top, Math.min(this.y + this.h - S(3), top + (D.to >= 0 ? this.topOf(D.to) : D.slot * H) - off - S(1))); roundRect(gr, this.x + S(12), y, this.w - S(24), S(3), S(1), T.accent); }
        this.paintHead(gr, m, top, g); this.scroll.paint(gr);
        if (this.over >= 0) {
            if (this.fav || !this.list.length) this.ring(gr, S(6), S(8));
            else roundRect(gr, this.x + S(12), Math.max(top, Math.min(this.y + this.h - S(3), top + this.over * H - off - S(1))), this.w - S(24), S(3), S(1), T.accent);
        }
        if (D) {                                                          // ten bai di theo con tro
            const r = this.info(D.r), s = D.out ? 'Remove from queue' : r.t, f = TYPE.smallBold(), w = Math.min(this.w - S(40), Math.ceil(gr.CalcTextWidth(s, f)) + S(28)), x = Math.max(this.x + S(8), Math.min(this.x + this.w - w - S(8), D.x + S(14))), y = Math.max(this.y, Math.min(this.y + this.h - S(32), D.y + S(10)));
            const go = D.slot >= 0 || D.to >= 0; roundRect(gr, x, y, w, S(30), S(15), D.out ? UpNext.RED : go ? T.accent : T.active); text(gr, s, f, D.out ? RGB(255, 255, 255) : go ? T.onAccent : T.sub, x + S(14), y, w - S(26), S(30));
        }
    }
    /** Vien nhan nhac, lot trong the bo goc. */
    ring(gr, e, r) {
        const t = S(2), x = this.x + e, y = this.y + e, w = this.w - 2 * e, h = this.h - 2 * e, p = []; if (w < 2 * r || h < 2 * r) return;
        [[x + w - r, y + r, 3], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]].forEach(c => { for (let i = 0; i <= 6; i++) { const a = (c[2] + i / 6) * Math.PI / 2; p.push(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)); } }); p.push(p[0], p[1]);
        gr.SetSmoothingMode(4); gr.DrawLines(T.accent, t, p); gr.SetSmoothingMode(0);
    }
    /** Phan lo ra ben phai khi keo mot bai sang trai; keo du xa thi do dam va hien chu. */
    paintTrash(gr, y, w, armed) {
        const H = this.row, x = this.x + this.w - w + S(4), bw = w - S(14), c = RGB(255, 255, 255), f = TYPE.smallBold(); if (bw < S(10)) return;
        roundRect(gr, x, y + S(3), bw, H - S(6), S(8), armed ? UpNext.RED : mix(this.ground(y + H / 2), UpNext.RED, 0.5));
        const tw = armed ? Math.ceil(gr.CalcTextWidth('Remove', f)) + S(2) : 0, iw = S(22), all = iw + (tw ? S(6) + tw : 0); if (bw < iw + S(8)) return; const both = tw && bw >= all + S(16), x0 = x + Math.round((bw - (both ? all : iw)) / 2);
        icon(gr, ICON.trash, 15, armed ? c : withAlpha(c, 190), x0, y, iw, H); if (both) text(gr, 'Remove', f, c, x0 + iw + S(6), y, tw, H);
    }
    /** dx: dang bi keo sang trai bay nhieu px. */
    paintRow(gr, i, y, dx) {
        const X = this.x + (dx || 0), m = S(16), H = this.row, d = S(40), g = TYPE.small(), r = this.info(this.list[i]), z = this.hot && this.hot.i === i && !this.drag && !this.swipe ? this.hot.z : '', held = this.drag && this.drag.r === r, cy = y + ((H - d) >> 1), tx = X + m + d + S(12);
        const lw = Math.max(S(34), Math.ceil(gr.CalcTextWidth(r.len || '0:00', g))), rx = X + this.w - m - lw, tw = rx - tx - S(10), bg = this.ground(y + H / 2), dim = held ? 0.35 : 1, sub = held ? mix(bg, T.text, 0.24) : ctDim(bg);
        if (z) roundRect(gr, this.x + S(8), y + S(1), this.w - S(16), H - S(2), S(8), RGBA(255, 255, 255, 22));
        const im = this.covers.get(r.key, r.h); if (im) gr.DrawImage(im, X + m, cy, d, d, 0, 0, im.Width, im.Height, 0, Math.round(255 * dim)); else HS.drawNoCover(gr, X + m, cy, d, S(5));
        if (z) { roundRect(gr, this.x + m, cy, d, d, S(5), RGBA(0, 0, 0, 130)); icon(gr, ICON.play, 14, z === 'art' ? T.accent : T.text, this.x + m, cy, d, d); }
        text(gr, r.t, TYPE.bodyBold(), mix(bg, T.text, dim), tx, y + (r.a ? S(8) : S(18)), tw, S(21)); if (r.a) text(gr, r.a, g, sub, tx, y + S(29), tw, S(18));
        if (z) { const b = this.actBox(y); if (z === 'act') circle(gr, b.x, b.y, b.w, T.text); icon(gr, r.q ? ICON.clear : ICON.add, r.q ? 11 : 13, z === 'act' ? T.rail : T.text, b.x, b.y, b.w, b.h); }
        else if (this.fav && r.q) icon(gr, ICON.queue, 14, T.accent, rx, y, lw, H);
        else text(gr, r.len, g, sub, rx, y, lw, H, DT.R);
    }
    actBox(y) { const d = S(30); return { x: this.x + this.w - S(12) - d, y: y + ((this.row - d) >> 1), w: d, h: d }; }
    paintHead(gr, m, top, g) {
        if (!HS.bg.put(gr, this.x, this.y, this.w, top - this.y)) gr.FillGradRect(this.x, this.y, this.w, top - this.y, 90, this.ground(this.y), this.ground(top), 1);       // bai cuon len thi chui duoi tieu de
        this.btns = []; let r = this.x + this.w - S(12); const y = this.y + S(12), h = S(30), f = TYPE.smallBold(), hot = this.hot && this.hot.b;
        const chip = (id, s) => { const w = Math.ceil(gr.CalcTextWidth(s, f)) + S(24), b = { id, x: r - w, y, w, h }; if (b.x < this.x + m + S(70)) return; HS.knob(gr, b.x, y, w, h, this.ground(y), hot === id); text(gr, s, f, hot === id ? T.rail : T.text, b.x, y, w, h, DT.C); this.btns.push(b); r = b.x - S(8); };
        if (!this.big && !this.bare) { const b = { id: 'x', x: r - h, y, w: h, h }; HS.knob(gr, b.x, y, h, h, this.ground(y), hot === 'x'); icon(gr, ICON.clear, 11, hot === 'x' ? T.rail : T.text, b.x, y, h, h); this.btns.push(b); r = b.x - S(8); }
        { const b = { id: 'fav', x: r - h, y, w: h, h }, on = hot === 'fav'; HS.knob(gr, b.x, y, h, h, this.ground(y), on || this.fav); HS.heart(gr, true, 15, T.text, b.x, y, h, h); this.btns.push(b); r = b.x - S(8); }
        if (this.fav) { if (this.list.some(q => !q.q)) chip('all', 'Add all'); } else { const s = this.saved; if (s) chip('undo', 'Undo'); if (this.n && (!s || s.one || s.skip)) chip('clear', 'Clear'); }
        const w = r - this.x - m; text(gr, this.head, TYPE.section(), T.text, this.x + m, this.y + S(14), w, S(26));
        if (this.n) { const tw = Math.ceil(gr.CalcTextWidth(this.head, TYPE.section())) + S(8); text(gr, String(this.n), g, mix(this.ground(this.y), T.text, 0.68), this.x + m + tw, this.y + S(15), w - tw, S(26)); }
        if (this.note && !this.bare) text(gr, this.note, g, mix(this.ground(this.y), T.text, 0.68), this.x + m, this.y + S(42), this.w - 2 * m, S(20));
    }

    // ---------- Chuot ----------
    /** { b: nut tren tieu de } hoac { i: hang, z: 'art' | 'act' | 'row' } hoac null. */
    at(x, y) {
        const t = this.y + this.top; if (!this.hit(x, y)) return null; const b = this.btns.find(q => inBox(q, x, y)); if (b) return { b: b.id }; if (y < t || (this.scroll.max > 0 && inBox(this.scroll.box, x, y))) return null;
        const v = y - t + this.scroll.offset, cut = this.n * this.row; let i = Math.floor(v / this.row); if (this.sect && v >= cut) { if (v < cut + this.gap) return null; i = Math.floor((v - this.gap) / this.row); } if (i >= this.list.length) return null;
        return { i, z: x >= this.x + this.w - S(50) ? 'act' : x < this.x + S(62) ? 'art' : 'row' };
    }
    same(a, b) { return (!a && !b) || (!!a && !!b && a.b === b.b && a.i === b.i && a.z === b.z); }
    move(x, y) {
        if (this.swipe) { this.pull(x, y); return; }
        if (this.drag) { this.drag.x = x; this.drag.y = y; this.aim(); return; }
        if (this.scroll.move(x, y)) { if (this.hot) { this.hot = null; this.repaint(); } HS.tip(''); window.SetCursor(32512); return; }
        const p = this.press; if (p && p.i >= 0 && p.z !== 'act' && this.canLift(p.i)) {
            const dx = p.x - x, dy = Math.abs(y - p.y); if (dx > S(6) && dx > dy && this.canDrop(p.i)) { this.swipe = { r: this.list[p.i], i: p.i, p, dx: 0, armed: false, t: Date.now() }; this.press = null; this.hot = null; HS.tip(''); this.pull(x, y); return; }
            if (dy > S(6)) { this.lift(p, x, y); return; }
        }
        const h = this.at(x, y), r = h && h.i >= 0 ? this.list[h.i] : null; window.SetCursor(h && (h.b || h.z !== 'row') ? 32649 : 32512);
        HS.tip(!h ? '' : h.b ? { x: 'Back to lyrics', fav: this.fav ? 'Back to the queue' : 'Add from Favorites', all: 'Add every favorite to the queue', clear: 'Empty the queue', undo: this.saved && this.saved.cut ? 'Take the added tracks out' : this.saved && (this.saved.one || this.saved.skip) ? 'Bring the track back' : 'Bring the queue back' }[h.b] : h.z === 'art' ? 'Play now' : h.z === 'act' ? (r.q ? 'Remove from queue' : 'Add to queue') : '');
        if (!this.same(h, this.hot)) { this.hot = h; this.repaint(); }
    }
    leave() { this.scroll.move(-1, -1); this.hot = null; HS.tip(''); window.SetCursor(32512); this.repaint(); }
    down(x, y) { HS.tip(''); this.press = null; if (this.scroll.down(x, y)) return; const h = this.at(x, y); this.press = h && Object.assign({ x, y }, h); }
    up(x, y) {
        if (this.scroll.up()) return; if (this.swipe) { this.letGo(); return; } const p = this.press, D = this.drag; this.press = null; if (D) { this.cancel(); if (D.out) this.remove(D.r, this.list.indexOf(D.r)); else if (D.to >= 0) this.place(D.r, D.to); else if (D.slot >= 0) this.drop(D.r, D.slot); if (this.dirty) this.build(); return; }
        if (!p || !this.same({ b: p.b, i: p.i, z: p.z }, Object.assign({ b: undefined, i: undefined, z: undefined }, this.at(x, y)))) return;
        if (p.b === 'x') this.shut(); else if (p.b === 'clear') this.clear(); else if (p.b === 'undo') this.undo(); else if (p.b === 'fav') this.showFav(!this.fav); else if (p.b === 'all') this.addAll(); else if (p.z === 'art') this.play(this.list[p.i]); else if (p.z === 'act') this.flip(this.list[p.i]);
    }
    dbl(x, y) { const h = this.at(x, y); if (h && h.z === 'row') { this.press = null; this.play(this.list[h.i]); } else if (!h || h.z !== 'art') this.down(x, y); }      // bam dup vao bia: cu dau da phat, danh sach vua doi nen cu sau bo qua
    wheel(step) { this.scroll.by(-step * this.row * 2); }
    /** Bai sap phat cung keo duoc, tru khi dang lap lai mot bai. */
    canLift(i) { return !this.fav && (this.n > 0 || (this.list.length > 1 && plman.PlaybackOrder !== 2)); }
    /** Bai nay co bo di duoc khong: bai trong hang doi, hoac bai sap phat (bo qua lan nay, playlist giu nguyen). */
    canDrop(i) { const r = this.list[i]; return !this.fav && !!r && (r.q > 0 || plman.PlaybackOrder !== 2); }
    // ---------- Keo sang trai de bo khoi hang doi ----------
    get far() { return Math.min(S(110), Math.round(this.w * 0.32)); }
    pull(x, y) {
        const W = this.swipe; if (W.gone) return; const dx = Math.min(0, x - W.p.x), dy = Math.abs(y - W.p.y); if (dy > S(28) && dy > -dx && !W.armed) { this.swipe = null; this.lift(W.p, x, y); return; }      // doi y: thanh keo doi thu tu
        W.armed = -dx >= this.far; if (dx !== W.dx) { W.dx = dx; this.repaint(); }
    }
    /** Tha tay: du xa hoac vut nhanh thi bo bai do, khong thi troi ve cho cu. */
    letGo() {
        const W = this.swipe, off = W.armed || (-W.dx > S(36) && -W.dx / Math.max(1, Date.now() - W.t) > 0.7 * HS.scale), from = W.dx, to = off ? -this.w : 0; if (W.gone) return; W.gone = true; W.armed = off;
        HS.tween('queueswipe', off ? HS.PACE.quick : HS.PACE.list, e => {
            if (this.swipe !== W) return false; W.dx = from + (to - from) * e; this.repaint(); if (e < 1) return true;
            this.swipe = null; if (off) this.remove(W.r, W.i); else if (this.dirty) this.build();
        });
    }
    /** Bo mot bai khoi hang doi, hoac khoi cac bai sap phat. at: hang vua trong, de cac bai duoi troi len. */
    remove(r, at) {
        const P = HS.plan, was = this.fold; let done = false;
        if (r.q) P.hold(() => { const q = this.queue(); let k = r.q - 1; if (!(q[k] && q[k].h.Compare(r.h))) k--; if (!(q[k] && q[k].h.Compare(r.h))) return; plman.RemoveItemFromPlaybackQueue(q[k].at); this.keep({ one: q[k], k }); done = true; });      // k--: vua sang bai trong luc keo
        else {
            const f = this.from, k = this.list.indexOf(r);
            if (k >= this.n && !P.on && f && this.here(r)) { P.custom(f, plman.PlaybackOrder === 1); r.s = P.pos + 1 + k - this.n; }
            const o = P.on && P.seq[r.s] === r.i ? P.skip(r.s) : null; if (o) { this.keep({ skip: o }); done = true; }
        }
        this.build(); if (done && at !== undefined && at < this.list.length && this.fold === was) this.rise(at, this.row);
    }
    /** Bai dau vua duoc phat (hay vua bo): danh sach moi dung bang danh sach cu bot dong dau thi ca danh sach troi len; khac di thi thay ngay. */
    follow(was) {
        const l = this.list, o = was.l, n = Math.min(l.length, Math.ceil(this.h / this.row) + 1); if (o.length < 2 || o.length < Math.min(n, l.length) || o[0].h.Compare(o[1].h)) return;
        for (let i = 0; i < n && i + 1 < o.length; i++) if (!l[i].h.Compare(o[i + 1].h)) return;
        this.rise(0, was.y - this.top - this.topOf(0) + (this.fold ? Math.round(this.fold.h * this.fold.k) : 0));       // chuyen bai lien tay: troi tiep tu cho dang dung
    }
    /** Cac dong tu dong at tro di dang lech xuong h px, troi ve cho. */
    rise(at, h) { const Z = this.fold = { i: at, h: Math.min(h, this.row * 2 + S(42)), k: 1 }; HS.tween('queuefold', HS.PACE.list, e => { if (this.fold !== Z) return false; Z.k = 1 - e; if (e === 1) this.fold = null; this.repaint(); }); }
    // Keo trong hang doi: doi thu tu; keo mot bai cua playlist len hang doi: chen vao dung cho do
    lift(p, x, y) { this.drag = { r: this.list[p.i], x, y, slot: -1, to: -1, st: {} }; this.press = null; this.hot = null; HS.tip(''); window.SetCursor(32646); this.aim(); HS.animate('queuedrag', () => { if (!this.drag) return false; const t = this.y + this.top; HS.edgeScroll(this.drag.st, this.scroll, this.drag.y, t, this.y + this.h, S(36), this.row); this.aim(); return true; }); }
    aim() {
        const D = this.drag, v = D.y - this.y - this.top + this.scroll.offset, end = this.n * this.row, was = D.slot + '|' + D.to + '|' + D.x + '|' + D.y;
        D.out = D.x < this.x - S(16) && this.canDrop(this.list.indexOf(D.r));         // keo han ra ngoai mep trai: bo khoi hang doi
        D.slot = D.out ? -1 : D.r.q || (this.n && v <= end + (this.gap >> 1)) ? Math.max(0, Math.min(this.n, Math.round(v / this.row))) : -1;
        D.to = !D.out && D.slot < 0 && plman.PlaybackOrder !== 2 ? Math.max(this.n, Math.min(this.list.length, Math.round((v - this.gap) / this.row))) : -1; const now = D.slot + '|' + D.to + '|' + D.x + '|' + D.y; if (now !== D.seen || was !== now) { D.seen = now; this.repaint(); }
    }
    cancel() { if (this.swipe) { this.swipe = null; HS.stopAnim('queueswipe'); this.repaint(); } if (!this.drag) return; this.drag = null; HS.stopAnim('queuedrag'); window.SetCursor(32512); this.repaint(); }
    focus(on) { if (!on) { this.press = null; if (this.drag || (this.swipe && !this.swipe.gone)) { this.cancel(); if (this.dirty) this.build(); } } }
    keyDown(vk) { if (vk === 0x1B && (this.drag || this.swipe)) { this.cancel(); if (this.dirty) this.build(); } }

    // ---------- Nhan nhac keo tu khung khac ----------
    dragOver(a, x, y, dropped) {
        if (!HS.dragMine()) { a.Effect = 0; return; }
        const t = this.y + this.top; if (!this.fav) HS.edgeScroll(this.edge, this.scroll, y, t, this.y + this.h, S(36), this.row);
        const slot = this.fav ? 0 : Math.max(0, Math.min(this.n, Math.round((y - t + this.scroll.offset) / this.row))); if (slot !== this.over) { this.over = slot; this.repaint(); }
        if (!dropped) { HS.allowDrop(a, !this.fav && this.n && !slot ? 'Play next' : 'Add to queue'); return; }
        a.Effect = 0; HS.host.emit('dragkeep'); this.ask(this.fav ? -1 : slot);          // Effect = 0: foobar khong tu chep vao playlist nao
    }
    dragLeave() { if (this.over >= 0) { this.over = -1; this.edge = {}; this.repaint(); } HS.host.emit('dragshut'); }
    /** Xin khung dang keo gui cac bai; slot = -1: cuoi hang doi. */
    ask(slot) { this.wait = { slot, t: Date.now() }; window.NotifyOthers('hs_dragask', ''); }
    receive(list, from) {
        const w = this.wait; this.wait = null; if (!w || Date.now() - w.t > 5000 || !list) return; const all = list.Count, q = this.queue(), n = Math.min(all, UpNext.CAP - q.length); if (!all) return; if (n <= 0) { HS.say('The queue is full'); return; }
        const own = fb.CreateHandleList(); for (let i = 0; i < n; i++) own.Add(list[i]);                 // ban rieng: danh sach cua khung kia chet khi no don rac
        const f = from && from.at && from.at.length === all ? from : null, add = Array.from({ length: own.Count }, (_, i) => ({ h: own[i], pl: f ? f.pl : -1, i: f ? f.at[i] : -1 })), slot = w.slot < 0 ? q.length : Math.min(w.slot, q.length);
        const P = HS.plan, rest = !!w.from && n < all && !!f && plman.PlaybackOrder <= 1; let plan = null;       // rest: phan khong vao het hang doi se phat tiep sau do
        if (slot === q.length && !rest) P.hold(() => this.push(add)); else this.write(q.slice(0, slot).concat(add, q.slice(slot)), () => { if (rest && fb.IsPlaying) plan = P.follow(add[n - 1]); });
        this.keep({ cut: add.map(e => e.h), top: slot === 0, plan }); if (this.fav) this.showFav(false); this.soon();
        if (w.from) { const t = '“' + TF.title.EvalWithMetadb(own[0]) + '”'; HS.say(n === 1 ? t + ' plays next' : 'Playing next: ' + (n < all && !rest ? 'the first ' : '') + HS.tracks(rest ? all : n) + ' from ' + t); return; }
        HS.say(n < all ? 'Added the first ' + HS.tracks(n) + ' to the queue' : 'Added ' + (n === 1 ? '“' + TF.title.EvalWithMetadb(own[0]) + '”' : HS.tracks(n)) + ' to the queue');
    }

    // ---------- Sua hang doi ----------
    /** Hang doi co con dung nhu dang ve khong (bai co the vua duoc phat mat trong luc keo). */
    current() { const q = this.queue(); return q.length === this.n && q.every((e, k) => e.h.Compare(this.list[k].h)) ? q : null; }
    /** Them vao cuoi hang doi cua foobar, con gan voi playlist thi giu lien ket do. */
    push(q) {
        const lists = new Map(), of = p => { if (!lists.has(p)) lists.set(p, p >= 0 && p < plman.PlaylistCount ? plman.GetPlaylistItems(p) : null); return lists.get(p); };
        q.forEach(e => { const l = e.pl >= 0 && e.i >= 0 ? of(e.pl) : null; if (l && e.i < l.Count && l[e.i].Compare(e.h)) plman.AddPlaylistItemToPlaybackQueue(e.pl, e.i); else plman.AddItemToPlaybackQueue(e.h); });
    }
    write(q, then) { HS.plan.hold(() => { plman.FlushPlaybackQueue(); HS.plan.put = null; this.push(q); if (then) then(); }); this.soon(); }
    /** Tha mot bai sap phat vao truoc dong to: doi thu tu nghe, khong dung toi playlist. */
    place(r, to) {
        const P = HS.plan, f = this.from, k = this.list.indexOf(r); if (k < 0 || to === k || to === k + 1) return;
        if (!P.on) { if (!f || !this.here(r)) { this.build(); return; } P.custom(f, plman.PlaybackOrder === 1); r.s = P.pos + 1 + k - this.n; }
        if (P.seq[r.s] !== r.i) { this.build(); return; } P.move(r.s, r.s + to - k); this.soon();
    }
    drop(r, slot) {
        const q = this.current(); if (!q) { this.build(); return; } let e = { h: r.h, pl: r.pl, i: r.i };
        if (r.q) { const from = r.q - 1; if (slot === from || slot === from + 1) return; e = q.splice(from, 1)[0]; if (slot > from) slot--; }
        q.splice(slot, 0, e); this.write(q);
    }
    /** Dau + hoac x o cuoi hang. */
    flip(r) { if (!r) return; if (r.q && !this.fav) { this.remove(r, r.q - 1); return; } if (r.q) this.unqueue(r); else if (this.here(r)) plman.AddPlaylistItemToPlaybackQueue(r.pl, r.i); else plman.AddItemToPlaybackQueue(r.h); this.soon(); }
    unqueue(r) { const e = this.queue()[r.q - 1]; if (e && e.h.Compare(r.h)) plman.RemoveItemFromPlaybackQueue(e.at); this.soon(); }
    keep(q) { clearTimeout(this.savedT); this.saved = q; if (q) this.savedT = setTimeout(() => { this.saved = null; this.repaint(); }, 10000); }
    clear() { this.keep(this.queue()); this.write([]); this.hot = null; this.soon(); this.repaint(); }
    undo() {
        const q = this.saved; this.keep(null); this.hot = null;
        if (q && q.one) { const l = this.queue(); l.splice(Math.min(q.k, l.length), 0, q.one); this.write(l); this.repaint(); return; } if (q && q.skip) { HS.plan.unskip(q.skip); this.soon(); this.repaint(); return; }
        if (q && q.cut) { const l = this.queue(); if (q.top) q.cut.forEach(h => { const k = l.findIndex(e => e.h.Compare(h)); if (k >= 0) l.splice(k, 1); }); else q.cut.slice().reverse().forEach(h => { for (let k = l.length - 1; k >= 0; k--) if (l[k].h.Compare(h)) { l.splice(k, 1); break; } }); this.write(l, () => { if (q.plan) HS.plan.unfollow(q.plan); }); } else if (q) this.write(q.concat(this.queue())); this.repaint(); }
    /** Vi tri co the da lech neu playlist vua doi: chi dung khi dung bai do con o day. */
    here(r) { if (r.pl < 0 || r.i < 0 || r.pl >= plman.PlaylistCount) return false; const l = plman.GetPlaylistItems(r.pl); return r.i < l.Count && l[r.i].Compare(r.h); }
    play(r) {
        if (!r) return; const q = this.queue(), k = r.q - 1;
        if (this.fav ? q.length : r.q) {
            // Phat thang bai trong playlist thi foobar xoa sach hang doi: dua bai do len dau hang roi chuyen bai, cac bai sau con nguyen
            if (!this.fav && !(q[k] && q[k].h.Compare(r.h))) { this.build(); return; }
            // Bam bai nam giua mot mach lien tiep cua playlist (Play next from here): bo qua phan truoc no trong mach
            let a = k; if (!this.fav) while (a > 0 && q[a].pl >= 0 && q[a - 1].pl === q[a].pl && q[a - 1].i === q[a].i - 1) a--;
            this.keep(null); this.write([this.fav ? { h: r.h, pl: r.pl, i: r.i } : q[k]].concat(k < 0 ? q : q.slice(0, a).concat(q.slice(k + 1))));
            if (fb.IsPlaying) fb.Next(); else fb.Play(); return;
        }
        if (this.here(r)) HS.playRow(r.pl, r.i); else this.build();
    }
    rightUp(x, y) {
        const h = this.at(x, y), r = h && h.i >= 0 ? this.list[h.i] : null, tail = [HS.plan.mode === 'shuffle' && !this.fav ? { t: 'Shuffle again', f: () => HS.plan.again() } : null, { t: this.fav ? 'Show the queue' : 'Add from Favorites', f: () => this.showFav(!this.fav) }, { t: 'Empty the queue', off: !this.n, f: () => this.clear() }, this.big ? { t: 'Close large lyrics', f: () => window.NotifyOthers('hs_lyrview', '') } : this.bare ? null : { t: 'Back to lyrics', f: () => this.shut() }];
        HS.popup(x, y, r ? [{ t: 'Play', f: () => this.play(r) }, r.q && r.q > 1 && !this.fav ? { t: 'Move to top', f: () => this.drop(r, 0) } : null, { t: r.q ? 'Remove from queue' : 'Add to queue', f: () => this.flip(r) }, !r.q && this.canDrop(h.i) && !this.fav ? { t: 'Skip this time', f: () => this.remove(r, h.i) } : null, HS.fav.menu(HS.oneItem(r.h)), { t: 'Track info', f: () => HS.peek(r.h) }, '-'].concat(tail) : tail);
    }
    event(name, a, b) {
        if (name === 'dragitems') { this.receive(a, b); return; }
        if (name === 'queuedrop') { this.ask(-1); return; }
        if (name === 'queuefrom') { this.wait = { slot: 0, t: Date.now(), from: true }; this.receive(a, b); return; }
        if (!this.live) return;
        if (name === 'track') { this.build(); this.scroll.to(0); }
        else if (name === 'queue' || name === 'plan' || name === 'order' || name === 'playlist_items' || name === 'playlists' || name === 'state' || name === 'metadb') this.soon();
        else if (name === 'cover') { this.covers.drop(a); this.repaint(); }
        else if (name === 'now' || name === 'tint') this.repaint();
    }
}
UpNext.RED = RGB(200, 52, 44);
UpNext.MAX = 100;
UpNext.CAP = 255;        // hang doi cua foobar chua toi da 256 bai, chua mot cho cho bai dat san
