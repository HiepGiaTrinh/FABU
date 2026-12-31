'use strict';
/**
 * Khung ket qua tim kiem: mot cot nam trong the, sat mep trai; danh sach bai lui sang phai nen van thay tron ven va keo ket qua vao dung cho duoc.
 * Ba phan: album khop ten, bai trong playlist dang mo, bai o noi khac (thu vien va cac playlist con lai).
 * Mo bang phim tat (HS.nav.near): bai trong playlist dang mo len dau, bai khop nhat duoc chon san va playlist cuon toi do; khong co thi con lai ket qua cua thu vien.
 *
 * Co plugin YouTube (youtube.js) thi ngay duoi tieu de co nut "Search YouTube"; bam vao hoac Enter thi ket qua cua YouTube len dau danh sach.
 */
/** Dong khong chon duoc: tieu de, dong cho, loi nhan. */
const fdMute = r => r.sec === 'head' || r.sec === 'wait' || r.sec === 'note';
const FD = HS.sized({ ALBUMS: 3, CHUNK: 2000, KEEP: 60000, id: fb.TitleFormat('%path%|%subsong%') }, () => ({ MIN: S(640) }));
class FindPop extends Component {
    /** place: goi khi khung mo / dong de bo tri lai. */
    constructor(host, place) {
        super(); this.host = host; this.place = place; this.on = false; this.query = ''; this.words = []; this.scroll = new Scroller(this);
        this.rows = []; this.listH = 0; this.hot = null; this.press = null; this.held = null; this.sel = new Set(); this.anchor = -1; this.cur = -1; this.btn = null;
        this.pool = null; this.dirty = this.loading = false; this.ticket = 0; this.timer = 0; this.dropT = 0; this.peekT = 0; this.stale = false; this.covers = null;
        this.yt = null; this.ytSeq = 0; this.ytMode = window.GetProperty('HS.YouTube kieu', 'songs') === 'videos' ? 'videos' : 'songs'; this.askBox = null; this.askOn = false;      // yt: { state: 'wait' | 'done' | 'error', rows }; null: chua hoi
        this.near = this.auto = false; this.mine = 0; this.showT = 0; this.shown = '';      // auto: chua ai doi dong dang chon
    }
    rescale(f) { super.rescale(f); this.stack(); if (this.covers) this.covers.resize(S(40), S(5)); }
    /** Khung hep qua thi khong tach doi duoc: loc ngay trong danh sach nhu cu. */
    static get room() { const k = HS.frame.card; return k ? k.w : window.Width; }
    static fits() { return FindPop.room >= FD.MIN; }
    get width() { return this.on ? Math.max(S(300), Math.min(S(460), Math.round(FindPop.room * 0.42))) : 0; }
    get top() { return S(74) + (this.canAsk ? S(56) : 0); }
    /** Tu khoa nay co mo khung ra khong. */
    wants(q) { return FindPop.fits() && ctWords(String(q || '').trim()).length > 0; }
    /** Doi tu khoa; rong thi dong. */
    set(q) {
        q = FindPop.fits() ? String(q || '').trim() : ''; const near = !!q && !!HS.nav.near; if (q === this.query && near === this.near) return; this.query = q; this.near = this.auto = near; this.shown = ''; this.words = ctWords(q); const on = this.words.length > 0;
        if (on !== this.on) { this.on = on; if (on) clearTimeout(this.dropT); else this.shut(); this.place(); window.Repaint(); }
        this.yt = null; this.ytSeq++; this.askOn = false; if (HS.yt.now && this.ytOpen) YT.stop();
        if (on) { this.sel.clear(); this.anchor = this.cur = -1; this.fill(); this.scroll.to(0, true); }
    }
    shut() { this.rows = []; this.sel.clear(); this.hot = this.press = this.held = null; clearTimeout(this.timer); this.timer = 0; clearTimeout(this.peekT); clearTimeout(this.showT); HS.tip(''); if (HS.host.focused === this) setFocusTo(HS.host.items[0]); if (this.covers) { this.covers.clear(); this.covers = null; } this.dropT = setTimeout(() => this.forget(), FD.KEEP); }
    /** Bo danh muc de do ton bo nho; lan tim sau dung lai. */
    forget() { this.ticket++; this.pool = null; this.loading = false; }
    /** Thu vien hay playlist vua doi: dung danh muc moi o lan lap lai ke tiep. */
    renew() { if (this.on) this.dirty = true; else this.forget(); }
    close() { HS.go(HS.nav.view, { query: '' }); }
    layout() { if (this.w > 0) this.frame(); }
    frame() { this.card = { x: this.x, y: this.y, w: this.w, h: this.h }; const c = this.card, t = this.top; this.scroll.set(this.listH + S(12), this.viewH, { x: c.x + c.w - S(13), y: c.y + t, w: S(12), h: Math.max(1, this.viewH - S(8)) }); }
    get viewH() { return Math.max(1, this.h - this.top); }

