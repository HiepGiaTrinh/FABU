'use strict';
// Hiep Streaming - trang Stats: bai, nghe si, album nghe nhieu. Nap sau content.js.
/**
 * Nhat ky nghe: moi luot nghe la mot dong trong hiep-streaming\plays\<nam-thang>.txt (gio, so giay, nghe si, album, ten bai, duong dan).
 * Chi panel noi dung ghi. foobar2000 quyet dinh the nao la mot luot (nghe du 1 phut, hoac het bai ngan). Khong ghi gi vao file nhac.
 * Khong dung %play_count%: ban 64-bit khong kem thanh phan dem luot nghe nen truong do luon trong.
 */
HS.plays = {
    DIR: (fb.ProfilePath || '') + 'hiep-streaming\\plays\\', month: '', text: null, ready: false, late: [], miss: 0,        // late: [thang, dong] chua ghi duoc, cho luot sau; miss: so lan lien tiep khong doc duoc file
    two(n) { return (n < 10 ? '0' : '') + n; },
    id(d) { return d.getFullYear() + '-' + this.two(d.getMonth() + 1); },
    file(m) { return this.DIR + m + '.txt'; },
    /** File co ma doc ra rong la file hong hay dang bi khoa: nem loi, khong ghi de len. strict (de ghi): ba lan lien tiep van the moi dung ban du phong. */
    read(m, strict) {
        const f = this.file(m), b = f + '.bak', get = p => (utils.FileExists(p) ? utils.ReadTextFile(p, 65001).replace(/^\uFEFF/, '') : null), s = get(f);
        if (s) return s; const lost = s === '' && utils.GetFileSize(f) > 3; if (lost && strict && ++this.miss < 3) throw new Error('cannot read ' + f + ' now');
        const k = get(b); if (k) return k; if (lost) throw new Error('cannot read ' + f); return '';
    },
    add(h, when) {
        try {
            const d = when || new Date(), m = this.id(d), tidy = s => String(s).replace(/[\t\r\n]+/g, ' ');
            if (!this.ready) { if (!utils.IsDirectory(this.DIR)) utils.CreateFolder(this.DIR); this.ready = true; }
            if (m !== this.month || this.text === null) { this.month = m; this.text = null; }
            const line = [m + '-' + this.two(d.getDate()) + ' ' + this.two(d.getHours()) + ':' + this.two(d.getMinutes()), Math.round(h.Length > 0 ? h.Length : 0), TF.artist.EvalWithMetadb(h), TF.album.EvalWithMetadb(h), TF.title.EvalWithMetadb(h), h.RawPath + '|' + h.SubSong].map(tidy).join('\t') + '\r\n';
            this.late.push([m, line]); if (this.late.length > 500) this.late.shift();
            if (this.text === null) {
                let s = this.read(m, true); const b = this.file(m) + '.bak', k = utils.FileExists(b) ? utils.ReadTextFile(b, 65001).replace(/^\uFEFF/, '') : ''; this.miss = 0;
                if (k.length > s.length) { if (k.startsWith(s)) s = k; } else if (s) utils.WriteTextFile(b, s, false); this.text = s;       // ban du phong cua lan mo truoc. Nhat ky chi dai ra: file ngan hon ban du phong la file bi cut, khong chep de len no
            }
            const all = this.text + this.late.filter(q => q[0] === m).map(q => q[1]).join('');
            if (utils.WriteTextFile(this.file(m), all, false) === false) throw new Error('cannot write ' + m);
            this.text = all; this.late = this.late.filter(q => q[0] !== m);
        } catch (e) { console.log('HS plays: ' + e); }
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
}, () => ({ GAP: S(20), CARD: S(136), G: S(14), R: S(18), PAD: S(24), LINE: S(46), MINI: S(38) }));
function stPlays(n) { return ctNum(n) + (n === 1 ? ' play' : ' plays'); }
const stMin = sec => (sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0), stMany = (n, one) => ctNum(n) + ' ' + one + (n === 1 ? '' : 's');
function stHour(h) { return (h % 12 || 12) + (h < 12 ? ' am' : ' pm'); }
/** Co chu lon nhat (px thiet ke) de str vua be ngang w: [font, chieu cao dong]. */
function stFit(str, max, min, w) { let p = max; while (p > min && ctTextWidth(str, F(p, 'show')) > w) p -= 4; return [F(p, 'show'), S(Math.round(p * 1.3))]; }
/** Mau the lech sac voi mau dang dung, dam va toi nhu mau bia; bia khong mau thi the xam. */
let ST_HUE = ['', 0];
function stHue(deg) { const k = T.accent + '|' + deg; if (ST_HUE[0] !== k) { const [r, g, b] = toRGB(T.accent), [h, q] = rgbToHsl(r, g, b); ST_HUE = [k, q < 0.12 ? T.raised : HS.huePair((h + deg / 360 + 1) % 1, q).wash]; } return ST_HUE[1]; }
/** Kieu nghe nhac cua mot khoang thoi gian: [ten, mot cau noi ro vi sao]. Chi dua vao so lieu that; duoi NEED luot thi chua ket luan. */
function stStyle(d) {
    const NEED = 20, n = d.plays; if (n < NEED) return ['Still tuning in', stMany(NEED - n, 'more play') + ' and your listening style shows up here.'];
    const pct = v => Math.round(v * 100) + '%', o = d.songs[0], a = d.people[0], late = [22, 23, 0, 1, 2, 3].reduce((q, h) => q + d.hours[h], 0) / n, dawn = [5, 6, 7, 8].reduce((q, h) => q + d.hours[h], 0) / n, old = d.old / n, cut = new Date().getFullYear() - 20;
    const l = [
        [n / d.nSongs / 3, 'On repeat', 'You keep coming back: ' + stMany(d.nSongs, 'song') + ', ' + stPlays(n) + '. “' + o.name + '” leads with ' + ctNum(o.n) + '.'],
        [a ? a.n / n / 0.35 : 0, 'True fan', a ? pct(a.n / n) + ' of your plays were ' + a.name + '.' : ''],
        [d.nPeople / n / 0.5, 'Explorer', stMany(d.nPeople, 'artist') + ' in ' + stPlays(n) + '. You rarely stay in one place.'],
        [late / 0.4, 'Night owl', pct(late) + ' of your plays came between 10 pm and 4 am.'],
        [dawn / 0.35, 'Early bird', pct(dawn) + ' of your plays came between 5 and 9 in the morning.'],
        [old / 0.5, 'Time traveller', pct(old) + ' of your plays are music from ' + cut + ' or earlier.']
    ].filter(q => q[0] >= 1).sort((p, q) => q[0] - p[0]);
    return l.length ? l[0].slice(1) : ['All-rounder', 'A steady mix of ' + stMany(d.nSongs, 'song') + ' by ' + stMany(d.nPeople, 'artist') + '.'];
}
/** Ranh dia than: cac cung tron dong tam quanh (cx, cy), cat gon trong the bo goc w x h. */
function stGrooves(g, w, h, r, cx, cy, from, gap, count, c) {
    const inside = (x, y) => { if (x < 0 || y < 0 || x > w || y > h) return false; const dx = x < r ? r - x : x > w - r ? x - w + r : 0, dy = y < r ? r - y : y > h - r ? y - h + r : 0; return !(dx && dy) || dx * dx + dy * dy <= r * r; };
    g.SetSmoothingMode(4);
    for (let i = 0; i < count; i++) {
        const R = from + i * gap, n = Math.max(48, Math.ceil(2 * Math.PI * R / S(2))); let p = [];
        for (let j = 0; j <= n; j++) { const t = 2 * Math.PI * j / n, x = cx + R * Math.cos(t), y = cy + R * Math.sin(t); if (inside(x, y)) p.push(x, y); else { if (p.length > 2) g.DrawLines(c, S(1.5), p); p = []; } }
        if (p.length > 2) g.DrawLines(c, S(1.5), p);
    }
    g.SetSmoothingMode(0);
}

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
        const cut = from => rows.filter(r => r.at >= from), week = new Date(Y, M, D - 6), sum = (from, bars, at, was) => { const l = cut(from); l.forEach(r => { const b = bars[at(r.at)]; if (b) b.n++; }); const o = this.rank(l, bars, fold, solo), end = new Date(+was + (now - from)); o.from = from;
            // So voi cung do dai cua ky truoc; nhat ky chua phu het ky truoc thi khong so
            o.prev = rows.length && rows[0].at <= was ? rows.reduce((q, r) => q + (r.at >= was && r.at < end ? r.sec : 0), 0) : -1; return o; };
        const day = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - week) / 864e5), dec = new Map(); let lo = 1e9, hi = 0;
        all.forEach(e => { if (e.year < 1900 || e.year > Y + 1) return; const d = Math.floor(e.year / 10) * 10; dec.set(d, (dec.get(d) || 0) + e.n); lo = Math.min(lo, d); hi = Math.max(hi, d); });
        const ages = []; for (let d = lo; d <= hi; d += 10) ages.push({ s: d + 's', n: dec.get(d) || 0, tip: 'music from the ' + d + 's' });
        const date = d => ST.MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(), last = new Date(Y, M + 1, 0).getDate();
        this.since = rows.length ? rows[0].at : null;
        this.by = {
            week: sum(week, Array.from({ length: 7 }, (_, i) => { const d = new Date(Y, M, D - 6 + i); return { s: ST.DAYS[d.getDay()], n: 0, tip: 'on ' + date(d) }; }), day, new Date(Y, M, D - 13)),
            month: sum(new Date(Y, M, 1), Array.from({ length: last }, (_, i) => ({ s: i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : '', n: 0, tip: 'on ' + date(new Date(Y, M, i + 1)) })), d => d.getDate() - 1, new Date(Y, M - 1, 1)),
            year: sum(new Date(Y, 0, 1), ST.MONTHS.map(m => ({ s: m.slice(0, 3), n: 0, tip: 'in ' + m })), d => d.getMonth(), new Date(Y - 1, 0, 1)), all: this.rank(all, ages, fold, solo)
        };
        this.day = HS.plays.id(now) + '-' + D;
    }
    rank(list, bars, fold, solo) {
        const songs = new Map(), people = new Map(), albums = new Map(), hours = new Array(24).fill(0), days = new Set(), past = new Date().getFullYear() - 20; let plays = 0, sec = 0, old = 0;
        const put = (map, k, e, name, sub) => { let o = map.get(k); if (!o) map.set(k, o = { key: k, name, sub, n: 0, top: 0, h: null, al: new Map() }); o.n += e.n; if (e.h && map === people && o.al.size < CT.LEADS && !o.al.has(e.album)) o.al.set(e.album, e.h); if (e.h && e.n > o.top) { o.top = e.n; o.h = e.h; } };
        list.forEach(e => {
            plays += e.n; sec += e.n * e.sec; if (e.at) { hours[e.at.getHours()] += e.n; days.add(Math.round(Date.UTC(e.at.getFullYear(), e.at.getMonth(), e.at.getDate()) / 864e5)); } if (e.year >= 1900 && e.year <= past) old += e.n; put(songs, e.song, e, e.title, e.artist);
            // Ten ghep "A & B" tinh cho tung nguoi, tru ten ban nhac (khong ai trong do co bai rieng), nhu trang Artists
            if (e.artist) { const p = ctParts(e.artist), split = p.length > 1 && p.some(q => solo.has(q.key)); (split ? p : [{ key: fold(e.artist), name: e.artist }]).forEach(q => put(people, q.key, e, q.name, '')); }
            if (e.album) { const who = e.by || e.artist; put(albums, fold(e.album) + '\n' + fold(who), e, e.album, who); }
        });
        const top = (map, n) => Array.from(map.values()).sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : 1)).slice(0, n).map(o => { o.art = o.h ? HS.artKey(o.h) : ''; o.from = [o.h]; o.arts = [o.art];
            // Nghe si: bai nghe nhieu nhat khong co bia thi lay bia album khac cua nguoi do, nen khoa gan them ten
            if (map === people && o.h) { o.al.forEach(h => { const k = HS.artKey(h); if (o.arts.indexOf(k) < 0) { o.arts.push(k); o.from.push(h); } }); o.art += '\n' + o.key; } o.al = null; return o; });
        let run = 0, streak = 0, was = -9; Array.from(days).sort((a, b) => a - b).forEach(v => { run = v === was + 1 ? run + 1 : 1; was = v; streak = Math.max(streak, run); });
        const peak = hours.reduce((b, v, h) => (v > hours[b] ? h : b), 0);
        return { plays, sec, hours, peak, streak, old, prev: -1, nSongs: songs.size, nPeople: people.size, songs: top(songs, ST.KEEP), people: top(people, 12), albums: top(albums, 12), bars, most: bars.reduce((m, b) => Math.max(m, b.n), 0) };
    }
}

