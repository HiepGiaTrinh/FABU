'use strict';
/**
 * Bo mat rieng cua tung playlist: bia va mau, ghi trong looks.json theo GUID nen doi ten van dung.
 * Muc = { art: 'mix' (ghep tu cac album) | 'play' (bia bai dang phat) | 'heart' | 'file', f: ten file anh, c: ten mau }. Khong co muc: bia ghep, mau theo bia.
 */
HS.look = {
    FILE: (fb.ProfilePath || '') + 'hiep-streaming\\looks.json', DIR: (fb.ProfilePath || '') + 'hiep-streaming\\covers\\', map: null, task: -1, wait: null, pairs: {},
    COLORS: [['Red', 354, 0.62], ['Orange', 22, 0.7], ['Amber', 42, 0.7], ['Green', 142, 0.5], ['Teal', 178, 0.55], ['Blue', 212, 0.62], ['Indigo', 242, 0.6], ['Purple', 274, 0.55], ['Pink', 326, 0.6], ['Gray']],
    load() {
        if (this.map) return this.map; this.map = {};
        try { if (utils.FileExists(this.FILE)) this.map = JSON.parse(utils.ReadTextFile(this.FILE, 65001).replace(/^\uFEFF/, '')) || {}; } catch (e) { console.log('HS look: ' + e); }
        return this.map;
    },
    get(id) { return (id && this.load()[id]) || {}; },
    set(id, patch) {
        if (!id) return; const m = this.load(), was = m[id] || {}, e = Object.assign({}, was, patch); Object.keys(e).forEach(k => { if (!e[k]) delete e[k]; }); if (e.art !== 'file') delete e.f;
        if (Object.keys(e).length) m[id] = e; else delete m[id];
        try { utils.WriteTextFile(this.FILE, JSON.stringify(m), false); } catch (x) { console.log('HS look: ' + x); }
        window.NotifyOthers('hs_look', JSON.stringify([id, m[id] || null])); HS.host.emit('look', id);
        if (was.f && was.f !== e.f) setTimeout(() => { try { utils.RemovePath(this.DIR + was.f); } catch (x) { } }, 8000);      // anh cu do chinh giao dien chep vao day
    },
    received(info) { const [id, e] = JSON.parse(info), m = this.load(); if (e) m[id] = e; else delete m[id]; HS.host.emit('look', id); },
    /** Kieu bia dang dung. */
    mode(id, pl) { return this.get(id).art || (HS.fav && pl === HS.fav.pl ? 'heart' : 'mix'); },
    pairOf(name) { const c = this.COLORS.find(q => q[0] === name); if (!c) return null; return this.pairs[name] || (this.pairs[name] = c.length > 1 ? HS.huePair(c[1] / 360, c[2]) : HS.GREY); },
    /** Cham mau trong menu va thanh ben: tuoi hon mau chu cho de phan biet. */
    dotOf(name) { const c = this.COLORS.find(q => q[0] === name); return !c ? 0 : c.length > 1 ? hslToColour(c[1] / 360, Math.min(0.85, c[2] + 0.15), 0.6) : RGB(150, 148, 145); },
    /** Mau nguoi dung chon { accent, wash }, null neu de theo bia. */
    pair(id) { return this.pairOf(this.get(id).c); },
    dot(pl) { return this.dotOf(this.get(HS.plId(pl)).c); },
    /** Bia cua mot bai. Panel khong nap covers.js thi tu tra danh muc bia nguoi dung chon, de bia nho giong bia o khung giua. */
    art(h, px) {
        if (px) return HS.thumb.get(h, px); if (typeof COV !== 'undefined') return HS.art(h, 0); const f = this.ownFile(h); if (!f) return HS.art(h, 0);
        return GX.LoadImageAsyncV2(window.ID, f).then(im => im || HS.art(h, 0), () => HS.art(h, 0));
    },
    ownFile(h) {
        const t = HS.clock(), f = this.DIR + 'index.json';
        if (!this.own || t - this.ownAt > 4000) { this.ownAt = t; this.own = {}; try { if (utils.FileExists(f)) this.own = JSON.parse(utils.ReadTextFile(f, 65001).replace(/^\uFEFF/, '')) || {}; } catch (e) { console.log('HS look: ' + e); } }
        const e = this.own[HS.artKey(h)]; return e && e.f ? this.DIR + e.f : '';
    },
    /** Nguon bia cua playlist pl cho PlaylistFace.build, kem sig de biet khi nao phai lam lai. Cung cach chon voi phan dau playlist o khung giua. */
    source(pl, id) {
        const mode = this.mode(id, pl); if (mode === 'heart') return { heart: true, sig: mode }; if (mode === 'file') { const f = this.get(id).f; return { file: this.DIR + f, sig: mode + f }; }
        const l = plman.GetPlaylistItems(pl); let leads = [];
        if (l.Count && mode === 'play') { const at = fb.IsPlaying ? plman.GetPlayingItemLocation() : null, h = l[at && at.IsValid && at.PlaylistIndex === pl ? at.PlaylistItemIndex : 0]; leads = h ? [[HS.artKey(h), h]] : []; }
        else if (l.Count) {
            if (l.Count > 6000) l.RemoveRange(6000, l.Count - 6000);          // playlist chua ca thu vien: phan dau la du
            const m = new Map(); TF.artKey.EvalWithMetadbs(l).forEach((k, i) => { const q = m.get(k); if (q) q.n++; else m.set(k, { i, n: 1 }); });
            leads = Array.from(m).sort((a, b) => b[1].n - a[1].n || a[1].i - b[1].i).slice(0, 12).map(q => [q[0], l[q[1].i]]);
        }
        return { leads, sig: [mode].concat(leads.map(q => q[0])).join('\n') };
    },
    /** Hai muc menu Cover va Color cua playlist pl. */
    items(pl) {
        const id = HS.plId(pl), e = this.get(id), mode = this.mode(id, pl), fav = !!HS.fav && pl === HS.fav.pl, art = (t, k) => ({ t, on: mode === k, f: () => this.set(id, { art: k === (fav ? 'heart' : 'mix') ? '' : k, f: '' }) });
        return [
            { t: 'Cover', sub: [fav ? art('Red heart', 'heart') : null, art('From its albums', 'mix'), art('Playing track', 'play'), { t: 'Choose a picture…', on: mode === 'file', f: () => this.pick(id) }] },
            { t: 'Color', sub: [{ t: 'From the cover', on: !this.pairOf(e.c), f: () => this.set(id, { c: '' }) }].concat(this.COLORS.map(c => ({ t: c[0], dot: this.dotOf(c[0]), on: e.c === c[0], f: () => this.set(id, { c: c[0] }) }))) }
        ];
    },
    /** Mo hop chon file; pick.ps1 chep mot ban thu nho vao thu muc bia cua giao dien, anh goc khong bi dung toi. */
    pick(id) {
        if (this.task >= 0) return; const dir = (fb.ProfilePath || '') + 'hiep-streaming', f = 'look-' + Date.now().toString(36) + '.jpg';
        try { this.wait = { id, f }; this.task = utils.RunCmdAsync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', dir + '\\pick.ps1', '-Out', this.DIR + f], dir, 0, 600000); } catch (e) { this.task = -1; console.log('HS look: ' + e); }
    },
    picked(ok, out) {
        const w = this.wait; this.task = -1; this.wait = null; if (!w || /^NONE/m.test(out)) return;
        if (ok && /^SAVED/m.test(out)) this.set(w.id, { art: 'file', f: w.f }); else { console.log('HS look: ' + out.slice(0, 300)); HS.say('That picture could not be opened. Try a JPG or PNG.'); }
    }
};
HS.thumb.own = h => HS.look.ownFile(h);      // covers.js nap sau thi thay bang danh muc cua no
/** Chon anh lam hinh nen: chep hai ban (lon va nho) vao backgrounds, anh goc khong bi dung toi. */
HS.look.pickBack = function () {
    if (this.backTask >= 0) return; const dir = (fb.ProfilePath || '') + 'hiep-streaming', B = HS.bg, f = 'bg-' + Date.now().toString(36) + '.jpg';
    try {
        if (!utils.FileExists(B.DIR)) utils.CreateFolder(B.DIR); this.backFile = f;
        this.backTask = utils.RunCmdAsync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', dir + '\\pick.ps1', '-Out', B.DIR + f, '-Small', B.DIR + B.small(f), '-Max', '1920', '-Title', 'Choose a background picture'], dir, 0, 600000);
    } catch (e) { this.backTask = -1; console.log('HS background: ' + e); }
};
HS.look.pickedBack = function (ok, out) {
    this.backTask = -1; if (/^NONE/m.test(out)) return; const B = HS.bg, was = B.opt.f;
    if (!ok || !/^SAVED/m.test(out)) { console.log('HS background: ' + out.slice(0, 300)); HS.say('That picture could not be opened. Try a JPG or PNG.'); return; }
    B.send({ m: 'file', f: this.backFile }); if (was) setTimeout(() => [was, B.small(was)].forEach(q => { try { utils.RemovePath(B.DIR + q); } catch (e) { } }), 8000);      // ban cu do chinh giao dien chep vao day
};
HS.look.backTask = -1;
function on_run_cmd_async_done(id, ok, code, out, err) { const s = (out || '') + '\n' + (err || ''); if (id === HS.look.task) HS.look.picked(ok, s); else if (id === HS.look.backTask) HS.look.pickedBack(ok, s); }

/** Bia rieng cua mot playlist, dung mot lan o co 640 px roi thu nho theo cho ve. */
class PlaylistFace {
    constructor(sig, name, ready) { this.sig = sig; this.name = name; this.ready = ready; this.keys = []; this.base = undefined; this.tint = null; this.bmp = null; this.size = 0; }
    /** src: { heart } | { file } | { leads: [[khoa, bai]] }. n: canh ban goc (so chan); co n la bia nho, khong can tinh mau. */
    async build(src, n) {
        const N = n || PlaylistFace.N, H = N / 2; let base = null;
        try {
            if (src.heart) base = HS.heartTile(N);
            else if (src.file) { const im = await GX.LoadImageAsyncV2(window.ID, src.file); if (im) base = HS.coverBitmap(im, N, 0); }
            else {
                const got = []; this.keys = src.leads.map(l => l[0]);
                let lead = null; for (const l of src.leads) { const im = await HS.look.art(l[1], H); if (im) { got.push(HS.coverBitmap(im, H, 0)); lead = lead || l[1]; } if (got.length === 4) break; }
                if (got.length === 4) { base = GX.CreateImage(N, N); const g = base.GetGraphics(); got.forEach((b, i) => g.DrawImage(b, (i % 2) * H, (i >> 1) * H, H, H, 0, 0, b.Width, b.Height)); base.ReleaseGraphics(g); }
                else if (got.length) { const im = await HS.look.art(lead, N <= HS.thumb.N ? N : 0); base = im ? HS.coverBitmap(im, N, 0) : got[0]; }
            }
        } catch (e) { console.log('HS look: ' + e); }
        this.base = base; if (base && !n) this.tint = src.heart ? HS.huePair(352 / 360, 0.62) : HS.coloursFromImage(base); this.ready(this);
    }
    at(size, r) { if (!this.base) return this.base; if (this.size !== size) { this.size = size; this.bmp = HS.coverBitmap(this.base, size, r); } return this.bmp; }
}
PlaylistFace.N = 640;

/**
 * Bia nho cua cac playlist tren thanh ben. Chi lam cho hang dang hien, tung cai mot, ngoai luc ve; xong thi chi giu ban nho.
 * ready(): co bia moi, ve lai. busy(): dang cuon, khoan lam.
 */
class PlaylistThumbs {
    constructor(ready, busy) { this.ready = ready; this.busy = busy; this.map = new Map(); this.queue = []; this.job = null; this.timer = 0; this.turn = 0; this.size = 0; this.r = 0; }
    /** Goi dau moi lan ve: dat co anh va danh dau luot ve. */
    begin(size, r) { this.turn++; this.size = size; this.r = r; }
    /** Anh nho | null (playlist khong co bia nao) | undefined (dang cho). Bia cu van dua ra dung tam trong luc lam bia moi. */
    get(id, pl) {
        if (!id) return null; const mode = HS.look.mode(id, pl); let e = this.map.get(id);
        if (e) this.map.delete(id); else e = { bmp: undefined, sig: null, size: 0, keys: [], mode, old: true, queued: false, seen: 0 };
        this.map.set(id, e); e.seen = this.turn; if (e.mode !== mode) { e.mode = mode; e.old = true; }
        if ((e.old || e.size !== this.size) && !e.queued) { e.queued = true; this.queue.push(id); this._soon(this.job || this.map.size > 1 ? 30 : 250); }
        while (this.map.size > PlaylistThumbs.MAX) this.map.delete(this.map.keys().next().value);
        return e.bmp;
    }
    stale(id) { const e = this.map.get(id); if (e) e.old = true; }
    /** Bia cua album k vua doi. Tra ve true neu co bia nho phai lam lai. */
    cover(k) { let hit = false; this.map.forEach(e => { if (e.keys.indexOf(k) >= 0) { e.old = hit = true; e.sig = null; } }); if (hit) HS.look.own = null; return hit; }
    clear() { clearTimeout(this.timer); this.timer = 0; this.map.clear(); this.queue = []; this.job = null; }
    _soon(ms) { if (!this.timer && (!this.job || HS.clock() - this.job.t > 20000)) this.timer = setTimeout(() => { this.timer = 0; this._next(); }, ms); }
    _next() {
        this.job = null; if (this.queue.length && this.busy()) { this._soon(150); return; }
        while (this.queue.length) {
            const id = this.queue.shift(), e = this.map.get(id); if (!e) continue; e.queued = false; if (e.seen !== this.turn) continue;      // da cuon qua: bao gio hien lai moi lam
            try { if (this._make(id, e)) return; } catch (x) { e.old = false; e.size = this.size; e.bmp = e.bmp || null; console.log('HS thumbs: ' + x); }
        }
    }
    _make(id, e) {
        const pl = plman.FindByGUID(id); if (!(pl >= 0)) { this.map.delete(id); return false; }
        const src = HS.look.source(pl, id), size = this.size, r = this.r; e.old = false; if (e.sig === src.sig && e.size === size) return false;
        const job = this.job = { t: HS.clock() };
        new PlaylistFace(src.sig, '', f => {
            let b = null; try { b = f.at(size, r) || null; } catch (x) { console.log('HS thumbs: ' + x); } f.base = f.bmp = null;
            if (this.map.get(id) === e) { e.bmp = b; e.sig = src.sig; e.size = size; e.keys = f.keys; this.ready(); }
            if (this.job === job) { this.job = null; if (this.queue.length) this._soon(30); }
        }).build(src, size * 2);
        return true;
    }
}
PlaylistThumbs.MAX = 80;