    // ---------- Danh muc ----------
    /** Thu vien + cac playlist, moi bai mot lan; chia nhip de go chu khong khung. Danh muc cu van dung toi khi ban moi xong. */
    load() {
        const t = ++this.ticket, lists = [fb.GetLibraryItems()], seen = new Set(), same = new Map(), one = s => { const v = same.get(s); if (v !== undefined) return v; same.set(s, s); return s; }; this.dirty = false; let pos = 0, base = 0;
        const P = { list: fb.CreateHandleList(), at: [], hay: [], id: [], t: [], a: [], al: [], f: [], len: [] }; for (let i = 0; i < plman.PlaylistCount; i++) if (plman.GetPlaylistName(i) !== CT.PL_NAME) lists.push(plman.GetPlaylistItems(i));
        const step = () => {
            if (t !== this.ticket) return; while (lists.length && pos >= lists[0].Count) { lists.shift(); pos = 0; } if (!lists.length) { this.loading = false; this.pool = P; this.fill(); return; }
            try {
            const to = Math.min(lists[0].Count, pos + FD.CHUNK), part = ctSlice(lists[0], pos, to), ev = f => f.EvalWithMetadbs(part), id = ev(FD.id), ti = ev(TF.title), a = ev(TF.artist), al = ev(TF.album), fo = ev(TF.folder), f = ev(CT_TF.file), len = ev(TF.length); P.list.AddRange(part);
            for (let i = 0; i < id.length; i++) { if (seen.has(id[i])) continue; seen.add(id[i]); P.at.push(base + i); P.id.push(id[i]); P.t.push(ti[i]); P.a.push(one(a[i])); P.al.push(one(al[i])); P.f.push(one(fo[i])); P.len.push(len[i]); P.hay.push(ctFold(ti[i] + '\n' + a[i] + '\n' + al[i] + '\n' + f[i])); }
            pos = to; base += id.length;
            } catch (e) { this.loading = false; this.dirty = true; console.log('HS find: ' + e); return; }        // lan lap lai ket qua sau se dung lai, khong tu lap
            setTimeout(step, 1);
        };
        this.loading = true; setTimeout(step, 1);
    }
    /** Ten bai mo dau bang tu khoa len truoc, roi ten bai co du cac tu, roi phan con lai; cung hang thi giu thu tu goc. */
    rank(hay) { const t = hay.slice(0, hay.indexOf('\n')); return t.lastIndexOf(this.words.join(' '), 0) === 0 ? 0 : ctMatch(t, this.words) ? 1 : 2; }
    /** Lap lai ket qua; giu cho dang cuon va cac bai dang chon. */
    fill() {
        clearTimeout(this.timer); this.timer = 0; if (!this.on) return; if (this.dragging) { this.stale = true; return; } this.stale = false;
        if (this.dirty || (!this.pool && !this.loading)) this.load();        // dang dung thi cho, dung lai tu dau moi phim thi go nhanh se khong bao gio xong
        const kept = new Set(); this.sel.forEach(i => { const r = this.rows[i]; if (r) kept.add(r.sec + r.id); }); const P = this.pool || { at: [] }, pl = plman.ActivePlaylist, here = [], away = [], mine = new Set(), W = this.words;
        if (pl >= 0 && pl < plman.PlaylistCount) {
            const l = plman.GetPlaylistItems(pl), n = l.Count, id = n ? FD.id.EvalWithMetadbs(l) : [], t = n ? TF.title.EvalWithMetadbs(l) : [], a = n ? TF.artist.EvalWithMetadbs(l) : [], al = n ? TF.album.EvalWithMetadbs(l) : [], f = n ? CT_TF.file.EvalWithMetadbs(l) : [];
            for (let i = 0; i < n; i++) { mine.add(id[i]); const hay = ctFold(t[i] + '\n' + a[i] + '\n' + al[i] + '\n' + f[i]); if (ctMatch(hay, W)) here.push({ sec: 'pl', h: l[i], id: id[i] + '|' + i, i, t: t[i], a: a[i], al: al[i], len: null, k: this.rank(hay) }); }
        }
        const albums = new Map();
        for (let i = 0; i < P.at.length; i++) {
            if (!ctMatch(P.hay[i], W)) continue; if (!mine.has(P.id[i])) away.push({ sec: 'lib', get h() { return this.own || (this.own = P.list[P.at[i]]); }, id: P.id[i], i: -1, t: P.t[i], a: P.a[i], al: P.al[i], len: P.len[i], k: this.rank(P.hay[i]) });
            if (P.al[i] && ctMatch(ctFold(P.al[i] + '\n' + P.a[i]), W)) { const k = P.al[i] + '\0' + P.f[i], e = albums.get(k); if (e) e.n++; else albums.set(k, { sec: 'al', h: P.list[P.at[i]], id: k, i: -1, t: P.al[i], a: P.a[i], al: '', len: '', n: 1, k: ctMatch(ctFold(P.al[i]), W) ? 0 : 1 }); }
        }
        const by = (x, y) => x.k - y.k; here.sort(by); away.sort(by); this.pl = pl; this.count = here.length + away.length; this.mine = here.length;
        const out = [], head = (s, n) => out.push({ sec: 'head', t: s, n }), tops = Array.from(albums.values()).filter(a => a.n > 1).sort((x, y) => x.k - y.k || y.n - x.n).slice(0, FD.ALBUMS);
        const putHere = () => { if (here.length) { head('In “' + plman.GetPlaylistName(pl) + '”', ctNum(here.length)); here.forEach(r => out.push(r)); } };
        if (this.near) putHere(); if (tops.length) { head('Albums', ''); tops.forEach(a => out.push(a)); } if (!this.near) putHere();
        if (away.length) { head('Library and other playlists', ctNum(away.length)); away.forEach(r => out.push(r)); }
        const Y = HS.yt.on ? this.yt : null; if (Y) {      // nguoi dung vua hoi YouTube: ket qua cua no len dau
            const y = [{ sec: 'head', t: 'YouTube', logo: true, n: Y.link && Y.rows.length ? ctNum(Y.rows.length) : '', tabs: !Y.link }]; if (Y.state === 'wait') for (let i = 0; i < 4; i++) y.push({ sec: 'wait', n: i }); else if (Y.rows.length) Y.rows.forEach(r => y.push(r));
            else y.push(Y.state === 'error' ? { sec: 'note', t: 'YouTube did not answer', s: 'Check the internet connection, then try again' } : Y.link ? { sec: 'note', t: 'This link has nothing to play', s: 'It may be private or removed' } : { sec: 'note', t: 'No ' + this.ytMode + ' found', s: this.ytMode === 'songs' ? 'Try Videos, or fewer words' : 'Try Songs, or fewer words' }); out.unshift.apply(out, y);
        }
        this.rows = out; this.stack();
        this.sel.clear(); out.forEach((r, i) => { if (kept.has(r.sec + r.id)) this.sel.add(i); }); if (this.cur >= out.length) this.cur = -1; if (this.anchor >= out.length) this.anchor = -1; this.hot = null;
        if (this.near && this.auto) { this.cur = out.findIndex(r => r.sec === 'pl' || (!here.length && r.sec === 'lib')); this.show(); } this.frame(); this.repaint();
    }
    /** Cuon playlist dang mo toi dong dang chon, nhu cua so tim. */
    show() {
        const r = this.rows[this.cur]; if (!this.near || !r || r.sec !== 'pl' || r.id === this.shown) return; this.shown = r.id; clearTimeout(this.showT);
        this.showT = setTimeout(() => { if (this.on && this.host.cur === this.host.playlist && this.valid(r)) this.goTo(r); }, 60);
    }
    goTo(r) { const L = this.host.playlist; L.flush(); L.select([r.i], false); L.anchor = r.i; L.setFocusItem(r.i); L.ensure(L.rowOf(r.i)); }
    stack() { let y = 0; this.rows.forEach(r => { r.y = y; r.hh = r.sec === 'head' ? S(40) : r.sec === 'note' ? S(64) : S(54); y += r.hh; }); this.listH = y; }

