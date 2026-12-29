'use strict';
// Bia album: tu tim bia con thieu va cho chon bia khac khi bia sai (iTunes, Deezer, Cover Art Archive, hoac link anh tu Google Images).
// Anh luu trong thu muc cau hinh cua giao dien. Chi ghi vao file nhac khi nguoi dung bam Save to music files va xac nhan (COV.embed).
const COV = {
    DIR: (fb.ProfilePath || '') + 'hiep-streaming\\covers\\', PROP: 'HS.Tu tim bia', RETRY: 30 * 864e5, GAP: 3500,
    map: {},            // khoa bia -> { f: ten file } | { t: luc tim ma khong thay } | { off: 1 } (dung bia goc)
    owner: false,       // chi panel noi dung duoc tim va ghi danh muc
    on: !!window.GetProperty('HS.Tu tim bia', true), queue: [], busy: false, timer: 0, seen: new Set(),
    load() {
        try { const s = utils.FileExists(COV.DIR + 'index.json') ? utils.ReadTextFile(COV.DIR + 'index.json', 65001) : ''; if (s) COV.map = JSON.parse(s.replace(/^\uFEFF/, '')); }
        catch (e) { console.log('HS covers: ' + e); COV.map = {}; }
    },
    /** Doi muc cua mot khoa, ghi lai va bao cac panel khac. */
    set(key, entry, quiet) {
        const old = COV.map[key]; COV.map[key] = entry;
        utils.WriteTextFile(COV.DIR + 'index.json', JSON.stringify(COV.map), false);
        window.NotifyOthers('hs_cover', JSON.stringify([key, entry, !!quiet]));
        if (!quiet) HS.host.emit('cover', key);
        if (old && old.f && old.f !== entry.f) setTimeout(() => { try { utils.RemovePath(COV.DIR + old.f); } catch (e) { } }, 8000);
    },
    received(info) { const [k, e, quiet] = JSON.parse(info); COV.map[k] = e; if (!quiet) HS.host.emit('cover', k); },
    setAuto(on) { COV.on = on; window.SetProperty(COV.PROP, on); if (!on) COV.queue = []; else COV.seen.clear(); },

    // ---------- Tim ----------
    tf: fb.TitleFormat('[%album artist%]|[%album%]|[%title%]|[%artist%]'),
    fold(s) { return ctFold(s).replace(/[^a-z0-9\u0370-\uffff]+/g, ' ').trim(); },
    /** Bo phan phu kieu "(Live)", "[FLAC 24-96]", "- EP". */
    clean(s) { return String(s || '').replace(/[\[({][^\])}]*[\])}]/g, ' ').replace(/\s-\s(ep|single)$/i, '').replace(/[_|]+/g, ' ').replace(/\s+/g, ' ').trim(); },
    info(h) {
        const p = COV.tf.EvalWithMetadb(h).split('|'), album = p[1], artist = /^various/i.test(p[0]) ? '' : p[0] || p[3];
        const name = COV.clean(album || p[2]) || p[2];
        // Nhieu ca si: chi tim voi nguoi dau; khong thay thi tim rieng ten album / bai
        return { artist, album, title: p[2], song: !album, query: COV.clean(artist.split(';')[0] + ' ' + name) || name, again: name };
    },
    async json(url, headers) {
        const r = await http.RequestAsync(url, { Timeout: 15000, Headers: headers || {} }).Result;
        if (r.Status !== 200) throw new Error('HTTP ' + r.Status);
        return JSON.parse(r.Body);
    },
    async itunes(q, song, country) {
        const j = await COV.json('https://itunes.apple.com/search?media=music&limit=15&entity=' + (song ? 'song' : 'album') + '&country=' + country + '&term=' + encodeURIComponent(q));
        const at = (u, n) => u.replace(/\/\d+x\d+bb[^\/]*$/, '/' + n + 'x' + n + 'bb.jpg');
        return j.results.filter(r => r.artworkUrl100).map(r => ({ name: song ? r.trackName : r.collectionName, album: r.collectionName, artist: r.artistName, thumb: at(r.artworkUrl100, 300), full: at(r.artworkUrl100, 1200), from: 'iTunes' }));
    },
    async deezer(q, song) {
        const j = await COV.json('https://api.deezer.com/search/' + (song ? 'track' : 'album') + '?limit=15&q=' + encodeURIComponent(q));
        return (j.data || []).map(r => ({ r, a: song ? r.album : r })).filter(o => o.a && o.a.cover_xl).map(o => ({ name: o.r.title, album: o.a.title, artist: o.r.artist.name, thumb: o.a.cover_medium, full: o.a.cover_xl, from: 'Deezer' }));
    },
    /** Cover Art Archive (kho bia cua MusicBrainz), chi co album. */
    async archive(q, song) {
        if (song) return [];
        const get = () => COV.json('https://musicbrainz.org/ws/2/release-group?fmt=json&limit=12&dismax=true&query=' + encodeURIComponent(q), { 'User-Agent': 'foobar2000-cover-search/1.0 (JSplitter)' });
        const j = await get().catch(() => new Promise(r => setTimeout(r, 1500)).then(get));      // may chu hay bao ban, thu lai mot lan
        const f = COV.fold(q), who = r => (r['artist-credit'] || []).map(a => a.name).join(', ');
        const at = (id, n) => 'https://coverartarchive.org/release-group/' + id + '/front-' + n;
        return (j['release-groups'] || []).filter(r => { const a = COV.fold(who(r)); return (a && f.indexOf(a) >= 0) || COV.fold(r.title) === f; }).map(r => ({ name: r.title, album: r.title, artist: who(r), thumb: at(r.id, 250), full: at(r.id, 1200), from: 'Cover Art Archive' }));
    },
    /** Link anh nguoi dung chep tu trinh duyet; nhan ca link trang ket qua cua Google. */
    link(s) {
        s = String(s || '').trim(); const m = /[?&]imgurl=([^&]+)/.exec(s);
        if (m) try { s = decodeURIComponent(m[1]); } catch (e) { return ''; }
        return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
    },
    /** Tat ca bia tim duoc, bo anh trung. Loi chi khi khong noi nao tra loi. */
    async search(q, song) {
        let bad = 0; const no = e => { bad++; console.log('HS covers: ' + e); return []; };
        const got = await Promise.all([COV.itunes(q, song, 'VN').then(l => l.length ? l : COV.itunes(q, song, 'US')).catch(no), COV.deezer(q, song).catch(no), COV.archive(q, song).catch(no)]);
        if (bad >= (song ? 2 : 3)) throw new Error('offline');
        const out = [], seen = {};
        for (let i = 0; i < Math.max(...got.map(l => l.length)); i++) got.map(l => l[i]).forEach(c => { if (c && !seen[c.full]) { seen[c.full] = 1; out.push(c); } });
        return out;
    },
    /** Tim theo nghe si + ten; khong co gi thi tim rieng ten. Tra ve { q, list }. */
    async find(n) {
        const list = await COV.search(n.query, n.song);
        return list.length || n.again === n.query ? { q: n.query, list } : { q: n.again, list: await COV.search(n.again, n.song) };
    },
    /** Bia nay chac chan la cua bai / album do: trung ten va trung nghe si. */
    sure(c, n) {
        const f = COV.fold, artist = f(c.artist), name = f(COV.clean(c.name));
        if (!artist || !name) return false;
        if (n.song) { const all = ' ' + f(n.artist + ' ' + n.title) + ' '; return name.length > 3 && all.indexOf(' ' + name + ' ') >= 0 && all.indexOf(' ' + artist + ' ') >= 0; }
        const mine = f(n.artist);
        return name === f(COV.clean(n.album)) && !!mine && (mine.indexOf(artist) >= 0 || artist.indexOf(mine) >= 0);
    },
    /** Tai anh ve va dung lam bia cho khoa. */
    async use(key, c) {
        let n = 5381; for (let i = 0; i < key.length; i++) n = (n * 33 ^ key.charCodeAt(i)) >>> 0;
        const file = n.toString(36) + '-' + Date.now().toString(36) + '.jpg';
        await http.DownloadAsync(c.full, COV.DIR + file, { Timeout: 30000 }).Result;
        if (!await GX.LoadImageAsyncV2(window.ID, COV.DIR + file)) { utils.RemovePath(COV.DIR + file); throw new Error('Not an image'); }
        COV.set(key, { f: file });
    },

    // ---------- Nhung bia vao file nhac ----------
    /** Cac file nhac cung khoa bia (cung thu muc, cung album) voi h; bo qua cue, iso, file nen. Bo ca wav (dem vao .wav): anh nam trong khuc id3 moi, foobar se doc khuc do va khong thay ten bai cu nua. */
    files(key, h) {
        const seen = new Set(), out = [], put = q => { const p = q.RawPath, k = p.toLowerCase(); if (!/^file:/i.test(p) || /\.(cue|iso|zip|rar|7z)$/i.test(p) || seen.has(k)) return; seen.add(k); if (/\.(wav|w64)$/i.test(k)) out.wav++; else out.push(q); }; out.wav = 0;
        const add = l => { if (l && l.Count) TF.artKey.EvalWithMetadbs(l).forEach((k, i) => { if (k === key) put(l[i]); }); }, pl = plman.ActivePlaylist;
        put(h); add(fb.GetLibraryItems()); if (pl >= 0) add(plman.GetPlaylistItems(pl)); return out;
    },
    /** Anh da tai cua khoa: jpg, png giu nguyen tung byte; kieu khac (webp...) nhieu may khong doc duoc nen doi sang jpg. */
    async picture(file) {
        const path = COV.DIR + file, img = await GX.LoadImageAsyncV2(window.ID, path), b = utils.ReadBinaryFile(path); if (!img || !b) throw new Error('No picture');
        return { path, img, size: b.length, raw: (b[0] === 0xFF && b[1] === 0xD8) || (b[0] === 0x89 && b[1] === 0x50) };
    },
    /** Bia truoc nam trong file; null neu khong co. (Kieu no_load khong bao duong dan cho anh nhung, nen luon phai nap anh.) */
    async inner(q) { try { const r = await utils.GetAlbumArtAsyncV2(window.ID, q, 0, false, true, false); return r && r.image || null; } catch (e) { return null; } },
    /** Dau van tay cua anh: co anh va mau cua 8 x 8 o. */
    print(img) { return { w: img.Width, h: img.Height, px: img.Resize(8, 8, 2).GetPixelData('rgb24') }; },
    alike(a, b) { if (a.w !== b.w || a.h !== b.h) return false; let d = 0; for (let i = 0; i < 192; i++) d += Math.abs(a.px[i] - b.px[i]); return d / 192 < 6; },
    /** Ghi anh lam Front cover cua cac file, roi doc lai tung file cho chac: lenh ghi chay nen va khong bao ket qua. Tra ve cac bai khong ghi duoc. */
    async embed(files, pic, tell) {
        const l = fb.CreateHandleList(), pause = ms => new Promise(r => setTimeout(r, ms)); files.forEach(q => l.Add(q));
        if (!(pic.raw ? l.AttachImage(pic.path, 0) : l.AttachImage2(pic.img, 0, 0, 92))) return files.slice();
        const want = COV.print(pic.img), end = Date.now() + Math.max(COV.PATIENCE, files.length * 3000); let left = files.slice(); await pause(COV.STEP);
        for (;;) {
            const rest = []; for (const q of left) { const im = await COV.inner(q); if (!im || !COV.alike(COV.print(im), want)) rest.push(q); }
            left = rest; tell(files.length - left.length); if (!left.length || Date.now() > end) return left; await pause(COV.STEP);
        }
    },
    STEP: 1200, PATIENCE: 30000,

    // ---------- Tu tim bia con thieu ----------
    missing(h) {
        if (!COV.owner) return;
        if (!COV.on || !/^file:/i.test(h.RawPath)) return;
        const key = HS.artKey(h), e = COV.map[key];
        if (COV.seen.has(key) || (e && (e.f || e.off || Date.now() - e.t < COV.RETRY))) return;
        COV.seen.add(key); COV.queue.push([key, h]); if (COV.queue.length > 40) COV.seen.delete(COV.queue.shift()[0]);
        COV.next();
    },
    next() {
        if (COV.busy || COV.timer || !COV.queue.length) return;
        COV.busy = true; const [key, h] = COV.queue.pop();       // moi thay truoc
        COV.auto(key, h).catch(e => console.log('HS covers: ' + e)).then(() => { COV.busy = false; COV.timer = setTimeout(() => { COV.timer = 0; COV.next(); }, COV.GAP); });
    },
    async auto(key, h) {
        const n = COV.info(h); if (!n.query) return;
        for (const c of (await COV.find(n)).list.filter(r => COV.sure(r, n)).slice(0, 3)) {
            try { await COV.use(key, c); return; } catch (e) { console.log('HS covers: ' + e); }      // anh nay khong tai duoc: thu anh ke
        }
        COV.set(key, { t: Date.now() }, true);
    }
};
if (typeof http !== 'undefined') {
    COV.load();
    const native = HS.art; HS.thumb.own = h => { const e = COV.map[HS.artKey(h)]; return e && e.f ? COV.DIR + e.f : ''; };
    HS.art = function (h, id) {
        if (id) return native(h, id);
        const e = COV.map[HS.artKey(h)], own = e && e.f ? GX.LoadImageAsyncV2(window.ID, COV.DIR + e.f).catch(() => null) : Promise.resolve(null);
        return own.then(img => img || native(h, 0)).then(img => { if (!img) COV.missing(h); return img; });
    };
}