class CtStats extends CtView {
    constructor(host) {
        super(host); this.range = window.GetProperty('HS.Khoang thong ke', 'all'); if (!ST.RANGES.some(r => r[0] === this.range)) this.range = 'all';
        this.data = new StatsData(() => { this.zone = this.press = null; this.layout(); this.rehover(true); if (this.fresh) { this.fresh = false; this.grow(); } this.repaint(); });
        this.items = []; this.cards = []; this.heads = []; this.pills = []; this.headH = 0; this.end = 0; this.big = this.round = this.mini = this.sq = null; this.nowSong = ''; this.timer = 0; this.sizeTimer = 0;
        this.k = 1; this.fresh = true; this.deco = {}; this.decoT = 0; this.clock = null; this.measure();
    }
    measure() { this.pillW = ST.RANGES.map(r => ctTextWidth(r[1], TYPE.smallBold()) + S(28)); }
    rescale(f) { super.rescale(f); this.measure(); this.zone = this.press = null; this.big = this.round = this.mini = this.sq = null; this.deco = {}; }
    get d() { return this.data.by && this.data.by[this.range] ? this.data.by[this.range] : null; }
    show() {
        const now = new Date(); if (this.data.day && this.data.day !== HS.plays.id(now) + '-' + now.getDate()) this.data.dirty = true;      // qua ngay moi
        this.mark(); this.data.ensure(); this.layout(); if (this.big === null || this.gone) { this.gone = false; if (this.d) this.grow(); }
    }
    /** Sang trang khac: bo bia lon va hinh trang tri, giu bang so (nho). */
    free() { clearTimeout(this.sizeTimer); clearTimeout(this.decoT); this.sizeTimer = this.decoT = 0; this.big = this.round = this.mini = this.sq = null; this.deco = {}; this.k = 1; this.gone = true; HS.stopAnim('stats'); }
    mark() { this.nowSong = HS.now.handle ? ctFold(HS.now.artist).trim() + '\n' + ctFold(HS.now.title).trim() : ''; }
    /** So dem len, cot moc len: mot lan khi mo trang hoac doi khoang thoi gian. */
    grow() { this.k = 0; HS.animate('stats', dt => { this.k = Math.min(1, this.k + dt / 0.7); this.repaint(); return this.k < 1 && this.shown; }); }
    get ease() { return 1 - Math.pow(1 - this.k, 3); }

