'use strict';
// Hiep Streaming - trang Stats: bai, nghe si, album nghe nhieu. Nap sau content.js.
/**
 * Nhat ky nghe: moi luot nghe la mot dong trong hiep-streaming\plays\<nam-thang>.txt (gio, so giay, nghe si, album, ten bai, duong dan).
 * Chi panel noi dung ghi. foobar2000 quyet dinh the nao la mot luot (nghe du 1 phut, hoac het bai ngan). Khong ghi gi vao file nhac.
 * Khong dung %play_count%: ban 64-bit khong kem thanh phan dem luot nghe nen truong do luon trong.
 */
HS.plays = {
    DIR: (fb.ProfilePath || '') + 'hiep-streaming\\plays\\', month: '', text: null, ready: false,
    two(n) { return (n < 10 ? '0' : '') + n; },
    id(d) { return d.getFullYear() + '-' + this.two(d.getMonth() + 1); },
    file(m) { return this.DIR + m + '.txt'; },
    /** File co ma doc ra rong la file hong: nem loi, khong bao gio ghi de len. */
    read(m) {
        const f = this.file(m), b = f + '.bak', get = p => (utils.FileExists(p) ? utils.ReadTextFile(p, 65001).replace(/^\uFEFF/, '') : null), s = get(f);
        if (s) return s; const k = get(b); if (k) return k; if (s === '' && utils.GetFileSize(f) > 3) throw new Error('cannot read ' + f); return '';
    },
    add(h, when) {
        try {
            const d = when || new Date(), m = this.id(d), tidy = s => String(s).replace(/[\t\r\n]+/g, ' ');
            if (!this.ready) { if (!utils.IsDirectory(this.DIR)) utils.CreateFolder(this.DIR); this.ready = true; }
            if (m !== this.month || this.text === null) { this.month = m; this.text = null; this.text = this.read(m); if (this.text) utils.WriteTextFile(this.file(m) + '.bak', this.text, false); }      // ban du phong cua lan mo truoc
            const line = [m + '-' + this.two(d.getDate()) + ' ' + this.two(d.getHours()) + ':' + this.two(d.getMinutes()), Math.round(h.Length > 0 ? h.Length : 0), TF.artist.EvalWithMetadb(h), TF.album.EvalWithMetadb(h), TF.title.EvalWithMetadb(h), h.RawPath + '|' + h.SubSong].map(tidy).join('\t') + '\r\n';
            if (utils.WriteTextFile(this.file(m), this.text + line, false) === false) throw new Error('cannot write ' + m);
            this.text += line;
        } catch (e) { this.text = null; console.log('HS plays: ' + e); }
    },
    /** Moi luot nghe da ghi, cu truoc: [{ at, sec, artist, album, title, file }]. */
    rows() {
        const out = []; let l = []; try { l = utils.Glob(this.DIR + '*.txt').map(f => /([\d-]+)\.txt$/i.exec(String(f))).filter(m => m).map(m => m[1]).sort(); } catch (e) { console.log('HS plays: ' + e); }
        l.forEach(m => { let s = ''; try { s = this.read(m); } catch (e) { console.log('HS plays: ' + e); } s.split('\n').forEach(q => {
            const c = q.replace(/\r$/, '').split('\t'), t = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(c[0]); if (!t || c.length < 5) return;
            out.push({ at: new Date(+t[1], t[2] - 1, +t[3], +t[4], +t[5]), sec: +c[1] || 0, artist: c[2], album: c[3], title: c[4], file: String(c[5] || '').replace(/^file:\/\//i, '').toLowerCase() });
        }); });
        return out;
    }
};
function on_item_played(h) { HS.plays.add(h); HS.host.emit('played'); }

const ST = HS.sized({
    RANGES: [['week', '7 days'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time']], KEEP: 50,
    MONTHS: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    id: fb.TitleFormat('%path%|%subsong%'), by: fb.TitleFormat('[%album artist%]')
}, () => ({ GAP: S(20), CARD: S(136), CHART: S(150) }));
function stPlays(n) { return ctNum(n) + (n === 1 ? ' play' : ' plays'); }
function stTime(sec) { const m = Math.round(sec / 60), h = Math.round(sec / 3600); return m < 90 ? m + (m === 1 ? ' minute' : ' minutes') : 'about ' + ctNum(h) + ' hours'; }

/** Doc nhat ky, tim lai file cua tung bai (theo duong dan; file da doi cho thi theo nghe si + ten bai), cong thanh bang xep hang cho tung khoang thoi gian. Chia nhip nhu CtAlbumIndex. */
class StatsData {
    constructor(onDone) { this.onDone = onDone; this.by = null; this.busy = false; this.dirty = true; this.ticket = 0; this.since = null; }
    ensure() { if (!this.busy && (this.dirty || !this.by)) this.build(); }
    build() {
        const ticket = ++this.ticket, rows = HS.plays.rows(), base = new Set(), byFile = new Map(), bySong = new Map(), song = r => r.artist + '\n' + r.title; this.busy = true; this.dirty = false;
        rows.forEach(r => { byFile.set(r.file, null); bySong.set(song(r), null); base.add(r.artist); });
        const list = rows.length ? fb.GetLibraryItems() : fb.CreateHandleList(); if (rows.length) for (let p = 0; p < plman.PlaylistCount; p++) list.AddRange(plman.GetPlaylistItems(p));      // bai ngoai thu vien
        const n = list.Count; let pos = 0;
        const step = () => {
            if (ticket !== this.ticket) return;
            try {
                const end = Math.min(pos + CT.CHUNK, n);
                if (pos < end) {
                    const part = ctSlice(list, pos, end), id = ST.id.EvalWithMetadbs(part), ar = TF.artist.EvalWithMetadbs(part), ti = TF.title.EvalWithMetadbs(part);
                    for (let i = 0; i < id.length; i++) { const f = id[i].toLowerCase(), k = ar[i] + '\n' + ti[i]; if (ar[i]) base.add(ar[i]); if (byFile.get(f) === null) byFile.set(f, part[i]); if (bySong.get(k) === null) bySong.set(k, part[i]); }
                    pos = end;
                }
                if (pos < n) { setTimeout(step, 1); return; }
                rows.forEach(r => { r.h = byFile.get(r.file) || bySong.get(song(r)); }); this.finish(rows, base);
            } catch (e) { console.log('HS stats: ' + e); this.by = this.by || {}; }
            this.busy = false; this.onDone();
        };
        setTimeout(step, 1);
    }
    finish(rows, base) {
        const memo = new Map(), fold = s => { let v = memo.get(s); if (v === undefined) memo.set(s, v = ctFold(s).trim()); return v; }, solo = new Set(), info = new Map(); base.forEach(a => solo.add(fold(a)));
        rows.forEach(r => {
            r.n = 1; r.song = fold(r.artist) + '\n' + fold(r.title); if (!r.h) { r.by = ''; r.year = 0; return; }
            let q = info.get(r.file); if (!q) info.set(r.file, q = { by: ST.by.EvalWithMetadb(r.h), year: parseInt(CT_TF.year.EvalWithMetadb(r.h), 10) || 0 }); r.by = q.by; r.year = q.year;
        });
        const now = new Date(), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate(), all = rows;
        const cut = from => rows.filter(r => r.at >= from), week = new Date(Y, M, D - 6), sum = (from, bars, at) => { const l = cut(from); l.forEach(r => { const b = bars[at(r.at)]; if (b) b.n++; }); return this.rank(l, bars, fold, solo); };
        const day = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - week) / 864e5), dec = new Map(); let lo = 1e9, hi = 0;
        all.forEach(e => { if (e.year < 1900 || e.year > Y + 1) return; const d = Math.floor(e.year / 10) * 10; dec.set(d, (dec.get(d) || 0) + e.n); lo = Math.min(lo, d); hi = Math.max(hi, d); });
        const ages = []; for (let d = lo; d <= hi; d += 10) ages.push({ s: d + 's', n: dec.get(d) || 0, tip: 'music from the ' + d + 's' });
        const date = d => ST.MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(), last = new Date(Y, M + 1, 0).getDate();
        this.since = rows.length ? rows[0].at : null;
        this.by = {
            week: sum(week, Array.from({ length: 7 }, (_, i) => { const d = new Date(Y, M, D - 6 + i); return { s: ST.DAYS[d.getDay()], n: 0, tip: 'on ' + date(d) }; }), day),
            month: sum(new Date(Y, M, 1), Array.from({ length: last }, (_, i) => ({ s: i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : '', n: 0, tip: 'on ' + date(new Date(Y, M, i + 1)) })), d => d.getDate() - 1),
            year: sum(new Date(Y, 0, 1), ST.MONTHS.map(m => ({ s: m.slice(0, 3), n: 0, tip: 'in ' + m })), d => d.getMonth()), all: this.rank(all, ages, fold, solo)
        };
        this.by.week.from = week; this.by.month.from = new Date(Y, M, 1); this.by.year.from = new Date(Y, 0, 1);
        this.day = HS.plays.id(now) + '-' + D;
    }
    rank(list, bars, fold, solo) {
        const songs = new Map(), people = new Map(), albums = new Map(); let plays = 0, sec = 0;
        const put = (map, k, e, name, sub) => { let o = map.get(k); if (!o) map.set(k, o = { key: k, name, sub, n: 0, top: 0, h: null, al: new Map() }); o.n += e.n; if (e.h && map === people && o.al.size < CT.LEADS && !o.al.has(e.album)) o.al.set(e.album, e.h); if (e.h && e.n > o.top) { o.top = e.n; o.h = e.h; } };
        list.forEach(e => {
            plays += e.n; sec += e.n * e.sec; put(songs, e.song, e, e.title, e.artist);
            // Ten ghep "A & B" tinh cho tung nguoi, tru ten ban nhac (khong ai trong do co bai rieng), nhu trang Artists
            if (e.artist) { const p = ctParts(e.artist), split = p.length > 1 && p.some(q => solo.has(q.key)); (split ? p : [{ key: fold(e.artist), name: e.artist }]).forEach(q => put(people, q.key, e, q.name, '')); }
            if (e.album) { const who = e.by || e.artist; put(albums, fold(e.album) + '\n' + fold(who), e, e.album, who); }
        });
        const top = (map, n) => Array.from(map.values()).sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : 1)).slice(0, n).map(o => { o.art = o.h ? HS.artKey(o.h) : ''; o.from = [o.h]; o.arts = [o.art];
            // Nghe si: bai nghe nhieu nhat khong co bia thi lay bia album khac cua nguoi do, nen khoa gan them ten
            if (map === people && o.h) { o.al.forEach(h => { const k = HS.artKey(h); if (o.arts.indexOf(k) < 0) { o.arts.push(k); o.from.push(h); } }); o.art += '\n' + o.key; } o.al = null; return o; });
        return { plays, sec, nSongs: songs.size, nPeople: people.size, songs: top(songs, ST.KEEP), people: top(people, 12), albums: top(albums, 12), bars, most: bars.reduce((m, b) => Math.max(m, b.n), 0) };
    }
}

class CtStats extends CtView {
    constructor(host) {
        super(host); this.range = window.GetProperty('HS.Khoang thong ke', 'all'); if (!ST.RANGES.some(r => r[0] === this.range)) this.range = 'all';
        this.data = new StatsData(() => { this.zone = this.press = null; this.layout(); this.rehover(true); this.repaint(); });
        this.items = []; this.heads = []; this.pills = []; this.headH = 0; this.end = 0; this.big = this.round = this.sq = null; this.nowSong = ''; this.timer = 0; this.sizeTimer = 0; this.measure();
    }
    measure() { this.pillW = ST.RANGES.map(r => ctTextWidth(r[1], TYPE.smallBold()) + S(28)); }
    rescale(f) { super.rescale(f); this.measure(); this.zone = this.press = null; this.big = this.round = this.sq = null; }
    get d() { return this.data.by && this.data.by[this.range] ? this.data.by[this.range] : null; }
    show() {
        const now = new Date(); if (this.data.day && this.data.day !== HS.plays.id(now) + '-' + now.getDate()) this.data.dirty = true;      // qua ngay moi
        this.mark(); this.data.ensure(); this.layout();
    }
    /** Sang trang khac: bo bia lon, giu bang so (nho). */
    free() { clearTimeout(this.sizeTimer); this.sizeTimer = 0; this.big = this.round = this.sq = null; }
    mark() { this.nowSong = HS.now.handle ? ctFold(HS.now.artist).trim() + '\n' + ctFold(HS.now.title).trim() : ''; }

    // ---------- Bo cuc (toa do tinh tu dau trang) ----------
    layout() {
        const W = this.w - 2 * CT.M, M = CT.M, total = this.pillW.reduce((s, w) => s + w + S(8), -S(8)), own = W < total + S(420), d = this.d; let px = own ? M : this.w - M - total, py = own ? S(126) : S(88);
        this.pills = this.pillW.map((w, i) => { if (own && px > M && px + w > this.w - M) { px = M; py += S(40); } const b = { t: 'pill', i, x: px, y: py, w, h: S(32) }; px += w + S(8); return b; });
        this.sumW = own ? W : W - total - S(16); this.headH = py + S(32) + S(24); this.items = this.pills.slice(); this.heads = []; this.bars = null; this.btn = null;
        if (this.w <= 0) return; if (!d || !d.plays) { this.setScroll(0); return; }
        let y = this.headH; const add = (t, i, x, w, h) => { const b = { t, i, x, y, w, h }; this.items.push(b); return b; }, title = s => { this.heads.push({ s, y }); y += S(44); };
        const cs = W >= S(560) ? S(200) : S(120); this.feature = { x: M, y, w: W, cov: cs }; this.items.push({ t: 'top', i: 0, x: M, y, w: cs, h: cs });
        const tx = M + cs + S(24), save = 'Save as playlist', pw = ctTextWidth('Play top songs', TYPE.bodyBold()) + S(56), sw = ctTextWidth(save, TYPE.bodyBold()) + S(36), by = y + cs - S(40);
        if (this.songs().length) { this.items.push({ t: 'play', i: 0, x: tx, y: by, w: pw, h: S(40) }); if (tx + pw + S(10) + sw <= this.w - M) this.items.push({ t: 'save', i: 0, x: tx + pw + S(10), y: by, w: sw, h: S(40) }); }
        y += cs + S(36);
        const rest = d.songs.slice(1, 11).length;
        if (rest) {
            title('Top songs'); const two = W >= S(720), cw = two ? Math.floor((W - ST.GAP) / 2) : W, per = two ? Math.ceil(rest / 2) : rest, y0 = y;
            for (let i = 0; i < rest; i++) { y = y0 + (i % per) * CT.ROW; add('song', i + 1, M + Math.floor(i / per) * (cw + ST.GAP), cw, CT.ROW); } y = y0 + per * CT.ROW + S(32);
        }
        const cols = Math.max(2, Math.floor((W + ST.GAP) / (ST.CARD + ST.GAP))), pitch = (W + ST.GAP) / cols, cell = Math.max(S(40), Math.floor(pitch - ST.GAP)); this.cell = cell; this.cov = cs;
        const row = (name, t, list) => { if (!list.length) return; const n = Math.min(list.length, cols < 4 ? cols * 2 : cols); title(name); const y0 = y, ch = cell + S(54); for (let i = 0; i < n; i++) { y = y0 + Math.floor(i / cols) * (ch + S(16)); add(t, i, M + Math.round((i % cols) * pitch), cell, ch); } y += ch + S(32); };
        row('Top artists', 'artist', d.people); row('Top albums', 'album', d.albums);
        if (d.most) { title(this.range === 'all' ? 'Plays by release decade' : this.range === 'year' ? 'Plays by month' : 'Plays by day'); const n = d.bars.length, p = W / n; this.bars = { x: M, y, p, h: ST.CHART }; for (let i = 0; i < n; i++) add('bar', i, M + Math.floor(i * p), Math.floor((i + 1) * p) - Math.floor(i * p), ST.CHART); y += ST.CHART + S(32); }
        this.end = y; this.setScroll(y);
        if (!this.big) this.makeCovers(); else if (this.big.size !== cs || this.round.size !== cell) { clearTimeout(this.sizeTimer); this.sizeTimer = setTimeout(() => { this.sizeTimer = 0; if (this.shown) { this.makeCovers(); this.repaint(); } }, 200); }
    }
    makeCovers() { const f = () => this.repaint(); if (!this.big) { this.big = new CoverCache(this.cov, S(10), 4, f); this.round = new CoverCache(this.cell, Math.floor(this.cell / 2), 40, f); this.sq = new CoverCache(this.cell, S(8), 40, f); return; } this.big.resize(this.cov, S(10)); this.round.resize(this.cell, Math.floor(this.cell / 2)); this.sq.resize(this.cell, S(8)); }
    /** Cac bai con tim thay file, theo thu tu bang xep hang. */
    songs() { const d = this.d; return d ? d.songs.filter(o => o.h) : []; }
    list() { const l = fb.CreateHandleList(); this.songs().forEach(o => l.Add(o.h)); return l; }
    entry(z) { const d = this.d; return !d || !z ? null : z.t === 'top' ? d.songs[0] : z.t === 'song' ? d.songs[z.i] : z.t === 'artist' ? d.people[z.i] : z.t === 'album' ? d.albums[z.i] : null; }

    // ---------- Ve ----------
    paint(gr) {
        const off = this.scroll.offset, top = this.y - off, d = this.d, x = this.x + CT.M, W = this.w - 2 * CT.M, z = this.zone, is = b => !!z && z.t === b.t && z.i === b.i;
        ctGlow(gr, this.x, top, this.w, this.headH + (d && d.plays ? this.feature.cov : 0)); const dim = ctDim(mix(T.base, T.wash, 0.4)), low = ctDim(T.base);
        if (off < this.headH) {
            text(gr, 'Your listening', TYPE.hero(), T.text, x, top + S(26), W, S(60)); text(gr, this.summary(d), TYPE.meta(), dim, x, top + S(88), this.sumW, S(32));
            this.pills.forEach((b, i) => { const on = ST.RANGES[i][0] === this.range; roundRect(gr, this.x + b.x, top + b.y, b.w, b.h, Math.floor(b.h / 2), on ? T.text : RGBA(255, 255, 255, is(b) ? 48 : 26)); text(gr, ST.RANGES[i][1], TYPE.smallBold(), on ? T.rail : T.text, this.x + b.x, top + b.y, b.w, b.h, DT.C); });
        }
        if (!d || !d.plays) {
            const box = { x: this.x, y: this.y + this.headH, w: this.w, h: Math.max(1, this.h - this.headH) };
            if (!d) ctEmpty(gr, box, ICON.chart, 'Adding up your plays', 'This takes a moment the first time.', null, false);
            else ctEmpty(gr, box, ICON.chart, this.range === 'all' ? 'No plays yet' : 'No plays in this period yet', 'Play some music and it shows up here. A song counts once you hear a minute of it, or all of a shorter one.', null, false);
            return;
        }
        const may = !this.scroll.dragging && Math.abs(this.scroll.target - this.scroll.pos) < this.h / 2, see = b => top + b.y < this.y + this.h && top + b.y + b.h > this.y;
        this.heads.forEach(q => { if (see({ y: q.y, h: S(32) })) text(gr, q.s, TYPE.title(), T.text, x, top + q.y, W, S(32)); });
        this.items.forEach(b => {
            if (b.t === 'pill' || !see(b)) return; const hot = is(b), bx = this.x + b.x, by = top + b.y;
            if (b.t === 'top') this.paintTop(gr, d, b, bx, by, W, dim, may, hot);
            else if (b.t === 'play') { roundRect(gr, bx, by, b.w, b.h, Math.floor(b.h / 2), hot ? ctLighter(T.accent) : T.accent); icon(gr, ICON.play, 14, T.onAccent, bx + S(16), by, S(18), b.h); text(gr, 'Play top songs', TYPE.bodyBold(), T.onAccent, bx + S(38), by, b.w - S(44), b.h); }
            else if (b.t === 'save') { roundRect(gr, bx, by, b.w, b.h, Math.floor(b.h / 2), RGBA(255, 255, 255, hot ? 48 : 26)); text(gr, 'Save as playlist', TYPE.bodyBold(), T.text, bx, by, b.w, b.h, DT.C); }
            else if (b.t === 'song') this.paintSong(gr, d.songs[b.i], b, bx, by, low, may, hot);
            else if (b.t === 'bar') this.paintBar(gr, d, b, bx, by, low, hot);
            else {
                const o = b.t === 'artist' ? d.people[b.i] : d.albums[b.i], art = b.t === 'artist', c = art ? this.round : this.sq, al = art ? DT.C : DT.L; if (hot) { const p = S(8); roundRect(gr, bx - p, by - p, b.w + 2 * p, b.h + 2 * p, S(16), RGBA(255, 255, 255, 12)); }
                ctDrawCover(gr, this.cover(c, o, may), bx, by, b.w, art ? Math.floor(b.w / 2) : S(8)); text(gr, o.name, TYPE.name(), T.text, bx, by + b.w + S(10), b.w, S(22), al); text(gr, stPlays(o.n), TYPE.small(), low, bx, by + b.w + S(32), b.w, S(18), al);
            }
        });
        this.scroll.paint(gr);
    }
    cover(c, o, may) { return o.h ? ctCover(c, o.art, () => o.from, may) : null; }
    summary(d) {
        if (!d) return ''; const s = this.data.since, late = s && (this.range === 'all' || s > d.from), from = late ? 'Counted since ' + s.getDate() + ' ' + ST.MONTHS[s.getMonth()] + ' ' + s.getFullYear() : '';
        return d.plays ? stPlays(d.plays) + ', ' + stTime(d.sec) + ' of music, ' + ctNum(d.nSongs) + (d.nSongs === 1 ? ' song' : ' songs') + (from ? '. ' + from : '') : from;
    }
    paintTop(gr, d, b, bx, by, W, dim, may, hot) {
        const o = d.songs[0], x = bx + b.w + S(24), w = Math.max(1, W - b.w - S(24)), tall = b.h >= S(180), f = ctHeroFont(o.name, w, tall ? 0 : 2); ctDrawCover(gr, this.cover(this.big, o, may), bx, by, b.w, S(10));
        if (hot && o.h) { const q = S(56); circle(gr, bx + b.w - q - S(10), by + b.w - q - S(10), q, T.accent); icon(gr, ICON.play, 22, T.onAccent, bx + b.w - q - S(10), by + b.w - q - S(10), q, q); }
        let y = by + (tall ? S(4) : 0); if (tall) { text(gr, 'Most played song', TYPE.meta(), dim, x, y, w, S(22)); y += S(26); }
        text(gr, o.name, f[0](), o.key === this.nowSong ? ctAccentOn(T.base) : T.text, x, y, w, f[1]); y += f[1] + S(2); text(gr, (o.sub ? o.sub + ', ' : '') + stPlays(o.n), tall ? TYPE.artist() : TYPE.small(), dim, x, y, w, S(24));
    }
    paintSong(gr, o, b, bx, by, low, may, hot) {
        if (hot) roundRect(gr, bx, by + S(1), b.w, b.h - S(2), S(8), T.hover); const sz = CT.THUMB, cx = bx + S(40), tx = cx + sz + S(14), nw = S(76), w = b.w - (tx - bx) - nw - S(12), cy = by + Math.round((b.h - sz) / 2), dim = hot ? ctDim(T.hover) : low;
        text(gr, String(b.i + 1), TYPE.meta(), dim, bx, by, S(30), b.h, DT.C); ctDrawCover(gr, this.cover(this.host.thumbs, o, may), cx, cy, sz, S(4));
        text(gr, o.name, TYPE.name(), o.key === this.nowSong ? ctAccentOn(hot ? T.hover : T.base) : T.text, tx, by + S(8), w, S(22)); text(gr, o.sub || 'Unknown artist', TYPE.small(), dim, tx, by + S(30), w, S(18));
        text(gr, stPlays(o.n), TYPE.small(), dim, bx + b.w - nw - S(8), by, nw, b.h, DT.R);
    }
    paintBar(gr, d, b, left, by, low, hot) {
        const v = d.bars[b.i], base = by + b.h - S(26), room = b.h - S(26) - S(24), g = Math.max(1, Math.round(Math.min(S(10), b.w * 0.2))), bw = Math.max(1, Math.min(S(72), b.w - g)), bx = left + Math.floor((b.w - bw) / 2), h = v.n ? Math.max(S(3), Math.round(room * v.n / d.most)) : S(1), r = Math.min(S(4), Math.floor(bw / 2), Math.floor(h / 2)), c = v.n ? (hot ? ctLighter(T.accent) : T.accent) : RGBA(255, 255, 255, 30), any = this.zone && this.zone.t === 'bar';
        if (r > 0) { roundRect(gr, bx, base - h, bw, h, r, c); gr.FillSolidRect(bx, base - Math.floor(h / 2), bw, Math.floor(h / 2), c); } else gr.FillSolidRect(bx, base - h, bw, h, c);
        if (v.s) { const lw = Math.max(bw, S(44)), lx = Math.max(this.x + CT.M, Math.min(this.x + this.w - CT.M - lw, bx + Math.round((bw - lw) / 2))); text(gr, v.s, TYPE.small(), low, lx, base + S(6), lw, S(18), DT.C); }
        if (hot || (!any && v.n === d.most && d.bars.findIndex(q => q.n === d.most) === b.i)) { const s = hot ? stPlays(v.n) + ' ' + v.tip : ctNum(v.n), lw = ctTextWidth(s, TYPE.smallBold()) + S(8), lx = Math.max(this.x + CT.M, Math.min(this.x + this.w - CT.M - lw, bx + Math.round((bw - lw) / 2))); text(gr, s, TYPE.smallBold(), T.text, lx, base - h - S(22), lw, S(18), DT.C); }
    }

    // ---------- Chuot, phim ----------
    zoneAt(x, y) {
        if (!this.hit(x, y)) return null; const px = x - this.x, py = y - this.y + this.scroll.offset, b = this.items.find(q => inBox(q, px, py)); if (!b) return null;
        const o = this.entry(b); return (b.t === 'top' || b.t === 'song' || b.t === 'album') && !(o && o.h) ? null : { t: b.t, i: b.i };
    }
    setZone(z, quiet) { const o = this.zone; this.zone = z; if (!quiet && (o ? o.t + o.i : '') !== (z ? z.t + z.i : '')) this.repaint(); }
    grab(x, y) { return !this.zoneAt(x, y) && !(this.scroll.max > 0 && inBox(this.scroll.box, x, y)); }
    move(x, y, mask) {
        const p = this.press, o = p && mask & 1 && Math.abs(x - p.x) + Math.abs(y - p.y) > S(6) ? this.entry(p) : null; if (o && o.h) { this.press = null; HS.startDrag(this.itemsOf(p, o), o.name); return; }
        if (this.scroll.move(x, y)) { this.setZone(null); window.SetCursor(CT_ARROW); return; }
        const z = this.zoneAt(x, y); this.setZone(z); window.SetCursor(z && z.t !== 'bar' ? CT_HAND : CT_ARROW);
    }
    down(x, y) { this.press = this.scroll.down(x, y) ? null : this.zoneAt(x, y); if (this.press) { this.press.x = x; this.press.y = y; } }
    up(x, y) { if (this.scroll.up()) return; const p = this.press, z = this.zoneAt(x, y); this.press = null; if (p && z && p.t === z.t && p.i === z.i) this.act(z); }
    dbl(x, y) { if (this.scroll.down(x, y)) return; const z = this.zoneAt(x, y); if (z && z.t === 'pill') this.press = z; }
    act(z) {
        const o = this.entry(z);
        if (z.t === 'pill') { const k = ST.RANGES[z.i][0]; if (k === this.range) return; this.range = k; window.SetProperty('HS.Khoang thong ke', k); this.zone = null; this.layout(); this.scroll.to(0, true); this.rehover(true); this.repaint(); }
        else if (z.t === 'play') ctPlayItems(this.list(), 0);
        else if (z.t === 'top' || z.t === 'song') ctPlayItems(this.list(), this.songs().indexOf(o));
        else if (z.t === 'save') this.save();
        else if (z.t === 'artist') this.host.openArtist(o.name);
        else if (z.t === 'album') HS.go('album', { album: ctAlbumOf(o.h, HS.oneItem(o.h)), query: '' });
    }
    /** Luon tao playlist moi, khong bao gio ghi de playlist dang co. */
    save() {
        const l = this.list(), now = new Date(), first = 'Top songs, ' + { week: '7 days to ' + now.getDate() + ' ' + ST.MONTHS[now.getMonth()], month: ST.MONTHS[now.getMonth()] + ' ' + now.getFullYear(), year: String(now.getFullYear()), all: 'all time' }[this.range], names = new Set();
        for (let p = 0; p < plman.PlaylistCount; p++) names.add(plman.GetPlaylistName(p)); let name = first; for (let i = 2; names.has(name); i++) name = first + ' (' + i + ')';
        const p = plman.CreatePlaylist(plman.PlaylistCount, name); plman.InsertPlaylistItems(p, 0, l, false); HS.note({ k: 'create', id: HS.plId ? HS.plId(p) : '' }, 'Saved ' + HS.tracks(l.Count) + ' to “' + name + '”');
    }
    itemsOf(z, o) { return z.t === 'album' ? ctAlbumOf(o.h, HS.oneItem(o.h)).items : z.t === 'artist' ? ctArtistItems(ctArtist(o.name), HS.oneItem(o.h)) : HS.oneItem(o.h); }
    rightUp(x, y) {
        const z = this.zoneAt(x, y), o = this.entry(z); if (!o || !o.h) return; const items = this.itemsOf(z, o); if (!items.Count) return;
        ctMenu(x, y, [[z.t === 'artist' ? 'Open artist' : z.t === 'album' ? 'Open album' : 'Play', () => this.act(z)]].concat(ctQueueAndAppend(items)), items, m => m.InitContext(items));
    }
    wheel(step) { this.scroll.by(-step * 3 * CT.ROW); }
    keyDown(vk) { const v = this.scroll, by = { 0x26: -CT.ROW, 0x28: CT.ROW, 0x21: S(60) - this.h, 0x22: this.h - S(60) }[vk]; if (by) v.by(by); else if (vk === 0x24) v.to(0); else if (vk === 0x23) v.to(v.max); }
    event(name, a) {
        if (name === 'library' || name === 'played') { this.data.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = 0; if (this.shown) this.data.ensure(); }, name === 'played' ? 300 : 2000); }
        else if (name === 'cover') { [this.big, this.sq].forEach(c => { if (c) c.drop(a); }); const by = this.data.by; if (this.round && by) { const hit = new Set(); Object.keys(by).forEach(r => (by[r].people || []).forEach(o => { if (o.arts.indexOf(a) >= 0) hit.add(o.art); })); this.round.dropIf(k => hit.has(k)); } }
        else if (name === 'now' || name === 'track') { this.mark(); this.repaint(); }
    }
}
