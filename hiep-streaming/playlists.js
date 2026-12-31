'use strict';
// Khung playlist o nua tren thanh ben: chon, sap xep bang keo, nhan bai / thu muc tha vao.
// Ten ngan thi xep hai cot de thay duoc nhieu playlist cung luc.

const PL = { NONE: -1, ADD: -2, HAND: 32649, ARROW: 32512, PROP_COVERS: 'HS.Bia nho trong danh sach playlist' };
/** Cho sang nhat cua nen thanh ben; k: do sang cua o chon / re chuot phu len, c: mau cua o do. */
const sideBg = (k, c) => mix(HS.bg.on ? HS.bg.top : HS.tone(0.75), c || mix(RGB(255, 255, 255), T.accent, 0.5), k || 0);
/** So bai, nam...: mo theo nen that nen bia sang hay toi deu doc duoc. lit: tren o dang sang. */
const sideDim = lit => { const bg = sideBg(lit ? 0.16 : 0); return lit ? ctDim(bg) : ctInk(bg + 'f', () => { let k = 0.46, c; do c = mix(T.text, bg, k); while (contrast(c, bg) < 4.5 && (k -= 0.03) > 0); return c; }); };
/** Ten trong thanh ben: sang hon chu phu, diu hon hang dang chon. Nen cang sang thi cang gan trang, van noi hon nam va so bai. */
const sideInk = () => { const bg = sideBg(); return ctInk(bg + 's', () => { const lim = 1.3 * contrast(sideDim(false), bg); let k = 0.6, c; do c = mix(SUB, T.text, k); while (contrast(c, bg) < lim && (k += 0.1) < 1.05); return c; }); };

/**
 * Go vai chu de nhay toi ten khop, khong can o tim kiem. Bo dau, bo hoa thuong; go lai cung mot chu thi sang ten ke tiep.
 * list: { count(), name(i), at(), go(i), far(khoa) -> bool, redraw() }
 */