    // ---------- Bo cuc (toa do tinh tu dau trang) ----------
    layout() {
        const W = this.w - 2 * CT.M, M = CT.M, total = this.pillW.reduce((s, w) => s + w + S(8), -S(8)), own = W < total + S(400), d = this.d, G = ST.G; let px = own ? M : this.w - M - total, py = own ? S(126) : S(88);
        this.pills = this.pillW.map((w, i) => { if (own && px > M && px + w > this.w - M) { px = M; py += S(40); } const b = { t: 'pill', i, x: px, y: py, w, h: S(32) }; px += w + S(8); return b; });
        this.sumW = own ? W : W - total - S(16); this.headH = own ? py + S(32) + S(20) : S(140); this.items = this.pills.slice(); this.cards = []; this.heads = []; this.clock = null;
        if (this.w <= 0) return; if (!d || !d.plays) { this.setScroll(0); return; }
        const wide = W >= S(720), A = wide ? Math.round((W - G) * 0.4) : W, B = wide ? W - G - A : W; let y = this.headH;
        const add = (t, i, x, yy, w, h) => { const b = { t, i, x, y: yy, w, h }; this.items.push(b); return b; }, card = (k, x, w, h) => { const b = { k, x, y, w, h }; this.cards.push(b); return b; };
        // Hai the canh nhau (rong / hep xen ke), hoac chong len nhau khi khung hep
        const pair = (k1, w1, h1, k2, w2, h2) => { const a = card(k1, M, w1, h1); if (!wide) y += h1 + G; const b = card(k2, wide ? M + w1 + G : M, w2, h2); y += h2 + G; return [a, b]; };

        const [time, song] = pair('time', A, wide ? S(248) : S(208), 'song', B, wide ? S(248) : S(176));
        const num = ctNum(stMin(d.sec)); time.num = stFit(num, (wide ? 96 : 64) - (this.versus(d) ? 12 : 0), 36, time.w - 2 * ST.PAD);
        this.cov = Math.min(song.h - S(52), song.w < S(520) ? S(132) : S(196)); song.pad = Math.round((song.h - this.cov) / 2); song.disc = song.w - 2 * song.pad - this.cov * 1.36 - S(24) >= S(210);
        song.tx = song.pad + this.cov + (song.disc ? Math.round(this.cov * 0.36) : 0) + S(24); song.tw = Math.max(1, song.w - song.tx - S(20)); song.name = this.fitName(d.songs[0].name, song.tw); add('top', 0, song.x, song.y, song.w, song.h);

        const one = wide || W >= S(460), more = Math.min(4, d.people.length - 1), h2 = S(306), tall = wide || one ? h2 : S(166) + more * ST.LINE + S(14);
        const [who, clk] = d.people.length ? pair('people', B, tall, 'clock', A, h2) : [null, card('clock', M, W, h2)]; if (!who) y += h2 + G;
        if (who) {
            const lead = one ? Math.round(more ? Math.min(S(260), who.w * 0.42) : who.w) : who.w; this.pic = one ? S(148) : S(84); who.lead = lead; who.one = one; who.name = this.fitName(d.people[0].name, one ? lead - S(32) : who.w - 2 * ST.PAD - this.pic - S(16));
            add('artist', 0, who.x, who.y + S(48), lead, one ? who.h - S(56) : this.pic + S(20)); const lx = one ? who.x + lead : who.x + S(12), lw = one ? who.w - lead - S(12) : who.w - S(24), ly = one ? who.y + S(48) + Math.max(0, Math.round((who.h - S(62) - more * ST.LINE) / 2)) : who.y + S(166);
            for (let i = 0; i < more; i++) add('artist', i + 1, lx, ly + i * ST.LINE, lw, ST.LINE);
        }
        { const R = Math.floor(Math.min(clk.w - S(116), clk.h - S(48) - S(56)) / 2); this.clock = { x: clk.x + (clk.w >> 1), y: clk.y + S(48) + S(18) + R, R, r: Math.round(R * 0.44) }; add('clock', 0, this.clock.x - R, this.clock.y - R, 2 * R, 2 * R); }
        y += S(22);

        const rest = d.songs.length > 1 ? Math.min(10, d.songs.length) : 0;
        if (rest) {
            this.heads.push({ s: 'Top songs', y });
            if (this.songs().length) { const save = 'Save as playlist', pw = ctTextWidth('Play top songs', TYPE.bodyBold()) + S(54), sw = ctTextWidth(save, TYPE.bodyBold()) + S(32), sx = this.w - M - sw, tw = ctTextWidth('Top songs', TYPE.title()) + S(20); if (W >= tw + pw + sw + S(8)) { add('save', 0, sx, y - S(3), sw, S(38)); add('play', 0, sx - S(8) - pw, y - S(3), pw, S(38)); } else if (W >= tw + pw) add('play', 0, this.w - M - pw, y - S(3), pw, S(38)); }
            y += S(48); const two = W >= S(720), cw = two ? Math.floor((W - ST.GAP) / 2) : W, per = two ? Math.ceil(rest / 2) : rest;
            for (let i = 0; i < rest; i++) add('song', i, M + Math.floor(i / per) * (cw + ST.GAP), y + (i % per) * CT.ROW, cw, CT.ROW); y += per * CT.ROW + S(30);
        }

        this.style = stStyle(d); let sty;
        if (d.most) {
            const [a, ch] = pair('style', A, wide ? S(244) : S(206), 'chart', B, S(244)); sty = a; const n = d.bars.length, p = (ch.w - 2 * ST.PAD) / n, bx = ch.x + ST.PAD;
            for (let i = 0; i < n; i++) add('bar', i, bx + Math.floor(i * p), ch.y + S(54), Math.floor((i + 1) * p) - Math.floor(i * p), ch.h - S(54) - S(14)); ch.t = this.range === 'all' ? 'Plays by release decade' : this.range === 'year' ? 'Plays by month' : 'Plays by day';
        } else { sty = card('style', M, W, S(206)); y += S(206) + G; }
        sty.name = this.fitName(this.style[0], sty.w - 2 * ST.PAD); y += S(22);

        const cols = Math.max(2, Math.floor((W + ST.GAP) / (ST.CARD + ST.GAP))), pitch = (W + ST.GAP) / cols, cell = Math.max(S(40), Math.floor(pitch - ST.GAP)); this.cell = cell;
        if (d.albums.length) { const n = Math.min(d.albums.length, cols < 4 ? cols * 2 : cols), ch = cell + S(56); this.heads.push({ s: 'Top albums', y }); y += S(48); for (let i = 0; i < n; i++) add('album', i, M + Math.round((i % cols) * pitch), y + Math.floor(i / cols) * (ch + S(16)), cell, ch); y += Math.ceil(n / cols) * (ch + S(16)) + S(16); }
        this.end = y; this.setScroll(y);
        if (!this.big) this.makeCovers(); else if (this.big.size !== this.cov || this.sq.size !== cell || (who && this.round.size !== this.pic)) { clearTimeout(this.sizeTimer); this.sizeTimer = setTimeout(() => { this.sizeTimer = 0; if (this.shown) { this.makeCovers(); this.repaint(); } }, 200); }
    }
    /** Ten co lon: mot dong vua khung, qua dai thi hai dong co nho. */
    fitName(s, w) { const f = ctHeroFont(s, w); return ctTextWidth(s, f[0]()) <= w ? { f: f[0], h: f[1], a: DT.L } : { f: TYPE.heroSmall, h: S(60), a: DT.WRAP }; }
    makeCovers() {
        const f = () => this.repaint(), pic = this.pic || S(148); if (this.big) { this.big.resize(this.cov, S(10)); this.round.resize(pic, pic >> 1); this.mini.resize(ST.MINI, ST.MINI >> 1); this.sq.resize(this.cell, S(8)); return; }
        this.big = new CoverCache(this.cov, S(10), 4, f); this.round = new CoverCache(pic, pic >> 1, 4, f); this.mini = new CoverCache(ST.MINI, ST.MINI >> 1, 24, f); this.sq = new CoverCache(this.cell, S(8), 30, f); this.big.onImage = this.round.onImage = this.host.tint;
    }
    /** Cac bai con tim thay file, theo thu tu bang xep hang. */
    songs() { const d = this.d; return d ? d.songs.filter(o => o.h) : []; }
    list() { const l = fb.CreateHandleList(); this.songs().forEach(o => l.Add(o.h)); return l; }
    entry(z) { const d = this.d; return !d || !z ? null : z.t === 'top' ? d.songs[0] : z.t === 'song' ? d.songs[z.i] : z.t === 'artist' ? d.people[z.i] : z.t === 'album' ? d.albums[z.i] : null; }
    hourAt(px, py) { const c = this.clock, dx = px - c.x, dy = py - c.y, q = Math.sqrt(dx * dx + dy * dy); return q < c.r || q > c.R ? null : { t: 'hour', i: Math.floor((Math.atan2(dy, dx) / (2 * Math.PI) + 1.25) % 1 * 24) % 24 }; }