    // ---------- YouTube ----------
    /** Dang moi hoi YouTube duoc (nut duoi tieu de). */
    get canAsk() { return this.on && HS.yt.on && typeof YT !== 'undefined' && (!this.yt || this.yt.state === 'error'); }
    get asked() { return this.canAsk && (this.askOn || (!!this.pool && !this.rows.some(r => !fdMute(r)))); }        // Enter se hoi YouTube
    askText() { const l = YT.link(this.query); return this.yt ? 'Try YouTube again' : l ? (l.v ? 'Open this YouTube link' : 'Open this YouTube playlist') : 'Search YouTube'; }
    async ask(mode) {
        if (mode) { this.ytMode = mode; window.SetProperty('HS.YouTube kieu', mode); } if (!HS.yt.on || !this.on) return; const t = ++this.ytSeq, Y = this.yt = { state: 'wait', rows: [], link: !!YT.link(this.query) };
        this.auto = this.askOn = false; this.cur = this.anchor = -1; this.sel.clear(); this.fill(); this.scroll.to(0, true); this.pulse();
        try {
            const got = await YT.find(this.query, this.ytMode); if (t !== this.ytSeq) return; const m = await YT.handles(got); if (t !== this.ytSeq) return;
            Y.rows = got.filter(g => m.has(g.id)).map(g => { const h = m.get(g.id); return { sec: 'yt', h, id: g.id, i: -1, t: g.title, a: g.artist, al: g.album, len: g.secs ? fmtTime(g.secs) : '', k: 0 }; }); Y.state = 'done';
        } catch (e) { if (t !== this.ytSeq) return; console.log('HS YouTube search: ' + e); Y.state = 'error'; }
        this.fill(); if (Y.rows.length && this.cur < 0) { this.cur = 1; this.repaint(); }        // Enter lan nua la nghe bai dau
    }
    /** Cac dong cho sang len roi diu xuong cho toi khi co ket qua. */
    pulse() { HS.animate('fdwait', () => { const on = this.on && !!this.yt && this.yt.state === 'wait'; if (on) this.repaint(); return on; }); }
    opening(r) { return r.sec === 'yt' && !!HS.yt.now && r.key === HS.yt.now.key; }
    ytPlay(r, all) { const l = this.items(all || [r]), k = all ? all.indexOf(r) : 0; this.ytOpen = true; ctPlayItems(l, k); }
    soon(ms) { if (!this.on) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.fill(), ms || 120); }

    // ---------- Ve ----------
    paint(gr) {
        if (!this.on) return; const c = this.card, p = S(20), t = this.top, bg = this.bg = mix(T.raised, T.wash, 0.22), dim = ctDim(bg), off = this.scroll.offset, y0 = c.y + t; if (!this.covers) this.covers = new CoverCache(S(40), S(5), 80, () => { if (this.on) this.repaint(); });
        HS.bg.put(gr, this.x, this.y, this.w, this.h); gr.FillSolidRect(this.x, this.y, this.w, this.h, HS.bg.on ? withAlpha(bg, 120) : bg);
        text(gr, HS.yt.on && typeof YT !== 'undefined' && YT.link(this.query) ? 'YouTube link' : 'Results for “' + this.query + '”', TYPE.section(), T.text, c.x + p, c.y + S(16), c.w - 2 * p - S(36), S(24)); const D = !!this.pool;
        text(gr, this.sel.size > 1 ? this.sel.size + ' selected, drag them into the playlist' : !D ? 'Searching…' : this.near && this.count && !this.mine && this.pl >= 0 && this.pl < plman.PlaylistCount ? 'Not in “' + plman.GetPlaylistName(this.pl) + '”, here is the rest of your library' : this.near && this.count ? 'Enter plays, Up and Down move' : this.count || (this.yt && this.yt.rows.length) ? 'Drag a track to where you want it' : '', TYPE.small(), dim, c.x + p, c.y + S(42), c.w - 2 * p - S(36), S(20));
        const b = this.btn = { x: c.x + c.w - S(46), y: c.y + S(14), w: S(32), h: S(32) }, hx = this.hot && this.hot.z === 'x'; if (hx) circle(gr, b.x, b.y, b.w, RGBA(255, 255, 255, 30)); icon(gr, ICON.clear, 12, hx ? T.text : dim, b.x, b.y, b.w, b.h);
        this.askBox = null; if (this.canAsk) this.paintAsk(gr, dim);
        if (!this.rows.length) { if (D) { text(gr, HS.yt.on ? 'Not in your library' : 'Nothing found', TYPE.bodyBold(), T.text, c.x + p, y0 + S(28), c.w - 2 * p, S(24), DT.C); text(gr, HS.yt.on ? 'Press Enter to look on YouTube' : 'Try fewer words. Accents are optional.', TYPE.small(), dim, c.x + p, y0 + S(54), c.w - 2 * p, S(20), DT.C); } return; }
        const yb = y0 + this.viewH; gr.PushClip(c.x, y0, c.w, this.viewH); for (let i = this.first(off); i < this.rows.length; i++) { const r = this.rows[i], y = y0 + r.y - off; if (y >= yb) break; this.paintRow(gr, r, i, y); } gr.PopClip();
        this.scroll.paint(gr);
    }
    /** Nut hoi YouTube: ngay duoi tieu de, khong cuon theo ket qua. */
    paintAsk(gr, dim) {
        const c = this.card, b = this.askBox = { x: c.x + S(12), y: c.y + S(72), w: c.w - S(24), h: S(46) }, on = this.asked, hot = !!this.hot && this.hot.z === 'ask', m = 1.75, mx = c.x + S(20) + Math.round((S(40) - S(HS.yt.MARK) * 1.75) / 2), tx = c.x + S(72);
        roundRect(gr, b.x, b.y, b.w, b.h, S(10), RGBA(255, 255, 255, on ? 33 : hot ? 28 : 15)); HS.yt.logo(gr, mx, b.y, b.h, m);
        const ew = on ? Math.ceil(gr.CalcTextWidth('Enter', TYPE.small())) + S(4) : 0; text(gr, this.askText(), TYPE.name(), T.text, tx, b.y, b.x + b.w - S(14) - ew - tx, b.h); if (ew) text(gr, 'Enter', TYPE.small(), dim, b.x + b.w - S(14) - ew, b.y, ew, b.h, DT.R);
    }
    /** Hai the Songs / Videos, nam ben phai dong tieu de YouTube. */
    tabs(y) {
        const c = this.card, f = TYPE.smallBold(), g = this.mGr || (this.mGr = GX.CreateImage(1, 1).GetGraphics()); let x = c.x + c.w - S(20);
        return [['videos', 'Videos'], ['songs', 'Songs']].map(q => { const w = Math.ceil(g.CalcTextWidth(q[1], f)) + S(20); x -= w; return { m: q[0], t: q[1], x, y: y + S(11), w, h: S(26) }; });
    }
    first(v) { let lo = 0, hi = this.rows.length - 1, out = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (this.rows[m].y <= v) { out = m; lo = m + 1; } else hi = m - 1; } return out; }
    paintRow(gr, r, i, y) {
        const c = this.card, p = S(20), g = TYPE.small(), on = this.sel.has(i) || i === this.cur, dim = ctDim(on ? mix(this.bg, RGB(255, 255, 255), 0.13) : this.bg);
        if (r.tabs) this.tabs(y).forEach(b => { const me = b.m === this.ytMode, h = !!this.hot && this.hot.z === b.m; if (me) roundRect(gr, b.x, b.y, b.w, b.h, S(13), RGBA(255, 255, 255, 30)); text(gr, b.t, TYPE.smallBold(), me || h ? T.text : dim, b.x, b.y, b.w, b.h, DT.C); });
        if (r.sec === 'wait') { const v = RGBA(255, 255, 255, Math.round(15 + 9 * Math.sin(HS.clock() / 260 - r.n * 0.7))), d = S(40), tx = c.x + p + d + S(12), rw = c.w - 2 * p - d - S(12); roundRect(gr, c.x + p, y + S(7), d, d, S(5), v); roundRect(gr, tx, y + S(12), Math.round(rw * [0.62, 0.48, 0.7, 0.4][r.n]), S(11), S(5), v); roundRect(gr, tx, y + S(32), Math.round(rw * [0.36, 0.42, 0.3, 0.5][r.n]), S(9), S(4), v); return; }
        if (r.sec === 'note') { text(gr, r.t, TYPE.name(), T.text, c.x + p, y + S(6), c.w - 2 * p, S(22)); text(gr, r.s, g, dim, c.x + p, y + S(28), c.w - 2 * p, S(18)); return; }
        if (r.sec === 'head') { const n = r.n ? Math.ceil(gr.CalcTextWidth(r.n, g)) + S(8) : 0; const lx = r.logo ? S(28) : 0; if (lx) HS.yt.logo(gr, c.x + p, y + S(12), S(24), 1.3); text(gr, r.t, TYPE.smallBold(), lx ? T.text : dim, c.x + p + lx, y + S(12), c.w - 2 * p - n - lx, S(24)); if (n) text(gr, r.n, g, dim, c.x + c.w - p - n, y + S(12), n, S(24), DT.R); return; }
        const z = this.hot && this.hot.i === i ? this.hot.z : '', d = S(40), cy = y + ((r.hh - d) >> 1), tx = c.x + p + d + S(12), H = fb.IsPlaying && HS.now.handle && r.sec !== 'al' && r.h.Compare(HS.now.handle);
        if (on || z) roundRect(gr, c.x + S(12), y + 1, c.w - S(26), r.hh - 2, S(8), RGBA(255, 255, 255, on ? 33 : 15));
        if (r.key === undefined) { r.key = HS.artKey(r.h); if (r.len === null) r.len = TF.length.EvalWithMetadb(r.h); }
        const im = this.covers.get(r.key, r.h); if (im) gr.DrawImage(im, c.x + p, cy, d, d, 0, 0, im.Width, im.Height); else HS.drawNoCover(gr, c.x + p, cy, d, S(5));
        const wait = this.opening(r); if (wait) { roundRect(gr, c.x + p, cy, d, d, S(5), RGBA(0, 0, 0, 150)); if (z === 'art') icon(gr, ICON.clear, 12, T.text, c.x + p, cy, d, d); else HS.yt.ring(gr, c.x + p, cy, d, d); }
        else if (z) { roundRect(gr, c.x + p, cy, d, d, S(5), RGBA(0, 0, 0, 130)); icon(gr, ICON.play, 14, z === 'art' ? T.accent : T.text, c.x + p, cy, d, d); }
        const rw = S(48), rx = c.x + c.w - p - rw, tw = rx - tx - S(8), sub = r.sec === 'al' ? [r.a, HS.tracks(r.n)] : [r.a, r.sec === 'yt' && r.al === r.t ? '' : r.al];
        text(gr, r.t, TYPE.name(), H ? ctAccentOn(this.bg) : T.text, tx, y + S(6), tw, S(22)); text(gr, wait ? HS.yt.left() : sub.filter(s => s).join(', '), g, wait ? ctAccentOn(this.bg) : dim, tx, y + S(28), tw, S(18));
        if (z && r.sec !== 'al') { const b = this.addBox(y, r.hh); if (z === 'add') circle(gr, b.x, b.y, b.w, T.text); icon(gr, ICON.add, 13, z === 'add' ? T.rail : T.text, b.x, b.y, b.w, b.h); } else text(gr, r.len, g, dim, rx, y, rw, r.hh, DT.R);
    }
    addBox(y, h) { const d = S(30), c = this.card; return { x: c.x + c.w - S(18) - d, y: y + ((h - d) >> 1), w: d, h: d }; }

    // ---------- Chuot ----------
    at(x, y) {
        const c = this.card; if (!this.on || !c) return null; if (inBox(this.btn, x, y)) return { i: -1, z: 'x' }; if (this.canAsk && this.askBox && inBox(this.askBox, x, y)) return { i: -1, z: 'ask' }; const y0 = c.y + this.top; if (!this.rows.length || y < y0 || y >= y0 + this.viewH || x < c.x + S(12) || x >= c.x + c.w - S(12) || (this.scroll.max > 0 && inBox(this.scroll.box, x, y))) return null;
        const v = y - y0 + this.scroll.offset, i = this.first(v), r = this.rows[i]; if (r.tabs) { const b = this.tabs(y0 + r.y - this.scroll.offset).find(q => inBox(q, x, y)); if (b) return { i: -1, z: b.m }; } if (fdMute(r) || v >= r.y + r.hh) return null; return { i, z: x < c.x + S(64) ? 'art' : r.sec !== 'al' && x >= c.x + c.w - S(54) ? 'add' : 'row' };
    }
    grab(x, y) { return y - this.y < S(48) && !this.at(x, y); }
    move(x, y, mask) {
        const p = this.held; if (p && !(mask & 1)) this.held = null; else if (p && Math.abs(x - p.x) + Math.abs(y - p.y) > S(6)) { this.held = this.press = null; this.dragOut(p.i); return; }
        if (this.scroll.move(x, y)) { if (this.hot) { this.hot = null; this.repaint(); } window.SetCursor(32512); return; }
        const h = this.at(x, y); window.SetCursor(h && h.z !== 'row' ? 32649 : 32512); HS.tip(!h ? '' : h.z === 'x' ? 'Close search' : h.z === 'art' ? (this.opening(this.rows[h.i]) ? 'Cancel' : 'Play now') : h.z === 'add' ? 'Add to queue' : '');
        if ((h ? h.i + h.z : '') !== (this.hot ? this.hot.i + this.hot.z : '')) { this.hot = h; this.repaint(); }
    }
    leave() { this.scroll.move(-1, -1); this.hot = null; HS.tip(''); window.SetCursor(32512); this.repaint(); }
    down(x, y, mask) {
        HS.tip(''); this.press = this.held = null; if (this.scroll.down(x, y)) return; const h = this.press = this.at(x, y); if (!h || h.i < 0 || h.z === 'add') return; this.held = { x, y, i: h.i };
        if (h.z === 'row') { h.keep = this.sel.has(h.i) && !(mask & 12); if (!h.keep) this.pick(h.i, mask); }
    }
    up(x, y) {
        if (this.scroll.up()) return; const p = this.press, h = this.at(x, y); this.press = this.held = null; if (!p || !h || p.i !== h.i || p.z !== h.z) return; const r = this.rows[p.i];
        if (p.z === 'x') this.close(); else if (p.z === 'ask') this.ask(); else if (p.z === 'songs' || p.z === 'videos') { if (p.z !== this.ytMode) this.ask(p.z); } else if (p.z === 'art') { if (this.opening(r)) YT.stop(); else this.play(p.i); } else if (p.z === 'add') this.queue([r]); else { if (p.keep) this.pick(p.i, 0); if (this.sel.size === 1) this.reveal(r); }
    }
    dbl(x, y, mask) { const h = this.at(x, y); this.press = this.held = null; if (!h) return; if (h.z === 'row' && !(mask & 12)) { clearTimeout(this.peekT); this.play(h.i); } else if (h.z === 'add') this.down(x, y, mask); }
    /** Chon nhu trong playlist: Ctrl them bot, Shift ca doan. */
    pick(i, mask) {
        if (mask & 4 && this.anchor >= 0) { if (!(mask & 8)) this.sel.clear(); for (let k = Math.min(i, this.anchor); k <= Math.max(i, this.anchor); k++) if (!fdMute(this.rows[k])) this.sel.add(k); }
        else if (mask & 8) { if (this.sel.has(i)) this.sel.delete(i); else this.sel.add(i); this.anchor = i; } else { this.sel.clear(); this.sel.add(i); this.anchor = i; }
        this.cur = i; this.auto = this.askOn = false; this.repaint();
    }
    /** Bam mot bai: xem thong tin o cot phai; bai cua playlist dang mo thi cuon playlist toi do. Bam album thi mo album. */
    reveal(r) {
        if (r.sec === 'al') { HS.go('album', { album: ctAlbumOf(r.h, this.host.playlist.d.list || fb.CreateHandleList()) }); return; }
        if (r.sec === 'pl' && this.host.cur === this.host.playlist && this.valid(r)) this.goTo(r);
        clearTimeout(this.peekT); this.peekT = setTimeout(() => HS.peek(r.h), 200);
    }
    valid(r) { const l = plman.ActivePlaylist === this.pl ? plman.GetPlaylistItems(this.pl) : null; return !!l && r.i < l.Count && l[r.i].Compare(r.h); }
    items(rows) { const out = fb.CreateHandleList(); rows.forEach(r => { if (r.sec === 'al') { const l = ctAlbumOf(r.h, out).items; for (let i = 0; i < l.Count; i++) out.Add(l[i]); } else out.Add(r.h); }); return out; }
    /** Bai trong playlist: phat tai cho. Noi khac: phat ca danh sach ket qua, bat dau tu bai nay. */
    play(i) {
        const r = this.rows[i]; if (!r || fdMute(r)) return; if (r.sec === 'yt') { if (!this.opening(r)) this.ytPlay(r, this.yt && this.yt.link ? this.yt.rows : null); return; } if (r.sec === 'al') { ctPlayItems(this.items([r]), 0); return; }
        if (r.sec === 'pl') { if (!this.valid(r)) this.fill(); else if (HS.yt.has && typeof YT !== 'undefined') YT.playRow(this.pl, r.i); else plman.ExecutePlaylistDefaultAction(this.pl, r.i); return; }
        const all = this.rows.filter(q => q.sec === 'lib'), k = all.indexOf(r), from = Math.max(0, k - 250); ctPlayItems(this.items(all.slice(from, from + 500)), k - from);
    }
    queue(rows) { if (HS.yt.now) YT.queued(this.items(rows)); rows.forEach(r => { if (r.sec === 'pl' && this.valid(r)) plman.AddPlaylistItemToPlaybackQueue(this.pl, r.i); else { const l = this.items([r]); for (let i = 0; i < l.Count; i++) plman.AddItemToPlaybackQueue(l[i]); } }); HS.say(rows.length === 1 ? 'Added “' + rows[0].t + '” to the queue' : 'Added ' + rows.length + ' to the queue'); }
    /** Cac dong dang chon cung phan voi dong i. */
    group(i) { const s = this.rows[i].sec; return this.sel.has(i) ? Array.from(this.sel).sort((a, b) => a - b).map(k => this.rows[k]).filter(r => r.sec === s) : [this.rows[i]]; }
    /** Keo ra playlist: bai o noi khac thi chen vao cho tha, bai cua chinh playlist nay thi doi cho (khong nhan doi). */
    dragOut(i) {
        const rows = this.group(i), H = this.host; clearTimeout(this.peekT); if (H.cur !== H.playlist) HS.go('playlist'); H.playlist.flush();
        const own = rows[0].sec === 'pl' && rows.every(r => this.valid(r)); if (own) H.playlist.select(rows.map(r => r.i), false);
        this.dragging = true; try { HS.startDrag(this.items(rows), rows.length === 1 ? rows[0].t : HS.tracks(rows.length), own ? this.pl : -1, own ? rows.map(r => r.i) : null); } finally { this.dragging = false; this.hot = null; this.soon(400); }
    }
    /** Go cac bai nay khoi playlist dang mo sau khi da chep sang noi khac (ctSend). */
    cut(rows) {
        const L = this.host.playlist, pl = this.pl, ok = () => { const l = plman.ActivePlaylist === pl && ctAllows(pl, 'RemoveItems') ? plman.GetPlaylistItems(pl) : null; return !!l && rows.every(r => r.i < l.Count && l[r.i].Compare(r.h)); };
        return { ok, run: to => { L.flush(); if (L.d.pl !== pl) return; L.select(rows.map(r => r.i), false); L.remove(ctMoved(rows.length, L.d.name, to)); } };
    }
    wheel(step) { this.scroll.by(-step * S(54) * 3); }
    rightUp(x, y) {
        const h = this.at(x, y); if (!h || h.i < 0) return; if (!this.sel.has(h.i)) this.pick(h.i, 0); const r = this.rows[h.i], rows = this.group(h.i), items = this.items(rows), pl = plman.ActivePlaylist, own = [['Play', () => this.play(this.rows.indexOf(r)), true, 'Enter'], ['Add to queue', () => this.queue(rows)]];
        if (r.sec === 'pl') own.push(['Play next from here', () => { if (this.valid(r)) HS.queueFrom(plman.GetPlaylistItems(this.pl), r.i, this.pl); }], ['Show in playlist', () => { if (this.host.cur !== this.host.playlist) HS.go('playlist'); this.reveal(r); }]);
        else if (pl >= 0) own.push(['Add to end of “' + plman.GetPlaylistName(pl) + '”', () => { if (plman.ActivePlaylist !== pl) return; plman.UndoBackup(pl); plman.InsertPlaylistItems(pl, plman.PlaylistItemCount(pl), items, false); HS.noteItems(pl, 'Added ' + HS.tracks(items.Count) + ' to “' + plman.GetPlaylistName(pl) + '”'); }, ctAllows(pl, 'AddItems')]);
        const mine = r.sec === 'pl'; own.push(...ctSendMenu(items, mine ? this.pl : -1, mine && ctAllows(this.pl, 'RemoveItems') && !ctAuto(this.pl) ? this.cut(rows) : null));
        if (r.sec === 'yt') { const Y = this.yt; if (Y && Y.rows.length > 1) own.splice(1, 0, ['Play all from here', () => this.ytPlay(r, Y.rows)]); } else own.push(['Go to album', () => HS.go('album', { album: ctAlbumOf(r.h, items) })]); ctMenu(x, y, own, items, m => m.InitContext(items));
    }
    // ---------- Ban phim: mui ten tu o tim chay vao day ----------
    keyDown(vk) {
        if (!this.on) return; if (vk === 0x1B) { this.close(); return; } if (vk === 0x0D) { if (this.asked) this.ask(); else if (this.cur >= 0) this.play(this.cur); return; }
        const d = vk === 0x28 ? 1 : vk === 0x26 ? -1 : 0; if (!d) return; if (this.askOn && d < 0) return; let i = this.askOn ? 0 : this.cur + d; while (this.rows[i] && fdMute(this.rows[i])) i += d; const r = this.rows[i]; if (!r) { if (d < 0 && this.canAsk) { this.askOn = true; this.auto = false; this.cur = -1; this.sel.clear(); this.scroll.to(0); this.repaint(); } return; } this.pick(i, 0); this.show();
        const v = this.scroll.target, view = this.scroll.view; if (r.y < v) this.scroll.to(i < 2 ? 0 : r.y); else if (r.y + r.hh > v + view - S(6)) this.scroll.to(r.y + r.hh - view + S(12));
    }
    event(name, a) {
        if (name === 'findkey') { this.keyDown(a); return; }
        if (name === 'ytstep') { if (!HS.yt.now) this.ytOpen = false; if (this.on) this.repaint(); return; }
        if (name === 'ytset') { this.yt = null; this.ytSeq++; if (this.on) this.fill(); return; }
        if (name === 'library') { this.renew(); this.soon(1000); } else if (name === 'playlists') { this.renew(); this.soon(400); }
        else if (name === 'playlist_items') { if (a >= plman.PlaylistCount || plman.GetPlaylistName(a) === CT.PL_NAME) return; this.renew(); this.soon(150); } else if (name === 'playlist_switch' || name === 'metadb') this.soon(name === 'metadb' ? 800 : 60);
        else if (name === 'cover') { if (this.covers) this.covers.drop(a); if (this.on) this.repaint(); } else if (this.on && (name === 'now' || name === 'tint' || name === 'track' || name === 'state')) this.repaint();
    }
}