/** Hop chon bia: hien cac bia tim duoc tren mang, bam mot cai de dung. */
class CoverPicker extends Component {
    constructor() { super(); this.area = null; this.h1 = null; this.key = ''; this.list = []; this.state = ''; this.ticket = 0; this.hotId = ''; this.scroll = new Scroller(this); this.box = { x: 0, y: 0, w: 0, h: 0 }; this.btns = []; this.shot = this.glass = null; this.glassAt = ''; this.emb = null; }
    setArea(x, y, w, h) { this.area = { x, y, w, h }; if (this.h1) this.setBounds(x, y, w, h); }
    /** emb: vao thang buoc ghi bia vao file nhac. */
    open(h, emb) {
        if (!h) return;
        if (HS.hist) HS.hist.touch(); this.h1 = h; this.key = HS.artKey(h); const n = this.n = COV.info(h), a = this.area; if (!(this.w > 0)) this.shot = HS.frost.take();
        this.emb = null; this.setBounds(a.x, a.y, a.w, a.h); setFocusTo(this); if (emb && this.own()) this.embed(); else this.find(n.query, n);
    }
    /** Ten file anh nguoi dung da chon (hoac tu tim) cho album nay. */
    own() { const e = COV.map[this.key]; return e && e.f || ''; }
    // ---------- Buoc xac nhan ghi vao file nhac ----------
    async embed() {
        const t = ++this.ticket, m = this.emb = { files: COV.files(this.key, this.h1), pic: null, bmp: null, had: -1, busy: 0, done: 0 }; this.list = []; this.state = ''; this.hotId = ''; this.scroll.to(0, true); this.layout(); this.repaint();
        try { m.pic = await COV.picture(this.own()); } catch (e) { console.log('HS covers: ' + e); if (t === this.ticket) this.say('This cover could not be read. Pick it again, then save it.'); return; }
        if (t !== this.ticket) return; if (!m.files.length) { this.say(m.files.wav ? 'WAV files cannot hold a cover without hiding their song names, so nothing was changed.' : 'These songs are inside an ISO, a cue sheet or an archive, so a cover cannot be saved in them.'); return; }
        m.bmp = HS.coverBitmap(m.pic.img, S(148), S(8)); this.layout(); this.repaint();
        let had = 0; for (const q of m.files) { if (await COV.inner(q)) had++; if (t !== this.ticket) return; } m.had = had; this.repaint();
    }
    async save(files) {
        const m = this.emb, t = this.ticket, name = this.n.album || this.n.title; if (!m || !m.pic || m.busy) return; m.busy = files.length; this.layout(); this.repaint();
        let bad = files; try { bad = await COV.embed(files, m.pic, n => { m.done = n; if (t === this.ticket) this.repaint(); }); } catch (e) { console.log('HS covers: ' + e); }
        if (t === this.ticket) this.close(); const n = files.length, k = n - bad.length;
        HS.host.emit('toast', { text: !bad.length ? 'Cover saved in ' + (n > 1 ? n + ' songs of ' + name : TF.title.EvalWithMetadb(files[0])) : (k ? 'Cover saved in ' + k + ' of ' + n + ' songs. ' : 'The cover could not be saved. ') + 'Not written: ' + TF.title.EvalWithMetadb(bad[0]) + (bad.length > 1 ? ' and ' + (bad.length - 1) + ' more' : '') });
    }
    paintEmbed(gr, dim) {
        const m = this.emb, g = this.grid, d = S(148), n = m.files.length, x = g.x + d + S(20), w = g.x + g.w - x, many = n > 1, line = (s, y, h, f, c) => gr.GdiDrawText(s, f, c, x, g.y + y, w, h, DT.WRAP);
        if (m.bmp) gr.DrawImage(m.bmp, g.x, g.y + S(4), d, d, 0, 0, m.bmp.Width, m.bmp.Height); else roundRect(gr, g.x, g.y + S(4), d, d, S(8), RGBA(255, 255, 255, 18));
        if (m.busy) { line('Saving… ' + m.done + ' of ' + m.busy, S(4), S(24), TYPE.bodyBold(), T.text); line('You can close this window. A message shows when it is done.', S(32), S(44), TYPE.body(), dim); return; }
        line('This picture goes inside ' + (many ? 'these ' + n + ' songs' : 'this song') + ' as the front cover, so other players and phones show it too.', S(2), S(64), TYPE.body(), T.text);
        if (m.pic) line(m.pic.img.Width + ' × ' + m.pic.img.Height + '. ' + (many ? 'Each file' : 'The file') + ' grows by about ' + (m.pic.size < 1048576 ? Math.max(1, Math.round(m.pic.size / 1024)) + ' KB.' : (m.pic.size / 1048576).toFixed(1) + ' MB.') + (m.files.wav ? ' WAV files are left out.' : ''), S(68), S(22), TYPE.small(), dim);
        line(m.had === 0 ? (many ? 'None of them has' : 'It does not have') + ' a front cover inside yet.' : (m.had > 0 && many ? m.had + ' of them already have a front cover inside. It' : m.had > 0 ? 'It already has a front cover inside. That one' : 'A front cover already inside') + ' will be replaced for good; Undo cannot bring it back.', S(94), S(62), TYPE.small(), m.had === 0 ? dim : RGB(255, 196, 120));
    }
    close() { if (HS.hist) HS.hist.touch(); this.ticket++; this.h1 = this.emb = null; this.list = []; this.hotId = ''; this.shot = this.glass = null; this.glassAt = ''; this.setBounds(0, 0, 0, 0); window.SetCursor(32512); if (HS.host.focused === this) setFocusTo(HS.host.items[0]); window.Repaint(); }
    /** n: lan tim dau, duoc phep tu rut gon tu khoa. */
    async find(q, n) {
        const t = ++this.ticket; this.emb = null; this.q = q; this.list = []; this.state = 'Searching…'; this.scroll.to(0, true); this.layout(); this.repaint();
        let found;
        try { if (n) { const r = await COV.find(n); found = r.list; if (t === this.ticket) this.q = r.q; } else found = await COV.search(q, this.n.song); } catch (e) { if (t === this.ticket) { this.state = 'Could not reach the cover services. Check your connection, then search again.'; this.repaint(); } return; }
        if (t !== this.ticket) return;
        this.list = found; this.state = found.length ? '' : 'No covers found for these words. Search again with fewer words, or look on Google Images.';
        this.layout(); this.repaint();
        found.forEach((c, i) => this.thumb(c, i, t));
    }
    async thumb(c, i, t) {
        const f = COV.DIR + 'tmp-' + t + '-' + i + '.jpg';
        try {
            await http.DownloadAsync(c.thumb, f, { Timeout: 15000 }).Result;
            const img = await GX.LoadImageAsyncV2(window.ID, f);
            if (img && t === this.ticket) { c.img = HS.coverBitmap(img, this.size, S(6)); this.repaint(); }
        } catch (e) { if (t === this.ticket) { this.list = this.list.filter(o => o !== c); this.layout(); this.repaint(); } }       // muc nay khong co anh
        try { utils.RemovePath(f); } catch (e) { }
    }
    async pick(c) {
        const t = ++this.ticket, was = this.h1; this.state = 'Saving…'; this.list = []; this.layout(); this.repaint();
        try { await COV.use(this.key, c); if (t === this.ticket) this.close(); const h = this.h1 || was; HS.host.emit('toast', { text: 'Cover changed for ' + (this.n.album || this.n.title), label: 'Save to music files', act: () => this.open(h, true) }); }
        catch (e) { console.log('HS covers: ' + e); if (t === this.ticket) { this.state = 'This picture could not be downloaded. Pick another one.'; this.repaint(); } }
    }
    /** Hang nut duoi cung, tu xuong dong khi hep; ghi lai chieu cao vao this.foot. */
    buttons(x0, w) {
        let x = x0, y = 0;
        const m = this.emb, k = m ? m.files.length : 0;
        const out = (m ? m.busy || !m.bmp ? [['cancel', 'Close']] : [['save', k > 1 ? 'Save to ' + k + ' songs' : 'Save to this song']].concat(k > 1 ? [['one', 'This song only']] : [], [['cancel', 'Cancel']])
            : [['again', 'Search again'], ['google', 'Google Images'], ['paste', 'Paste image link'], ['orig', 'Use original cover']].concat(this.own() ? [['embed', 'Save to music files']] : [])).map(([id, label]) => {
            const bw = Math.min(w, ctTextWidth(label, TYPE.smallBold()) + S(32));
            if (x > x0 && x + bw > x0 + w) { x = x0; y += S(42); }
            const r = { id, label, x, y, w: bw, h: S(34) }; x += bw + S(8); return r;
        });
        this.foot = y + S(68); return out;
    }
    layout() {
        if (this.w <= 0) return;
        const w = Math.min(S(700), this.w - S(32)), h = Math.min(this.emb ? S(330) : S(600), this.h - S(32)), b = this.box = { x: this.x + Math.round((this.w - w) / 2), y: this.y + Math.round((this.h - h) / 2), w, h }, p = S(24);
        this.grid = { x: b.x + p, y: b.y + S(84), w: b.w - 2 * p, h: 1 };
        this.buttons(b.x + p, b.w - 2 * p); this.grid.h = Math.max(1, b.h - S(84) - this.foot);
        const gap = S(16), cols = Math.max(1, Math.floor((this.grid.w + gap) / (S(144) + gap)));
        this.cols = cols; this.size = Math.floor((this.grid.w - S(8) - gap * (cols - 1)) / cols); this.pitch = this.size + gap; this.cellH = this.size + S(64);
        this.scroll.set(Math.ceil(this.list.length / cols) * this.cellH, this.grid.h, { x: b.x + b.w - S(14), y: this.grid.y, w: S(12), h: this.grid.h });
        this.btns = this.buttons(b.x + p, b.w - 2 * p); const down = b.y + b.h - this.foot + S(16); this.btns.forEach(r => { r.y += down; });
        this.btns.push({ id: 'close', x: b.x + b.w - S(52), y: b.y + S(16), w: S(36), h: S(36) });
        // Kinh mo: chi dung khi anh chup con khop co khung; doi co khung thi ve nen dac
        const at = this.shot && this.shot.w === window.Width && this.shot.h === window.Height ? [b.x, b.y, b.w, b.h].join() : ''; if (at === this.glassAt) return;
        this.glassAt = at; this.glass = at ? HS.frost.card(this.shot, b.x, b.y, b.w, b.h, S(14), T.raised, 214) : null;
    }
    cell(i) { return { x: this.grid.x + (i % this.cols) * this.pitch, y: this.grid.y + Math.floor(i / this.cols) * this.cellH - this.scroll.offset, w: this.size, h: this.cellH }; }
    paint(gr) {
        const b = this.box, g = this.grid, p = S(24);
        gr.FillSolidRect(this.x, this.y, this.w, this.h, RGBA(0, 0, 0, 150));
        const dim = ctDim(T.hover); HS.shadow(gr, b.x, b.y, b.w, b.h, S(14)); if (this.glass) gr.DrawImage(this.glass, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); else roundRect(gr, b.x, b.y, b.w, b.h, S(14), T.raised); HS.rim(gr, b.x, b.y, b.w, b.h, S(14));
        const m = this.emb; text(gr, m ? 'Save cover to music files' : 'Choose a cover', TYPE.title(), T.text, b.x + p, b.y + S(18), b.w - 2 * p - S(40), S(32));
        text(gr, m ? this.n.album || this.n.title : 'Results for “' + this.q + '”', TYPE.small(), dim, b.x + p, b.y + S(50), b.w - 2 * p, S(20));
        if (this.state) gr.GdiDrawText(this.state, TYPE.body(), dim, g.x + S(40), g.y + Math.round(g.h * 0.4), g.w - S(80), S(72), DT.WRAP | 1);
        if (gr.PushClip) gr.PushClip(g.x - S(4), g.y, g.w + S(8), g.h); if (m) this.paintEmbed(gr, dim);
        this.list.forEach((c, i) => {
            const r = this.cell(i); if (r.y + r.h < g.y || r.y > g.y + g.h) return;
            const hot = this.hotId === 'c' + i, o = S(3);
            if (hot) roundRect(gr, r.x - o, r.y - o + S(3), r.w + 2 * o, r.w + 2 * o, S(8), T.accent);
            if (c.img) gr.DrawImage(c.img, r.x, r.y + S(3), r.w, r.w, 0, 0, c.img.Width, c.img.Height); else roundRect(gr, r.x, r.y + S(3), r.w, r.w, S(6), RGBA(255, 255, 255, 18));
            text(gr, c.album || c.name, TYPE.name(), T.text, r.x, r.y + r.w + S(10), r.w, S(22));
            text(gr, c.artist + ', ' + c.from, TYPE.small(), dim, r.x, r.y + r.w + S(32), r.w, S(18));
        });
        if (gr.PopClip) gr.PopClip();
        this.scroll.paint(gr);
        this.btns.forEach(r => {
            const hot = this.hotId === r.id;
            if (r.id === 'close') { if (hot) circle(gr, r.x, r.y, r.w, RGBA(255, 255, 255, 30)); icon(gr, ICON.clear, 14, hot ? T.text : dim, r.x, r.y, r.w, r.h); return; }
            const main = r.id === 'save'; roundRect(gr, r.x, r.y, r.w, r.h, Math.floor(r.h / 2), main ? hot ? mix(T.accent, T.text, 0.2) : T.accent : RGBA(255, 255, 255, hot ? 52 : 28));
            text(gr, r.label, TYPE.smallBold(), main ? T.rail : T.text, r.x, r.y, r.w, r.h, DT.C);
        });
    }
    at(x, y) {
        const b = this.btns.find(r => inBox(r, x, y)); if (b) return b.id;
        if (inBox(this.grid, x, y)) { const i = this.list.findIndex((c, k) => { const r = this.cell(k); return inBox({ x: r.x, y: r.y, w: r.w, h: r.w + S(52) }, x, y); }); if (i >= 0) return 'c' + i; }
        return inBox(this.box, x, y) ? '' : 'out';
    }
    move(x, y) { const s = this.scroll.move(x, y), z = s ? '' : this.at(x, y); window.SetCursor(z && z !== 'out' ? 32649 : 32512); if (z !== this.hotId) { this.hotId = z; this.repaint(); } }
    leave() { if (this.hotId) { this.hotId = ''; this.repaint(); } }
    down(x, y) { this.press = this.scroll.down(x, y) ? null : this.at(x, y); }
    up(x, y) {
        if (this.scroll.up()) return;
        const z = this.at(x, y); if (!z || z !== this.press) return; this.press = null;
        if (z === 'close' || z === 'cancel' || z === 'out') this.close();
        else if (z === 'orig') { COV.set(this.key, { off: 1 }); this.close(); HS.host.emit('toast', { text: 'Using the original cover' }); }
        else if (z === 'again') this.ask(); else if (z === 'embed') this.embed(); else if (z === 'save') this.save(this.emb.files); else if (z === 'one') this.save(this.emb.files.slice(0, 1));
        else if (z === 'google') this.google();
        else if (z === 'paste') this.paste();
        else this.pick(this.list[+z.slice(1)]);
    }
    ask() { let q = ''; try { q = utils.InputBox(window.ID, 'Artist and album', 'Find cover', this.q, true); } catch (e) { return; } if (q && q.trim()) this.find(q.trim()); }
    say(s) { this.ticket++; this.emb = null; this.list = []; this.state = s; this.scroll.to(0, true); this.layout(); this.repaint(); }
    google() {
        utils.Run('https://www.google.com/search?udm=2&q=' + encodeURIComponent(this.q + (this.n.song ? '' : ' album cover')));
        this.say('In your browser, open a picture, right-click it and choose “Copy image address”. Then press “Paste image link” here.');
    }
    paste() {
        let s = ''; try { s = utils.GetClipboardText(); } catch (e) { }
        const url = COV.link(s); if (url) this.pick({ full: url }); else this.say('The clipboard has no picture link. In your browser, open a picture, right-click it and choose “Copy image address”.');
    }
    wheel(step) { this.scroll.by(-step * S(90)); }
    keyDown(vk) { if (vk === 0x1B) this.close(); else if (vk === 0x0D && !this.emb) this.ask(); }
    event(name, h) { if (name === 'pick') this.open(h); else if (name === 'embed') this.open(h, true); else if (name === 'locate' && this.h1) this.close(); }
}