    // ---------- Ve ----------
    /** Ranh dia ve san thanh anh trong suot, mot anh cho moi the; doi co hay doi muc thi ve lai sau, luc do keo gian anh cu. */
    ornament(gr, b, bx, by, ink) {
        const o = this.deco[b.k]; if (o) gr.DrawImage(o.im, bx, by, b.w, b.h, 0, 0, o.im.Width, o.im.Height);
        if ((!o || o.im.Width !== b.w || o.im.Height !== b.h || o.ink !== ink) && !this.decoT) this.decoT = setTimeout(() => { this.decoT = 0; if (this.shown) { this.cards.forEach(q => this.etch(q)); this.repaint(); } }, o ? 200 : 1);
    }
    etch(b) {
        const ink = b.k === 'time' ? T.onAccent : T.text, o = this.deco[b.k]; if ((b.k !== 'time' && b.k !== 'song' && b.k !== 'style') || (o && o.im.Width === b.w && o.im.Height === b.h && o.ink === ink)) return;
        const im = GX.CreateImage(b.w, b.h), g = im.GetGraphics(), r = ST.R;
        try {
            if (b.k === 'time') stGrooves(g, b.w, b.h, r, b.w - S(18), b.h + S(6), S(34), S(11), 14, withAlpha(ink, 26));
            else if (b.k === 'style') stGrooves(g, b.w, b.h, r, b.w - S(30), S(22), S(26), S(13), 11, withAlpha(ink, 20));
            else if (b.disc) {
                const n = Math.round(this.cov * 0.94), x = b.pad + Math.round(this.cov * 1.36) - n, y = Math.round((b.h - n) / 2); g.SetSmoothingMode(4); g.FillEllipse(x, y, n, n, RGBA(8, 8, 9, 235));
                for (let i = S(5); i < n * 0.31; i += S(5)) g.DrawEllipse(x + i, y + i, n - 2 * i, n - 2 * i, S(1), RGBA(255, 255, 255, i % (S(5) * 3) ? 13 : 26)); g.SetSmoothingMode(0);
            }
        } finally { im.ReleaseGraphics(g); }
        this.deco[b.k] = { im, ink };
    }
    tint(o) { return o && this.host.tints.get(o.art) || { accent: T.accent, wash: T.wash }; }
    /** Mau nen cua mot the. */
    ground(k, d) { return k === 'time' ? T.accent : k === 'song' ? this.tint(d.songs[0]).wash : k === 'people' ? mix(T.base, this.tint(d.people[0]).wash, 0.72) : k === 'style' ? stHue(38) : mix(T.base, RGB(255, 255, 255), 0.05); }
    /** [mau to the, nen de tinh mau chu]. Co hinh nen: the trong nhu cac dai mau khac, chu tinh theo cho nen sang nhat; the so phut van dac. */
    face(k, d, hot) {
        const c = hot ? ctLighter(this.ground(k, d)) : this.ground(k, d), top = HS.bg.top, on = HS.bg.topL > 0.11; if (!HS.bg.on || k === 'time') return [c, c];      // on: nen rat sang, the xam phai toi di chu khong sang them
        return k === 'chart' || k === 'clock' ? (on ? [RGBA(0, 0, 0, 60), mix(top, RGB(0, 0, 0), 0.235)] : [RGBA(255, 255, 255, 18), mix(top, RGB(255, 255, 255), 0.07)]) : [withAlpha(c, 165), mix(top, c, 0.65)];
    }
    paint(gr) {
        const off = this.scroll.offset, top = this.y - off, d = this.d, x = this.x + CT.M, W = this.w - 2 * CT.M, z = this.zone, is = b => !!z && z.t === b.t && z.i === b.i;
        ctGlow(gr, this.x, top, this.w, this.headH + S(120)); const dim = ctDim(mix(T.base, T.wash, 0.4)), low = ctDim(T.base);
        if (off < this.headH) {
            text(gr, 'Your listening', TYPE.hero(), T.text, x, top + S(26), this.sumW, S(60)); text(gr, this.period(d), TYPE.meta(), dim, x, top + S(88), this.sumW, S(32));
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
        this.cards.forEach(b => {
            if (!see(b)) return; const bx = this.x + b.x, by = top + b.y; const [fill, bg] = this.face(b.k, d, b.k === 'song' && !!z && z.t === 'top'); roundRect(gr, bx, by, b.w, b.h, ST.R, fill);
            if (b.k === 'time') this.paintTime(gr, d, b, bx, by, bg); else if (b.k === 'song') this.paintTop(gr, d, b, bx, by, bg, may); else if (b.k === 'people') this.paintLead(gr, d, b, bx, by, bg, may);
            else if (b.k === 'clock') this.paintClock(gr, d, b, bx, by, top, bg); else if (b.k === 'style') this.paintStyle(gr, b, bx, by, bg);
            else { text(gr, b.t, TYPE.section(), T.text, bx + ST.PAD, by + S(18), b.w - 2 * ST.PAD, S(24)); if (d.streak > 1) { const s = 'Longest streak: ' + d.streak + ' days'; if (ctTextWidth(b.t, TYPE.section()) + ctTextWidth(s, TYPE.small()) + S(20) < b.w - 2 * ST.PAD) text(gr, s, TYPE.small(), ctDim(bg), bx + ST.PAD, by + S(18), b.w - 2 * ST.PAD, S(24), DT.R); } }
        });
        const flat = this.face('chart', d)[1], folk = this.face('people', d)[1];
        this.items.forEach(b => {
            if (b.t === 'pill' || b.t === 'top' || b.t === 'clock' || !see(b)) return; const hot = is(b), bx = this.x + b.x, by = top + b.y;
            if (b.t === 'play') { roundRect(gr, bx, by, b.w, b.h, Math.floor(b.h / 2), hot ? ctLighter(T.accent) : T.accent); icon(gr, ICON.play, 14, T.onAccent, bx + S(16), by, S(18), b.h); text(gr, 'Play top songs', TYPE.bodyBold(), T.onAccent, bx + S(38), by, b.w - S(44), b.h); }
            else if (b.t === 'save') { roundRect(gr, bx, by, b.w, b.h, Math.floor(b.h / 2), RGBA(255, 255, 255, hot ? 48 : 26)); text(gr, 'Save as playlist', TYPE.bodyBold(), T.text, bx, by, b.w, b.h, DT.C); }
            else if (b.t === 'song') this.paintSong(gr, d.songs[b.i], b, bx, by, low, may, hot, d.songs[0].n);
            else if (b.t === 'bar') this.paintBar(gr, d, b, bx, by, ctDim(flat), hot);
            else if (b.t === 'artist') { if (b.i) this.paintArtist(gr, d.people[b.i], b, bx, by, folk, may, hot, d.people[0]); }
            else {
                const o = d.albums[b.i], n = String(b.i + 1), nw = ctTextWidth(n, TYPE.heroMid()) + S(10); if (hot) { const p = S(8); roundRect(gr, bx - p, by - p, b.w + 2 * p, b.h + 2 * p, S(16), RGBA(255, 255, 255, 12)); }
                ctDrawCover(gr, this.cover(this.sq, o, may), bx, by, b.w, S(8)); text(gr, n, TYPE.heroMid(), ctAccentOn(T.base), bx, by + b.w + S(8), nw, S(44)); text(gr, o.name, TYPE.name(), T.text, bx + nw, by + b.w + S(10), b.w - nw, S(22)); text(gr, stPlays(o.n), TYPE.small(), low, bx + nw, by + b.w + S(32), b.w - nw, S(18));
            }
        });
        this.scroll.paint(gr);
    }
    cover(c, o, may) { return o.h && c ? ctCover(c, o.art, () => o.from, may) : null; }
    date(d, year) { return d.getDate() + ' ' + ST.MONTHS[d.getMonth()] + (year ? ' ' + d.getFullYear() : ''); }
    period(d) {
        if (!d) return ''; const s = this.data.since, now = new Date(), f = d.from;
        return this.range === 'all' ? (s ? 'Since ' + this.date(s, true) : '') : this.range === 'year' ? String(f.getFullYear()) : this.range === 'month' ? ST.MONTHS[f.getMonth()] + ' ' + f.getFullYear() : this.date(f, f.getFullYear() !== now.getFullYear()) + ' to ' + this.date(now, true);
    }
    /** Dong duoi so phut: hon kem ky truoc, hoac bat dau dem tu ngay nao. */
    versus(d) {
        const s = this.data.since; if (this.range === 'all') return ''; if (d.prev < 0) return s && s > d.from ? 'Counted since ' + this.date(s) : ''; const v = stMin(d.sec) - stMin(d.prev), than = { week: 'the 7 days before', month: 'this time last month', year: 'this time last year' }[this.range];
        return v ? stMany(Math.abs(v), 'minute') + (v > 0 ? ' more than ' : ' less than ') + than : 'Same as ' + than;
    }
    paintTime(gr, d, b, bx, by, bg) {
        this.ornament(gr, b, bx, by, T.onAccent); const x = bx + ST.PAD, w = b.w - 2 * ST.PAD, ink = T.onAccent, soft = mix(ink, bg, 0.2), n = stMin(d.sec), v = this.versus(d), foot = by + b.h - S(20);
        text(gr, 'Time listening', TYPE.name(), soft, x, by + S(18), w, S(24)); const nh = b.num[1], room = b.h - S(46) - (v ? S(64) : S(44)) - S(28), ny = by + S(44) + Math.max(0, Math.round((room - nh) / 2));
        text(gr, ctNum(Math.round(n * this.ease)), b.num[0], ink, x - S(2), ny, w + S(4), nh); text(gr, n === 1 ? 'minute' : 'minutes', TYPE.title(), ink, x, ny + nh - S(4), w, S(30));
        text(gr, stMany(d.nSongs, 'song') + ' by ' + stMany(d.nPeople, 'artist'), TYPE.bodyBold(), ink, x, foot - (v ? S(42) : S(22)), w, S(22)); if (v) text(gr, v, TYPE.small(), soft, x, foot - S(19), w, S(20));
    }
    paintTop(gr, d, b, bx, by, bg, may) {
        const o = d.songs[0], c = this.cov, cx = bx + b.pad, cy = by + b.pad, x = bx + b.tx, w = b.tw, dim = ctDim(bg), hot = this.zone && this.zone.t === 'top', q = S(56), t = this.tint(o);
        this.ornament(gr, b, bx, by, T.text);
        if (b.disc) { const n = Math.round(c * 0.94), dx = cx + Math.round(c * 1.36) - n, l = Math.round(n * 0.36); circle(gr, dx + ((n - l) >> 1), by + ((b.h - l) >> 1), l, t.accent); circle(gr, dx + ((n - S(8)) >> 1), by + ((b.h - S(8)) >> 1), S(8), bg); }
        ctDrawCover(gr, this.cover(this.big, o, may), cx, cy, c, S(10)); if (hot && o.h) { circle(gr, cx + c - q - S(10), cy + c - q - S(10), q, T.accent); icon(gr, ICON.play, 22, T.onAccent, cx + c - q - S(10), cy + c - q - S(10), q, q); }
        const h = S(26) + b.name.h + S(26) + S(28); let y = by + Math.max(S(12), Math.round((b.h - h) / 2)); text(gr, 'Most played song', TYPE.name(), dim, x, y, w, S(22)); y += S(26);
        text(gr, o.name, b.name.f(), T.text, x, y, w, b.name.h, b.name.a); y += b.name.h; text(gr, o.sub || 'Unknown artist', TYPE.artist(), T.text, x, y, w, S(24)); y += S(28); text(gr, stPlays(o.n) + (o.key === this.nowSong ? ', playing now' : ''), TYPE.bodyBold(), ctAccentOn(bg), x, y, w, S(24));
    }
    paintLead(gr, d, b, bx, by, bg, may) {
        const o = d.people[0], p = this.pic, hot = this.zone && this.zone.t === 'artist' && this.zone.i === 0, dim = ctDim(bg), t = this.tint(o), num = S(36), solo = b.one && b.lead === b.w; text(gr, 'Top artists', TYPE.section(), T.text, bx + ST.PAD, by + S(18), b.w - 2 * ST.PAD, S(24));
        const x = b.one ? bx + Math.round((b.lead - p) / 2) : bx + ST.PAD, h = p + S(12) + b.name.h + S(22), y = b.one ? by + S(48) + Math.max(0, Math.round((b.h - S(56) - h) / 2)) : by + S(58); if (hot) circle(gr, x - S(4), y - S(4), p + S(8), withAlpha(T.text, 60));
        ctDrawCover(gr, this.cover(this.round, o, may), x, y, p, p >> 1); const nx = x + p - num + (b.one ? -S(2) : S(6)), ny = y + p - num; circle(gr, nx - S(3), ny - S(3), num + S(6), HS.bg.on ? mix(T.base, this.ground('people', d), 0.65) : bg); circle(gr, nx, ny, num, t.accent); text(gr, '1', TYPE.section(), luminance(t.accent) > 0.3 ? RGB(10, 10, 11) : RGB(255, 255, 255), nx, ny, num, num, DT.C);
        const say = stPlays(o.n) + (d.plays > o.n ? ', ' + Math.round(100 * o.n / d.plays) + '% of all' : '');
        if (b.one) { const w = b.lead - S(32), tx = bx + S(16); text(gr, o.name, b.name.f(), T.text, tx, y + p + S(12), w, b.name.h, b.name.a === DT.L ? DT.C : DT.WRAP | 1); text(gr, say, TYPE.small(), dim, tx, y + p + S(12) + b.name.h, w, S(20), DT.C); }
        else { const tx = x + p + S(16), w = bx + b.w - ST.PAD - tx, ty = y + Math.round((p - b.name.h - S(22)) / 2); text(gr, o.name, b.name.f(), T.text, tx, ty, w, b.name.h, b.name.a); text(gr, say, TYPE.small(), dim, tx, ty + b.name.h, w, S(20)); }
    }
    paintArtist(gr, o, b, bx, by, bg, may, hot, lead) {
        if (hot) roundRect(gr, bx, by, b.w, b.h, S(10), RGBA(255, 255, 255, 22)); const m = ST.MINI, cy = by + ((b.h - m) >> 1), tx = bx + S(34) + m + S(12), s = stPlays(o.n), sw = ctTextWidth(s, TYPE.small()) + S(4), w = bx + b.w - S(12) - tx, dim = ctDim(hot ? mix(bg, T.text, 0.09) : bg), v = Math.max(S(4), Math.round(w * o.n / lead.n * this.ease));
        text(gr, String(b.i + 1), TYPE.section(), dim, bx, by, S(34), b.h, DT.C); ctDrawCover(gr, this.cover(this.mini, o, may), bx + S(34), cy, m, m >> 1); text(gr, o.name, TYPE.name(), T.text, tx, by + S(5), w - sw - S(8), S(22)); text(gr, s, TYPE.small(), dim, tx + w - sw, by + S(5), sw, S(22), DT.R);
        roundRect(gr, tx, by + S(31), w, S(5), S(2), RGBA(255, 255, 255, 24)); roundRect(gr, tx, by + S(31), v, S(5), S(2), ctAccentOn(bg));
    }
    /** Dong ho 24 gio: 12 am o tren cung, chay theo chieu kim dong ho; canh cang dai la nghe cang nhieu. */
    paintClock(gr, d, b, bx, by, top, bg) {
        const c = this.clock, cx = this.x + c.x, cy = top + c.y, z = this.zone && this.zone.t === 'hour' ? this.zone.i : -1, on = z >= 0 ? z : d.peak, max = d.hours[d.peak] || 1, dim = ctDim(bg), e = this.ease, bright = ctAccentOn(bg), soft = mix(bg, bright, 0.55), lone = z < 0 && d.hours.filter(v => v).length < 2;
        text(gr, 'When you listen', TYPE.section(), T.text, bx + ST.PAD, by + S(18), b.w - 2 * ST.PAD, S(24)); gr.SetSmoothingMode(4);
        [1, 0.72, 0.44].forEach(k => { const r = Math.round(c.R * k); gr.DrawEllipse(cx - r, cy - r, 2 * r, 2 * r, S(1), RGBA(255, 255, 255, k === 1 ? 26 : 14)); });
        for (let h = 0; h < 24; h++) {
            const v = d.hours[h], r0 = c.r + S(3), r1 = r0 + Math.max(S(3), (c.R - r0) * v / max * e), a0 = (h / 24 - 0.25) * 2 * Math.PI + 0.022, a1 = ((h + 1) / 24 - 0.25) * 2 * Math.PI - 0.022, p = [];
            for (let i = 0; i <= 3; i++) { const a = a0 + (a1 - a0) * i / 3; p.push(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); } for (let i = 3; i >= 0; i--) { const a = a0 + (a1 - a0) * i / 3; p.push(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); }
            gr.FillPolygon(!v ? RGBA(255, 255, 255, h === z ? 70 : 26) : h === on ? bright : soft, 0, p);
        }
        gr.SetSmoothingMode(0); const q = S(52), f = TYPE.small(); text(gr, '12 am', f, dim, cx - (q >> 1), cy - c.R - S(20), q, S(18), DT.C); text(gr, '12 pm', f, dim, cx - (q >> 1), cy + c.R + S(3), q, S(18), DT.C); text(gr, '6 am', f, dim, cx + c.R + S(6), cy - S(9), S(40), S(18)); text(gr, '6 pm', f, dim, cx - c.R - S(46), cy - S(9), S(40), S(18), DT.R);
        const w = Math.round(c.r * 1.8); text(gr, stHour(on), TYPE.title(), T.text, cx - (w >> 1), cy - S(24), w, S(28), DT.C); text(gr, z >= 0 || lone ? stPlays(d.hours[on]) : 'busiest', TYPE.small(), dim, cx - (w >> 1), cy + S(4), w, S(18), DT.C);
    }
    paintStyle(gr, b, bx, by, bg) {
        this.ornament(gr, b, bx, by, T.text); const x = bx + ST.PAD, w = b.w - 2 * ST.PAD, lh = S(66), y = by + b.h - ST.PAD - lh; text(gr, 'Your listening style', TYPE.name(), ctDim(bg), x, by + S(18), w, S(24));
        text(gr, this.style[0], b.name.f(), T.text, x, y - b.name.h - S(4), w, b.name.h, b.name.a); text(gr, this.style[1], TYPE.artist(), T.text, x, y, w, lh, DT.WRAP);
    }
    paintSong(gr, o, b, bx, by, low, may, hot, max) {
        const sz = CT.THUMB, cx = bx + S(44), tx = cx + sz + S(14), nw = S(76), w = b.w - (tx - bx) - nw - S(14), cy = by + Math.round((b.h - sz) / 2), dim = hot ? ctDim(T.hover) : low;
        if (hot) roundRect(gr, bx, by + S(1), b.w, b.h - S(2), S(10), T.hover);
        text(gr, String(b.i + 1), TYPE.section(), dim, bx + S(4), by, S(38), b.h, DT.C); ctDrawCover(gr, this.cover(this.host.thumbs, o, may), cx, cy, sz, S(4));
        text(gr, o.name, TYPE.name(), o.key === this.nowSong ? ctAccentOn(hot ? T.hover : T.base) : T.text, tx, by + S(8), w, S(22)); text(gr, o.sub || 'Unknown artist', TYPE.small(), dim, tx, by + S(30), w, S(18));
        // Vach dai theo so luot nghe so voi bai dau bang
        const rx = bx + b.w - nw - S(12); text(gr, stPlays(o.n), TYPE.smallBold(), dim, rx, by + S(9), nw, S(20), DT.R); roundRect(gr, rx, by + S(34), nw, S(5), S(2), RGBA(255, 255, 255, 24)); roundRect(gr, rx, by + S(34), Math.max(S(4), Math.round(nw * o.n / max * this.ease)), S(5), S(2), ctAccentOn(T.base));
    }
    paintBar(gr, d, b, left, by, low, hot) {
        const card = this.cards.find(q => q.k === 'chart'), x0 = this.x + card.x + S(12), x1 = this.x + card.x + card.w - S(12), v = d.bars[b.i], base = by + b.h - S(26), room = b.h - S(26) - S(24), g = Math.max(1, Math.round(Math.min(S(10), b.w * 0.2))), bw = Math.max(1, Math.min(S(56), b.w - g)), bx = left + Math.floor((b.w - bw) / 2), h = v.n ? Math.max(S(3), Math.round(room * v.n / d.most * this.ease)) : S(3), r = Math.min(S(6), Math.floor(bw / 2), Math.floor(h / 2)), any = this.zone && this.zone.t === 'bar', best = d.bars.findIndex(q => q.n === d.most) === b.i, fill = ctAccentOn(T.raised), c = !v.n ? RGBA(255, 255, 255, 30) : hot || (best && !any) ? fill : mix(T.raised, fill, 0.55);
        roundRect(gr, bx, base - h, bw, h, r, c);
        const put = (s, f, col, y) => { const w = Math.max(bw, ctTextWidth(s, f) + S(8)); text(gr, s, f, col, Math.max(x0, Math.min(x1 - w, bx + Math.round((bw - w) / 2))), y, w, S(18), DT.C); };
        if (v.s) put(v.s, TYPE.small(), low, base + S(6)); if (hot || (!any && best)) put(hot ? stPlays(v.n) + ' ' + v.tip : ctNum(v.n), TYPE.smallBold(), T.text, base - h - S(22));
    }

    // ---------- Chuot, phim ----------
    zoneAt(x, y) {
        if (!this.hit(x, y)) return null; const px = x - this.x, py = y - this.y + this.scroll.offset, b = this.items.find(q => inBox(q, px, py)); if (!b) return null; if (b.t === 'clock') return this.hourAt(px, py);
        const o = this.entry(b); return (b.t === 'top' || b.t === 'song' || b.t === 'album') && !(o && o.h) ? null : { t: b.t, i: b.i };
    }
    setZone(z, quiet) { const o = this.zone; this.zone = z; if (!quiet && (o ? o.t + o.i : '') !== (z ? z.t + z.i : '')) this.repaint(); }
    grab(x, y) { return !this.zoneAt(x, y) && !(this.scroll.max > 0 && inBox(this.scroll.box, x, y)); }
    move(x, y, mask) {
        const p = this.press, o = p && mask & 1 && Math.abs(x - p.x) + Math.abs(y - p.y) > S(6) ? this.entry(p) : null; if (o && o.h) { this.press = null; HS.startDrag(this.itemsOf(p, o), o.name); return; }
        if (this.scroll.move(x, y)) { this.setZone(null); window.SetCursor(CT_ARROW); return; }
        const z = this.zoneAt(x, y); this.setZone(z); window.SetCursor(z && z.t !== 'bar' && z.t !== 'hour' ? CT_HAND : CT_ARROW);
    }
    down(x, y) { this.press = this.scroll.down(x, y) ? null : this.zoneAt(x, y); if (this.press) { this.press.x = x; this.press.y = y; } }
    up(x, y) { if (this.scroll.up()) return; const p = this.press, z = this.zoneAt(x, y); this.press = null; if (p && z && p.t === z.t && p.i === z.i) this.act(z); }
    dbl(x, y) { if (this.scroll.down(x, y)) return; const z = this.zoneAt(x, y); if (z && z.t === 'pill') this.press = z; }
    act(z) {
        const o = this.entry(z);
        if (z.t === 'pill') { const k = ST.RANGES[z.i][0]; if (k === this.range) return; this.range = k; window.SetProperty('HS.Khoang thong ke', k); this.zone = null; this.layout(); this.scroll.to(0, true); this.rehover(true); this.grow(); this.repaint(); }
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
        else if (name === 'cover') { [this.big, this.sq].forEach(c => { if (c) c.drop(a); }); const by = this.data.by; if (by) { const hit = new Set(); Object.keys(by).forEach(r => (by[r].people || []).forEach(o => { if (o.arts.indexOf(a) >= 0) hit.add(o.art); })); [this.round, this.mini].forEach(c => { if (c) c.dropIf(k => hit.has(k)); }); } }
        else if (name === 'now' || name === 'track') { this.mark(); this.repaint(); }
    }
}