class TypeAhead {
    constructor(list) { this.list = list; this.text = ''; this.miss = false; this.from = -1; this.timer = 0; }
    static fold(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase(); }
    end() { clearTimeout(this.timer); this.timer = 0; if (this.text || this.miss) { this.text = ''; this.miss = false; this.list.redraw(); } }
    /** Tra ve true neu phim da duoc dung. Bo go tieng Viet gui backspace xen giua nen phai nhan ca backspace. */
    char(code) {
        if (code === 8 ? !this.timer : code < 33 && !(code === 32 && this.text)) return false;
        if (!this.timer) { this.text = ''; this.from = this.list.at(); }
        this.text = code === 8 ? this.text.slice(0, -1) : this.text + String.fromCharCode(code);
        clearTimeout(this.timer); this.timer = setTimeout(() => this.end(), 1200);
        if (this.text) this.find();
        this.list.redraw();
        return true;
    }
    /** Dau ten truoc, roi dau tu, roi giua tu. skip: khong tinh dong start. */
    seek(key, start, skip) {
        const n = this.list.count(), inner = new RegExp('[^\\p{L}\\p{N}]' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u'); let word = -1, mid = -1;
        for (let k = skip ? 1 : 0; k < n + (skip ? 1 : 0); k++) {
            const i = (Math.max(0, start) + (start < 0 && skip ? k - 1 : k)) % n, s = TypeAhead.fold(this.list.name(i));
            if (s.startsWith(key)) return i;
            if (word < 0 && inner.test(s)) word = i;
            else if (mid < 0 && key.length > 1 && s.indexOf(key) >= 0) mid = i;
        }
        return word >= 0 ? word : mid;
    }
    find() {
        if (!this.list.count()) return;
        const key = TypeAhead.fold(this.text); if (!key) return;
        let i = this.seek(key, this.from, key.length === 1);
        if (i < 0 && key.length > 1 && key === key[0].repeat(key.length)) i = this.seek(key[0], this.list.at(), true);
        this.miss = i < 0 && !(this.list.far && key.length > 1 && this.list.far(key));
        if (i >= 0) this.list.go(i);
    }
    /** Nhan nho hien chu dang go, canh phai tai x. */
    paint(gr, side, x, y, h) {
        if (!this.text) return;
        const f = TYPE.smallBold(), s = this.miss ? this.text + '  no match' : this.text, w = Math.min(S(170), side._measure(s, f) + S(18)), b = S(22);
        roundRect(gr, x - w, y + Math.round((h - b) / 2), w, b, S(6), this.miss ? HS.lit(0.08) : withAlpha(T.accent, 48));
        text(gr, s, f, this.miss ? T.sub : T.accent, x - w, y, w, h, DT.C);
    }
}

/** Sap xep va don mot playlist. Moi viec mot buoc hoan tac; khong doi gi thi khong ghi buoc nao. Khong dung toi file nhac. */
const PT = {
    TEXT: [['Artist and album', 'artist and album', '%album artist%|%album%|$num(%discnumber%,3)|$num(%tracknumber%,4)|%title%'], ['Title', 'title', '%title%|%artist%']],
    added: fb.TitleFormat('$if2(%added%,%last_modified%)'), scan: 0,
    free(pl, action) { try { if (plman.IsAutoPlaylist(pl)) return false; } catch (e) { } return (plman.GetPlaylistLockedActions(pl) || []).indexOf(action) < 0; },
    keys(l) { const out = []; for (let i = 0; i < l.Count; i++) out.push(HS.fav.key(l[i])); return out; },
    sorts(pl, act) { return this.TEXT.map(s => ({ t: s[0], f: act(() => this.byText(pl, s)) })).concat([{ t: 'Date added', f: act(() => this.byDate(pl)) }, '-', { t: 'Reverse order', f: act(() => this.reverse(pl)) }, { t: 'Shuffle order', f: act(() => this.shuffle(pl)) }]); },
    byText(pl, s) {
        const l = plman.GetPlaylistItems(pl), c = l.Clone(), was = this.keys(l); c.OrderByFormat(fb.TitleFormat(s[2]), 1); if (this.keys(c).every((k, i) => k === was[i])) { this.still(pl); return; }
        this.change(pl, () => plman.SortByFormat(pl, s[2]), 'Sorted ' + HS.tracks(l.Count) + ' in “' + plman.GetPlaylistName(pl) + '” by ' + s[1]);
    },
    /** Moi nhat len dau, tinh toi phut: cac bai cung mot dot giu thu tu dang co. Khong biet ngay (YouTube) thi xuong cuoi. */
    byDate(pl) {
        const l = plman.GetPlaylistItems(pl), d = this.added.EvalWithMetadbs(l).map(v => /^\d/.test(v) ? v.slice(0, 16) : ''), o = d.map((v, i) => i).sort((a, b) => d[a] === d[b] ? a - b : d[a] < d[b] ? 1 : -1);
        this.order(pl, o, 'Sorted ' + HS.tracks(o.length) + ' in “' + plman.GetPlaylistName(pl) + '” by date added');
    },
    reverse(pl) { const n = plman.PlaylistItemCount(pl); this.order(pl, Array.from({ length: n }, (_, i) => n - 1 - i), 'Reversed ' + HS.tracks(n) + ' in “' + plman.GetPlaylistName(pl) + '”'); },
    shuffle(pl) {
        const o = Array.from({ length: plman.PlaylistItemCount(pl) }, (_, i) => i); for (let i = o.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)), t = o[i]; o[i] = o[k]; o[k] = t; }
        this.order(pl, o, 'Shuffled ' + HS.tracks(o.length) + ' in “' + plman.GetPlaylistName(pl) + '”');
    },
    still(pl) { HS.say('“' + plman.GetPlaylistName(pl) + '” is already in this order'); },
    /** o[k]: chi so cu cua bai se dung o cho k. */
    order(pl, o, text) { if (o.every((v, i) => v === i)) this.still(pl); else this.change(pl, () => plman.ReorderPlaylistItems(pl, o), text); },
    change(pl, f, text) { if (!this.free(pl, 'ReorderItems')) { HS.say('This playlist is locked'); return; } plman.UndoBackup(pl); if (f() === false) HS.say('“' + plman.GetPlaylistName(pl) + '” could not be sorted'); else HS.noteItems(pl, text); },
    take(pl, at, text) {
        if (!this.free(pl, 'RemoveItems')) { HS.say('This playlist is locked'); return; }
        plman.UndoBackup(pl); plman.ClearPlaylistSelection(pl); plman.SetPlaylistSelection(pl, at, true); plman.RemovePlaylistSelection(pl, false); HS.noteItems(pl, text);
    },
    /** Trung: cung duong dan va subsong; giu bai dau tien. */
    dupes(pl) {
        const seen = new Set(), at = [], name = plman.GetPlaylistName(pl); this.keys(plman.GetPlaylistItems(pl)).forEach((k, i) => { if (seen.has(k)) at.push(i); else seen.add(k); });
        if (at.length) this.take(pl, at, 'Removed ' + at.length + (at.length === 1 ? ' duplicate' : ' duplicates') + ' from “' + name + '”'); else HS.say('No duplicates in “' + name + '”');
    },
    /** File tren o dia hay thu muc chia se, duong dan khong co gi la; con lai (YouTube, file nen, duong dan qua dai, ten ket thuc bang cham hay dau cach) tra ve null: khong dam ket luan la mat. */
    local(h) { const m = /^file:\/\/((?:[A-Za-z]:|\\\\[^\\?.][^\\]*\\[^\\]+)\\)(.+)$/.exec(h.RawPath); return m && m[1].length + m[2].length < 250 && !/[ .](\\|$)/.test(m[2]) ? { root: m[1], path: m[1] + m[2] } : null; },
    dir(r) { try { return !!utils.IsDirectory(r); } catch (e) { return false; } },
    /** Tim file da mat, chia nhip de giao dien khong khung. O dia hay thu muc chia se vang mat thi thoi han. Thay du roi moi hoi, chi xoa dong trong playlist. ask(muc): mo menu hoi. */
    missing(pl, ask) {
        const id = HS.plId(pl), name = plman.GetPlaylistName(pl), l = plman.GetPlaylistItems(pl), n = l.Count, roots = new Set(), files = new Map(), bad = [], run = ++this.scan; let k = 0, all = 0;
        const away = r => HS.say(r + ' is not available, so nothing was removed'), lost = () => Array.from(roots).find(r => !this.dir(r));
        const step = () => {
            if (run !== this.scan) return; const t = HS.clock();
            for (; k < n && HS.clock() - t < 8; k++) {
                const h = l[k], f = this.local(h); if (!f) continue; if (!roots.has(f.root)) { if (!this.dir(f.root)) { away(f.root); return; } roots.add(f.root); }
                all++; if (!files.has(f.path)) files.set(f.path, utils.FileExists(f.path)); if (!files.get(f.path)) bad.push({ i: k, h });
            }
            if (k < n) { setTimeout(step, 10); return; }
            const r = lost(); if (r) { away(r); return; } if (!bad.length) { HS.say(all ? 'No missing files in “' + name + '”' : 'No files on this computer to check in “' + name + '”'); return; }
            ask([{ t: bad.length + ' of ' + all + (all === 1 ? ' file' : ' files') + ' not found', note: true }, '-', { t: 'Remove ' + HS.tracks(bad.length) + ' from the playlist', danger: true, f: () => {
                const p = plman.FindByGUID(id), now = p < 0 ? null : plman.GetPlaylistItems(p), q = lost(); if (q) { away(q); return; }
                if (!now || !bad.every(b => b.i < now.Count && now[b.i].Compare(b.h))) { HS.say('The playlist changed, so nothing was removed'); return; }
                this.take(p, bad.map(b => b.i), 'Removed ' + HS.tracks(bad.length) + ' with missing files from “' + name + '”');
            } }, { t: 'Keep them', f: () => { } }]);
        };
        HS.say('Checking the files in “' + name + '”'); setTimeout(step, 30);
    }
};