/** Xem bia co lon trong khung giua: bia truoc, bia sau, dia, nghe si. Bam bat ky dau hoac Esc de dong. */
const VIEW_ART = [[0, 'Front cover'], [1, 'Back cover'], [2, 'Disc'], [4, 'Artist']];
class CoverView extends Component {
    constructor() { super(); this.area = null; this.h1 = null; this.key = ''; this.list = []; this.idx = 0; this.ticket = 0; this.k = 1; this.hotId = ''; this.done = false; }
    setArea(x, y, w, h) { this.area = { x, y, w, h }; if (this.h1) this.setBounds(x, y, w, h); }
    open(h) {
        const key = HS.artKey(h), a = this.area; if (this.h1 && key === this.key) { this.close(); return; }
        if (HS.hist) HS.hist.touch(); this.h1 = h; this.key = key; this.list = []; this.idx = 0; this.done = false; this.hotId = '';
        this.title = TF.album.EvalWithMetadb(h) || TF.title.EvalWithMetadb(h); this.artist = TF.artist.EvalWithMetadb(h);
        this.setBounds(a.x, a.y, a.w, a.h); setFocusTo(this);
        this.k = 0; HS.animate('view', dt => { this.k = Math.min(1, this.k + dt / 0.15); this.repaint(); return this.k < 1; });
        this.load(h, ++this.ticket); this.repaint();
    }
    /** Bia rieng cua playlist (PlaylistFace): mot anh da co san. */
    openFace(f) {
        if (!f.base) return; const a = this.area; if (HS.hist) HS.hist.touch(); this.h1 = f; this.key = ''; this.list = [{ img: f.base, label: 'Playlist cover', bmp: null }]; this.idx = 0; this.done = true; this.hotId = ''; this.title = f.name; this.artist = '';
        this.ticket++; this.setBounds(a.x, a.y, a.w, a.h); setFocusTo(this); this.k = 0; HS.animate('view', dt => { this.k = Math.min(1, this.k + dt / 0.15); this.repaint(); return this.k < 1; }); this.fit(); this.repaint();
    }
    async load(h, t) {
        for (const [id, label] of VIEW_ART) {
            const img = await HS.art(h, id); if (t !== this.ticket) return;
            if (img) { this.list.push({ img, label, bmp: null }); this.fit(); this.repaint(); }
        }
        this.done = true; this.repaint();
    }
    close() { if (HS.hist) HS.hist.touch(); this.ticket++; HS.stopAnim('view'); this.h1 = null; this.list = []; this.setBounds(0, 0, 0, 0); window.SetCursor(32512); if (HS.host.focused === this) setFocusTo(HS.host.items[0]); window.Repaint(); }
    layout() {
        if (this.w <= 0) return;
        const side = this.w > S(560) ? S(72) : S(16), top = S(20), foot = S(76), d = S(40), my = this.y + Math.round((this.h - foot) / 2 - d / 2);
        this.room = { x: this.x + side, y: this.y + top, w: Math.max(1, this.w - 2 * side), h: Math.max(1, this.h - top - foot) };
        this.btn = { close: { x: this.x + this.w - d - S(16), y: this.y + S(16), w: d, h: d }, prev: { x: this.x + S(16), y: my, w: d, h: d }, next: { x: this.x + this.w - d - S(16), y: my, w: d, h: d } };
        this.list.forEach(s => { s.bmp = null; }); this.fit();
    }
    /** Thu nho dung mot lan cho anh dang xem, giu nguyen ty le. */
    fit() {
        const s = this.list[this.idx], r = this.room; if (!s || s.bmp || !r) return;
        const f = Math.min(r.w / s.img.Width, r.h / s.img.Height), w = Math.max(1, Math.round(s.img.Width * f)), h = Math.max(1, Math.round(s.img.Height * f));
        s.bmp = s.img.Resize(w, h, 7); s.box = { x: r.x + Math.round((r.w - w) / 2), y: r.y + Math.round((r.h - h) / 2), w, h };
    }
    go(d) { const n = this.list.length; if (n < 2) return; this.idx = (this.idx + d + n) % n; this.fit(); this.repaint(); }
    paint(gr) {
        gr.FillSolidRect(this.x, this.y, this.w, this.h, RGBA(8, 8, 9, Math.round(248 * this.k)));
        const s = this.list[this.idx], y = this.y + this.h - S(64);
        if (s && s.bmp) {
            const b = s.box; if (this.k === 1) HS.shadow(gr, b.x, b.y, b.w, b.h, S(4));
            gr.DrawImage(s.bmp, b.x, b.y, b.w, b.h, 0, 0, s.bmp.Width, s.bmp.Height, 0, Math.round(255 * this.k));
        } else text(gr, this.done ? 'No cover for this album yet' : 'Loading…', TYPE.body(), T.sub, this.x, this.y, this.w, this.h - S(76), DT.C);
        const w = this.w - S(32), x = this.x + S(16);
        text(gr, this.title + (this.artist ? ', ' + this.artist : ''), TYPE.name(), T.text, x, y, w, S(22), DT.C);
        if (s) text(gr, s.label + ', ' + s.img.Width + ' × ' + s.img.Height + (this.list.length > 1 ? ' (' + (this.idx + 1) + ' of ' + this.list.length + ')' : ''), TYPE.small(), T.sub, x, y + S(24), w, S(20), DT.C);
        this.button(gr, 'close', ICON.clear);
        if (this.list.length > 1) { this.button(gr, 'prev', ICON.prevPage); this.button(gr, 'next', ICON.nextPage); }
    }
    button(gr, id, glyph) { const b = this.btn[id], hot = this.hotId === id; circle(gr, b.x, b.y, b.w, hot ? T.text : RGBA(40, 40, 42, 220)); icon(gr, glyph, 14, hot ? T.rail : T.text, b.x, b.y, b.w, b.h); }
    at(x, y) { return ['close'].concat(this.list.length > 1 ? ['prev', 'next'] : []).find(k => inBox(this.btn[k], x, y)) || ''; }
    move(x, y) { const z = this.at(x, y); window.SetCursor(32649); if (z !== this.hotId) { this.hotId = z; this.repaint(); } }
    leave() { if (this.hotId) { this.hotId = ''; this.repaint(); } }
    down(x, y) { this.press = this.at(x, y); this.held = true; }
    dbl(x, y) { this.down(x, y); }
    up(x, y) {
        const z = this.at(x, y); if (!this.held || z !== this.press) { this.held = false; return; } this.held = false;
        if (z === 'prev') this.go(-1); else if (z === 'next') this.go(1); else this.close();
    }
    wheel(step) { this.go(step > 0 ? -1 : 1); }
    rightUp(x, y) { const h = this.h1, own = h && h.build; HS.popup(x, y, (own ? HS.look.items(plman.ActivePlaylist) : [{ t: 'Find another cover', f: () => HS.host.emit('pick', h) }].concat((e => e && e.f)(COV.map[this.key]) ? [{ t: 'Save cover to music files', f: () => { this.close(); HS.host.emit('embed', h); } }] : [])).concat([{ t: 'Close', f: () => this.close() }])); }
    keyDown(vk) { if (vk === 0x25) this.go(-1); else if (vk === 0x27) this.go(1); else if (vk === 0x1B || vk === 0x0D) this.close(); }
    event(name, h) {
        if (name === 'view') { if (h) this.open(h); else if (this.h1) this.close(); }
        else if (name === 'viewface') this.openFace(h);
        else if (name === 'look' && this.h1 && this.h1.build) this.close();
        else if (this.h1 && (name === 'pick' || name === 'nav' || (name === 'playlist_switch' && !(HS.hist && HS.hist.own())))) this.close();
        else if (this.h1 && name === 'cover' && h === this.key) { const t = this.h1; this.close(); this.open(t); }
    }
}