class PlaylistPane extends Component {
    /** side: thanh ben chua khung nay (muon phep do chu va o tim kiem). */
    constructor(side) {
        super();
        this.side = side; this.scroll = new Scroller(this);
        this.lists = [];                    // { id, name, count, label, labelW, nameW, dot }
        this.covers = !!HS.look && window.GetProperty(PL.PROP_COVERS, true) !== false; this.thumbTimer = 0;
        this.thumbs = HS.look ? new PlaylistThumbs(() => this.repaint(), () => this.scroll.moving) : null;
        this.active = -1; this.playing = -1;
        this.hot = PL.NONE; this.press = PL.NONE; this.pressAt = -1; this.px = 0; this.py = 0; this.mx = -1; this.my = -1;
        this.context = -1; this.drag = null; this.dragTimer = 0;
        this.drop = -1;                     // dang keo do ngang qua: chi so playlist, hoac lists.length = tao moi
        this.edge = {}; this.pin = null; this.onPin = false;     // pin: o ghim playlist dang phat, luon thay du danh sach cuon toi dau
        this.revealed = false; this.cols = 1; this.tally = true;     // tally: con cho cho so bai
        this.focused = false; this.pick = -1; this.goTimer = 0;     // pick: dong chon bang ban phim, dung mot nhip moi mo
        this.ahead = new TypeAhead({ count: () => this.lists.length, name: i => this.lists[i].name, at: () => this._cursor(), go: i => this._pick(i), redraw: () => this.repaint() });
        this._readLists();
    }

    // ---------- Bo cuc ----------
    rescale(f) { super.rescale(f); this.lists.forEach(p => { p.name = null; p.count = -1; }); this._readLists(); }
    get row() { return this.covers ? S(38) : S(36); }
    /** Phan truoc ten trong mot o: le, bia (hoac trai tim, cham mau). */
    _lead(p, i) { return this.covers ? S(46) : S(8) + (p.dot || i === HS.fav.pl ? S(20) : 0); }
    /** Hau het ten nam gon trong o rong cw; count: tinh ca so bai. */
    _fits(cw, count) { const n = this.lists.length; return this.lists.filter((p, i) => this._lead(p, i) + p.nameW + S(10) + (count ? p.labelW + S(10) : 0) <= cw).length >= n * 0.8; }
    /** Hai cot khi hau het ten vua nua chieu ngang; ten dai nhieu thi mot cot. So bai nhuong cho cho ten. Khung keo rong thi them cot, toi da 6, moi cot it nhat S(170) va du cho ca so bai. */
    _cols() {
        const cw = this._wide(2); if (cw < S(110) || this.lists.length < 6) return 1;
        for (let k = 6; k > 2; k--) if (this._wide(k) >= S(170) && this.lists.length >= k * 2 && this._fits(this._wide(k), true)) return k;
        return this._fits(cw, !this.covers) ? 2 : 1;
    }
    /** Be ngang mot cot khi chia k cot. */
    _wide(k) { return Math.floor((this.w - S(16) - S(6) * (k - 1)) / k); }
    _shape() { this.cols = this._cols(); this.tally = this.cols === 1 || this._fits(this._wide(this.cols), true); }
    /** Nen hang lot S(8) tu mep the, noi dung (bia, chu tieu de) canh S(16). */
    layout() {
        const x = this.x + S(16), w = Math.max(0, this.w - S(32));
        this.head = { x, y: this.y, w, h: S(36) };
        this.add = { x: x + w - S(23), y: this.y, w: S(34), h: S(34) };
        this._shape(); this._sync();
        if (!this.revealed && this.list.h > 0 && this.lists.length) { this.revealed = true; this.reveal(this.active, true); }
    }
    /** Playlist dang phat; dang dung thi la playlist dang mo. */
    get pinned() { const i = this.playing >= 0 ? this.playing : this.active; return i >= 0 && i < this.lists.length ? i : -1; }
    _sync() {
        const hd = this.head; if (!hd) return;
        const rows = Math.ceil(this.lists.length / this.cols), y = hd.y + S(38), room = Math.max(0, this.h - S(38)), ph = S(40), gap = S(6), x = this.x + S(8), w = Math.max(0, this.w - S(16));
        // Chi ghim khi danh sach dai hon khung: con khong thi playlist nao cung dang thay san
        this.pin = this.pinned >= 0 && rows * this.row + S(8) > room && room >= ph + gap + this.row * 2 ? { x, y, w, h: ph } : null;
        const top = this.pin ? ph + gap : 0, l = this.list = { x, y: y + top, w, h: room - top };
        this.scroll.set(rows ? rows * this.row + S(8) : 0, l.h, { x: this.x + this.w - S(12), y: l.y, w: S(14), h: l.h });      // thanh cuon nam trong le, khong cham nen hang
    }
    get _cw() { return this.cols === 1 ? this.list.w : Math.floor((this.list.w - S(6) * (this.cols - 1)) / this.cols); }
    cell(i) {
        const c = i % this.cols, r = Math.floor(i / this.cols);
        return { x: this.list.x + c * (this._cw + S(6)), y: this.list.y + r * this.row - this.scroll.offset, w: this._cw, h: this.row };
    }
    /** O tai (x, y), khong gioi han so playlist. */
    _slotCell(x, y) {
        const l = this.list, c = Math.max(0, Math.min(this.cols - 1, Math.floor((x - l.x + S(3)) / (this._cw + S(6)))));
        return Math.max(0, Math.floor((y - l.y + this.scroll.offset) / this.row)) * this.cols + c;
    }
    at(x, y) {
        const l = this.list; if (!l || !this.hit(x, y)) return PL.NONE;
        if (inBox(this.add, x, y)) return PL.ADD;
        if (this.pin && inBox(this.pin, x, y)) return this.pinned;
        if (!inBox(l, x, y)) return PL.NONE;
        const i = this._slotCell(x, y); return i < this.lists.length ? i : PL.NONE;
    }
    reveal(i, instant) {
        const l = this.list; if (!l || !(i >= 0 && i < this.lists.length)) return;
        const top = Math.floor(i / this.cols) * this.row, bottom = top + this.row, at = this.scroll.target;
        if (top < at) this.scroll.to(top, instant); else if (bottom > at + l.h) this.scroll.to(bottom - l.h + S(8), instant);
    }

    // ---------- Du lieu ----------
    _setCount(p, count) {
        if (p.count === count) return false;
        p.count = count; p.label = fmtCount(count); p.labelW = this.side._measure(p.label, TYPE.small());
        return true;
    }
    /** Doc lai ten + so bai. Tra ve true neu co gi doi. */
    _readLists() {
        const n = plman.PlaylistCount, old = this.lists, next = []; let changed = n !== old.length;
        for (let i = 0; i < n; i++) {
            const name = plman.GetPlaylistName(i), p = old[i] || { id: '', name: null, count: -1, label: '', labelW: 0, nameW: 0 };
            p.id = HS.plId ? HS.plId(i) : '';
            if (p.name !== name) { p.name = name; p.nameW = this.side._measure(name, TYPE.name()); changed = true; }
            if (this._setCount(p, plman.PlaylistItemCount(i))) changed = true;
            const dot = HS.look ? HS.look.dot(i) : 0; if (dot !== (p.dot || 0)) { p.dot = dot; changed = true; }
            next.push(p);
        }
        this.lists = next;
        return this._readState() || changed;
    }
    _readState() {
        const active = plman.ActivePlaylist, playing = fb.IsPlaying ? plman.PlayingPlaylist : -1;
        const changed = active !== this.active || playing !== this.playing;
        const pin = this.pinned; this.active = active; this.playing = playing;
        if (this.head && (pin < 0) !== (this.pinned < 0)) this._sync();
        return changed;
    }
    refresh() { this._endDrag(); if (this.lists.length !== plman.PlaylistCount) this._unpick(); if (this._readLists()) { if (this.list) this._shape(); this._sync(); this.repaint(); } }
    setCovers(on) { window.SetProperty(PL.PROP_COVERS, on); this.covers = on; if (!on) this.thumbs.clear(); this.layout(); this.reveal(this.active, true); this.repaint(); }
    /** Noi dung playlist id vua doi: doi yen mot nhip roi moi xem lai bia cua no. */
    _thumbSoon(id) { this.thumbs.stale(id); clearTimeout(this.thumbTimer); this.thumbTimer = setTimeout(() => this.repaint(), 900); }
    event(name, a) {
        if (this.covers) {
            if (name === 'look') { this.thumbs.stale(a); this.repaint(); }
            else if (name === 'cover' && this.thumbs.cover(a)) this.repaint();
            else if (name === 'playlist_items' && this.lists[a]) this._thumbSoon(this.lists[a].id);
            else if (name === 'track' || name === 'state') { const l = this.lists.filter(p => HS.look.get(p.id).art === 'play'); if (l.length) { l.forEach(p => this.thumbs.stale(p.id)); this.repaint(); } }
        }
        if (name === 'playlists' || name === 'look') this.refresh();
        else if (name === 'locate') this.reveal(this.active);      // dang mo san thi khong co su kien doi playlist
        else if (name === 'playlist_items') {
            const p = this.lists[a];
            if (!p || this.lists.length !== plman.PlaylistCount) this.refresh();
            else if (this._setCount(p, plman.PlaylistItemCount(a))) this.repaint();
        } else if (name === 'playlist_switch') {
            if (this.lists.length !== plman.PlaylistCount) this.refresh();
            if (this._readState()) this.repaint();
            this.reveal(this.active);
        } else if (name === 'now' || name === 'track' || name === 'state') { if (this._readState()) this.repaint(); }
    }

    // ---------- Ve ----------
    paint(gr) {
        if (this.drag) this._updateDrag();        // lan chuot trong luc dang xep lai: cho tha chay theo
        const l = this.list, h = this.head, n = this.lists.length, dropping = this.drop >= 0;
        if (!this.drag && !dropping) this.hot = this.at(this.mx, this.my);     // dung ca khi danh sach cuon duoi con tro
        HS.fillSide(gr, this.x, this.y, this.w, this.h); if (this.covers) this.thumbs.begin(S(28), S(4));
        if (l.h > 0) {
            if (!n) text(gr, 'No playlists yet', TYPE.small(), sideDim(true), l.x + S(8), l.y, l.w - S(16), this.row);
            const off = this.scroll.offset, first = Math.floor(off / this.row) * this.cols, last = Math.min(n, (Math.floor((off + l.h) / this.row) + 1) * this.cols);
            for (let i = first; i < last; i++) this._paintCell(gr, i);
            this.side._fade(gr, l.y, true, off); this.side._fade(gr, l.y + l.h, false, this.scroll.max - off);
            this._paintDropLine(gr);
            HS.fillSide(gr, this.x, l.y + l.h, this.w, this.side.b.list.y - l.y - l.h);
            this.side._paintHead(gr);
        }
        HS.fillSide(gr, this.x, this.y, this.w, l.y - this.y);
        this._paintPin(gr);
        const a = this.add;
        if (dropping) {
            const on = this.drop === n;
            if (on) this.side._ring(gr, l.x, h.y + S(1), l.w, h.h - S(2), HS.side(0.16)); else roundRect(gr, l.x, h.y + S(1), l.w, h.h - S(2), S(8), HS.lit(0.08));
            icon(gr, ICON.add, 12, on ? T.accent : T.sub, h.x, h.y, S(20), h.h);
            text(gr, 'Drop here for a new playlist', TYPE.small(), on ? T.text : T.sub, h.x + S(26), h.y, h.w - S(26), h.h);
        } else {
            text(gr, 'Playlists', TYPE.section(), T.text, h.x, h.y, h.w - S(40), h.h);
            this.ahead.paint(gr, this.side, a.x - S(4), h.y, h.h);
            const on = this.hot === PL.ADD;
            if (on) roundRect(gr, a.x, a.y, a.w, a.h, S(8), this.press === PL.ADD ? HS.lit(0.16) : HS.lit(0.09));
            icon(gr, ICON.add, 14, on ? T.text : T.sub, a.x, a.y, a.w, a.h);
        }
        this.scroll.paint(gr);
    }
    /** O ghim: ten playlist dang phat, bam de mo, tha nhac vao de them. */
    _paintPin(gr) {
        const c = this.pin, i = this.pinned; if (!c || i < 0) return;
        const p = this.lists[i], live = i === this.playing, drop = i === this.drop, hot = drop || (this.drop < 0 && !this.drag && i === this.hot && inBox(c, this.mx, this.my));
        if (drop) this.side._ring(gr, c.x, c.y, c.w, c.h, mix(HS.tone(0.5), T.accent, 0.25)); else roundRect(gr, c.x, c.y, c.w, c.h, S(8), withAlpha(T.accent, hot ? 64 : 38));
        if (this.covers) this._paintFace(gr, i, c.x + S(8), c.y + Math.round((c.h - S(28)) / 2));
        else if (i === HS.fav.pl) HS.heart(gr, true, 15, 0, c.x + S(7), c.y, S(20), c.h); else icon(gr, live ? ICON.volume : ICON.playlist, 14, T.accent, c.x + S(7), c.y, S(20), c.h);
        const right = c.x + c.w - S(8), left = c.x + (this.covers ? S(46) : S(34));
        text(gr, p.label, TYPE.small(), ctDim(sideBg(hot ? 0.25 : 0.15, T.accent)), right - p.labelW - S(4), c.y, p.labelW + S(4), c.h, DT.R);
        text(gr, p.name, TYPE.name(), T.text, left, c.y, Math.max(1, right - p.labelW - S(10) - left), c.h);
    }
    /** Bia nho cua playlist i. Dang cho: o mau nhe; dang phat: phu toi, loa mau nhan nam ngay tren bia nen khong lan cho cua ten. */
    _paintFace(gr, i, x, y) {
        const p = this.lists[i], s = S(28), r = S(4), b = this.thumbs.get(p.id, i), live = i === this.playing;
        if (b) gr.DrawImage(b, x, y, s, s, 0, 0, b.Width, b.Height);
        else { roundRect(gr, x, y, s, s, r, p.dot ? mix(HS.tone(0.5), p.dot, 0.4) : HS.side(0.12)); if (b === null && !live) icon(gr, ICON.music, 12, p.dot || T.faint, x, y, s, s); }
        if (live) { roundRect(gr, x, y, s, s, r, RGBA(0, 0, 0, 158)); icon(gr, ICON.volume, 14, T.accent, x, y, s, s); }
    }
    _paintCell(gr, i) {
        const p = this.lists[i], c = this.cell(i), pad = S(1), on = i === this._cursor();
        const hot = this.drag ? i === this.drag.from : this.drop >= 0 ? i === this.drop : i === this.hot || i === this.context;
        if (i === this.drop) this.side._ring(gr, c.x, c.y + pad, c.w, c.h - 2 * pad, HS.side(on ? 0.16 : 0.09));
        else if (on || hot) roundRect(gr, c.x, c.y + pad, c.w, c.h - 2 * pad, S(8), HS.lit(!on ? 0.09 : i === this.active && (this.side.view !== 'playlist' || (this.pin && i === this.pinned)) ? (hot ? 0.13 : 0.1) : 0.16));      // da sang o cho khac (trang khac, o ghim): o nay lui mot bac
        const live = i === this.playing; let left = c.x + S(8), end = c.x + c.w - S(8);
        if (this.covers) { this._paintFace(gr, i, left, c.y + Math.round((c.h - S(28)) / 2)); left = c.x + S(46); }
        else if (live) { icon(gr, ICON.volume, 12, p.dot || T.accent, left - S(1), c.y, S(16), c.h); left += S(20); }
        else if (i === HS.fav.pl) { HS.heart(gr, true, 14, 0, left - S(1), c.y, S(16), c.h); left += S(20); }
        else if (p.dot) { circle(gr, left + S(1), c.y + Math.round((c.h - S(8)) / 2), S(8), p.dot); left += S(16); }      // mau rieng nguoi dung chon cho playlist nay
        if (this.tally && (this.cols === 1 || left + p.nameW + p.labelW + S(10) <= end)) {      // hai cot ma chat: bo so bai chu khong cat ten
            text(gr, p.label, TYPE.small(), sideDim(on || hot), end - p.labelW - S(4), c.y, p.labelW + S(4), c.h, DT.R); end -= p.labelW + S(8);
        }
        text(gr, p.name, TYPE.name(), live && !on ? ctAccentOn(sideBg(hot ? 0.09 : 0)) : on || hot ? T.text : sideInk(), left, c.y, Math.max(1, end - left + S(2)), c.h);
    }
    /** Vach chi cho playlist se nam khi tha. */
    _paintDropLine(gr) {
        const d = this.drag; if (!d || d.slot === d.from || d.slot === d.from + 1) return;
        const l = this.list, t = S(2);
        if (this.cols === 1) {
            const y = Math.min(l.y + l.h - t, Math.max(l.y, l.y + d.slot * this.row - this.scroll.offset - Math.floor(t / 2)));
            roundRect(gr, l.x + S(8), y, l.w - S(16), t, S(1), T.accent); return;
        }
        const after = d.slot > d.cell, c = this.cell(d.cell);
        gr.FillSolidRect(after ? c.x + c.w + S(1) : Math.max(this.x, c.x - S(3)), c.y + S(4), t, c.h - S(8), T.accent);
    }

    // ---------- Chuot ----------
    _hover(x, y) { this.mx = x; this.my = y; const z = this.at(x, y); if (z !== this.hot) { this.hot = z; this.repaint(); } return z; }
    move(x, y, mask) {
        if (this.scroll.dragging) { this.scroll.move(x, y); return; }
        if (this.drag || (this.press >= 0 && !this.onPin && Math.abs(x - this.px) + Math.abs(y - this.py) > S(6))) {
            window.SetCursor(PL.HAND); this.mx = x; this.my = y;
            if (!this.drag) this._startDrag(this.press);
            if (x < 0 || y < 0 || x >= window.Width || y >= window.Height) { this._dragAll(); return; }
            this._updateDrag(); return;
        }
        const on = this.scroll.move(x, y), z = this._hover(on ? -1 : x, y);
        window.SetCursor(z === PL.NONE ? PL.ARROW : PL.HAND);
    }
    leave() { HS.tip(''); this.mx = this.my = -1; this.scroll.hot = false; this.hot = PL.NONE; this.repaint(); window.SetCursor(PL.ARROW); }
    down(x, y) {
        this.pressAt = -1; this.ahead.end(); this._unpick();
        if (this.scroll.down(x, y)) { this.press = PL.NONE; return; }
        this.onPin = !!this.pin && inBox(this.pin, x, y);
        this.press = this._hover(x, y); this.pressAt = this.press; this.px = x; this.py = y;
        if (this.press === PL.ADD) this.repaint();
    }
    up(x, y) {
        if (this.scroll.up()) return;
        const z = this.press; this.press = PL.NONE;
        if (this.drag) { this._drop(); return; }
        if (z === PL.ADD) this.repaint();
        if (z === PL.NONE || z !== this._hover(x, y)) return;
        if (z === PL.ADD) this.create(); else this.open(z);
    }
    dbl(x, y) {
        // Dung o cua lan bam dau: o mep vua duoc cuon vao co the da troi khoi con tro
        const i = this.pressAt; if (!(i >= 0 && i < this.lists.length)) { this.down(x, y); return; }
        this.press = PL.NONE; this.open(i);
        if (this.lists[i].count > 0) HS.playRow(i, 0);
    }
    wheel(step) { if (this.scroll.max > 0) this.scroll.by(-step * this.row * 2); }
    // ---------- Ban phim ----------
    _cursor() { return this.pick >= 0 && this.pick < this.lists.length ? this.pick : this.active; }
    _unpick() { clearTimeout(this.goTimer); this.goTimer = 0; if (this.pick >= 0) { this.pick = -1; this.repaint(); } }
    /** Sang ngay dong i; dung tay mot nhip thi moi mo, tranh nap lien tuc. */
    _pick(i) {
        const n = this.lists.length; if (!n) return;
        this.pick = Math.max(0, Math.min(n - 1, i)); clearTimeout(this.goTimer);
        this.goTimer = setTimeout(() => { const k = this.pick; this.goTimer = 0; this.pick = -1; if (k >= 0 && k < plman.PlaylistCount) this.open(k); }, 350);
        this.reveal(this.pick); this.repaint();
    }
    keyDown(vk) {
        const at = this._cursor(), c = this.cols;
        if (vk === 27) { if (this.drag) this._endDrag(); else if (this.ahead.text) this.ahead.end(); else this.side.keyDown(vk); return; }
        if (this.drag) return;
        const to = { 38: at - c, 40: at + c, 37: at - 1, 39: at + 1, 36: 0, 35: this.lists.length - 1 }[vk];
        if (to !== undefined) { this.ahead.end(); if (to >= 0 && to < this.lists.length) this._pick(to); }
        else if (vk === 13 && at >= 0 && this.lists[at]) { this.ahead.end(); this._unpick(); this.open(at); if (this.lists[at].count > 0) HS.playRow(at, 0); }
    }
    char(code) { if (!this.drag) this.ahead.char(code); }
    focus(on) { this.focused = on; this.side._shortcuts(on); if (!on) { this._endDrag(); this.ahead.end(); this._unpick(); } }

    // ---------- Nhan do keo toi (cay thu muc, phan noi dung, File Explorer) ----------
    dragOver(a, x, y, dropped) {
        if (this.whole) { a.Effect = 0; return; }               // dang keo ca mot playlist: quay lai cot nay thi khong chep no vao playlist khac
        const l = this.list, n = this.lists.length; let i = n;
        if (this.pin && inBox(this.pin, x, y)) i = this.pinned;
        else if (inBox(l, x, y)) {
            HS.edgeScroll(this.edge, this.scroll, y, l.y, l.y + l.h, S(22), this.row);
            i = Math.min(n, this._slotCell(x, y));
        }
        const fresh = i === n, ok = fresh || HS.canAdd(i);
        const drop = ok ? i : -1; if (drop !== this.drop) { this.drop = drop; this.repaint(); }
        if (!ok) { a.Effect = 0; a.Text = 'This playlist is locked'; return; }
        if (!dropped) { HS.allowDrop(a, fresh ? 'New playlist' : 'Add to “' + this.lists[i].name + '”'); return; }
        const pl = fresh ? plman.CreatePlaylist(plman.PlaylistCount, HS.dragName || 'New playlist') : i;
        if (fresh) this.refresh();
        HS.takeDrop(a, pl, plman.PlaylistItemCount(pl), pl === plman.ActivePlaylist, fresh);
        this.reveal(pl);
    }
    dragLeave() { if (this.drop >= 0) { this.drop = -1; this.mx = this.my = -1; this.repaint(); } }

    // ---------- Keo de sap xep ----------
    _startDrag(from) {
        if (from < 0 || from >= this.lists.length) return;
        this.drag = { from, slot: from, cell: from };
        this.dragTimer = setInterval(() => {        // tu cuon khi giu o mep
            const l = this.list, edge = S(28), d = this.my < l.y + edge ? -S(8) : this.my > l.y + l.h - edge ? S(8) : 0; if (!d) return;
            const before = this.scroll.target; this.scroll.to(before + d, true);
            if (this.scroll.target !== before) { this._updateDrag(); this.repaint(); }
        }, 24);
        this.repaint();
    }
    /** Keo mot playlist ra khoi cot nay: mang theo tat ca bai cua no (tha vao hang doi hoac playlist dang mo). */
    _dragAll() {
        const d = this._endDrag(); if (!d || d.from >= plman.PlaylistCount) return; const items = plman.GetPlaylistItems(d.from); if (!items.Count) return;
        this.whole = true; try { HS.startDrag(items, plman.GetPlaylistName(d.from), d.from, Array.from({ length: items.Count }, (_, i) => i)); } finally { setTimeout(() => { this.whole = false; }, 350); }
    }
    _updateDrag() {
        const d = this.drag, n = this.lists.length; if (!d) return; let slot, cell = 0;
        if (this.cols === 1) slot = Math.round((this.my - this.list.y + this.scroll.offset) / this.row);
        else { cell = Math.min(n - 1, this._slotCell(this.mx, this.my)); const c = this.cell(cell); slot = cell + (this.mx > c.x + c.w / 2 ? 1 : 0); }
        slot = Math.max(0, Math.min(n, slot));
        if (slot !== d.slot || cell !== d.cell) { d.slot = slot; d.cell = cell; this.repaint(); }
    }
    _endDrag() {
        this.press = PL.NONE;
        if (this.dragTimer) { clearInterval(this.dragTimer); this.dragTimer = 0; }
        const d = this.drag; this.drag = null; if (d) this.repaint();
        return d;
    }
    _drop() {
        const d = this._endDrag(); if (!d) return;
        const to = d.slot > d.from ? d.slot - 1 : d.slot;
        if (to === d.from) return;
        const id = HS.plId ? HS.plId(d.from) : '', name = plman.GetPlaylistName(d.from);
        plman.MovePlaylist(d.from, to); this.refresh();
        HS.note({ k: 'move', id, from: d.from, to }, 'Moved playlist “' + name + '”');
    }

    // ---------- Lenh voi playlist ----------
    /** Mo playlist i. Ket qua tim van giu de keo bai vao playlist vua mo. */
    open(i) {
        if (i < 0 || i >= plman.PlaylistCount) return;
        if (plman.ActivePlaylist !== i) plman.ActivePlaylist = i;
        HS.go('playlist');
        this._readState();
        this.reveal(i);
        this.repaint();
    }
    /** Hoi ten; null neu nguoi dung huy hoac de trong. */
    _ask(prompt, caption, value) {
        try { return utils.InputBox(window.ID, prompt, caption, value, true).trim() || null; } catch (e) { return null; }
    }
    /** Mo menu hoi khi viec chay ngam xong; dang mo menu khac thi doi no dong. */
    _later(x, y, l, n) { if (HS.menuBox && HS.menuBox.open) { if ((n || 0) < 100) setTimeout(() => this._later(x, y, l, (n || 0) + 1), 300); } else HS.popup(x, y, l); }
    noteNew(pl) { HS.note({ k: 'create', id: HS.plId ? HS.plId(pl) : '' }, 'Created playlist “' + plman.GetPlaylistName(pl) + '”'); }
    create() {
        const name = this._ask('Playlist name', 'New playlist', 'New playlist');
        if (!name) return;
        try {
            const i = plman.CreatePlaylist(plman.PlaylistCount, name);
            this.noteNew(i); this.refresh();
            this.open(i);
        } catch (e) { console.log('HS sidebar, tao playlist: ' + e); }
    }
    rightUp(x, y) {
        if (this.drag || this.scroll.dragging) return;
        const i = this._hover(x, y); if (i === PL.ADD) return;
        const add = { t: 'New playlist', f: () => this.create() }, faces = HS.look ? { t: 'Covers in playlists', on: this.covers, f: () => this.setCovers(!this.covers) } : null;
        if (i < 0) { HS.popup(x, y, [add, faces]); return; }
        const p = this.lists[i], gid = HS.plId ? HS.plId(i) : '', name = p.name;
        const locks = plman.GetPlaylistLockedActions(i) || [], no = a => locks.indexOf(a) >= 0;
        // Danh sach co the da doi trong luc menu mo
        const same = () => i < plman.PlaylistCount && plman.GetPlaylistName(i) === name;
        const act = f => () => { if (!same()) return; try { f(); } catch (e) { console.log('HS sidebar, menu playlist: ' + e); } this.refresh(); };
        this.context = i; this.repaint();
        HS.popup(x, y, [
            { t: 'Play', off: !(p.count > 0) || no('ExecuteDefaultAction'), f: act(() => { this.open(i); HS.playRow(i, 0); }) },
            { t: 'Rename', off: no('RenamePlaylist'), f: act(() => {
                const next = this._ask('New name', 'Rename playlist', name);
                if (next && next !== name && same()) { plman.RenamePlaylist(i, next); HS.note({ k: 'rename', id: gid, old: name, now: next }, 'Renamed to “' + next + '”'); }
            }) },
            { t: 'Duplicate', f: act(() => { const j = plman.DuplicatePlaylist(i, name + ' (copy)'); this.noteNew(j); this.refresh(); this.open(j); }) },
            { t: 'Sort by', off: !(p.count > 1) || !PT.free(i, 'ReorderItems'), sub: PT.sorts(i, act) },
            { t: 'Clean up', off: !(p.count > 0) || !PT.free(i, 'RemoveItems'), sub: [{ t: 'Remove duplicates', f: act(() => PT.dupes(i)) }, { t: 'Remove missing files', f: act(() => PT.missing(i, l => this._later(x, y, l))) }] },
            '-'].concat(HS.look ? HS.look.items(i) : [], ['-', add, faces, '-',
            { t: 'Delete', off: no('RemovePlaylist'), danger: true, sub: [{ t: 'Delete “' + name + '”', danger: true, f: act(() => {
                const active = plman.ActivePlaylist === i; plman.RemovePlaylistSwitch(i);
                HS.note({ k: 'remove', id: gid, name, at: i, active }, 'Deleted playlist “' + name + '”');
            }) }] }
        ]), () => { this.context = -1; this.repaint(); });
    }
}
