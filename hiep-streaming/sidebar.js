'use strict';
// Thanh ben: o tim kiem, dieu huong, cay thu muc cua thu vien / danh sach playlist.
// Hai moc tinh tu mep the: nen cua hang S(8), noi dung (o tim kiem, tieu de, bia, mui ten) S(16). Thanh cuon nam trong le phai.

const SB = {
    // Vung chuot. Tu ROW tro len la dong trong danh sach (ROW + chi so), tu CHEV la mui ten mo thu muc.
    NONE: 0, SEARCH: 1, CLEAR: 2, NAV_LIST: 3, NAV_ALBUM: 4, NAV_STATS: 5, SCROLL: 6, SPLIT: 7, MENU: 9, ROW: 100, CHEV: 10000000,
    HAND: 32649, ARROW: 32512, IBEAM: 32513,
    MAX_QUERY: 200, DEBOUNCE: 200, BLINK: 530,
    COMBINING: /[\u0300-\u036f]/,
    CHEVRON_RIGHT: '\uE76C',
    SIZE_NS: 32645, PROP_SPLIT: 'HS.Phan playlist trong thanh ben (%)', PROP_OPEN: 'HS.Thu muc dang mo',
    PLAY_LIST: 'Now playing library',
    // Phan nam o dau ten thu muc: "(1994) ", "[1999-2003] ", "1986 - "; va nam trong ngoac o cuoi ten
    YEAR_PRE: /^(?:[\[(](?:19|20)\d\d(?:\s?[-\u2013]\s?(?:19|20)?\d\d)?[\])]\s*(?:[-\u2013\u2014]\s+)?|(?:19|20)\d\d(?:\s?[-\u2013]\s?(?:19|20)\d\d)?\s*(?:[-\u2013\u2014.](?=\D)\s*))(?=\S)/,
    YEAR_POST: /\s*[\[(](?:19|20)\d\d(?:\s?[-\u2013]\s?(?:(?:19|20)?\d\d)?)?[\])]$/,
    CLIPPED: 0x0824   // nhu DT.L nhung cat thang, khong "...": dung khi dang go
};

/** 1024 -> 1,024 */
function fmtCount(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); }

/**
 * Cay thu muc cua thu vien. Dung mot lan tu danh sach duong dan; thu muc nao mo ra moi sap xep.
 * Nut: { dir, name, path, parent, depth, dirs, files, count, idx, ... }; rows la cac nut dang hien, theo thu tu.
 */
class LibTree {
    constructor() {
        this.handles = null; this.paths = null;
        this.root = null; this.dirs = new Map();
        this.expanded = new Set();
        this.filter = ''; this.tokens = []; this.gen = 0;
        this.override = new Map();          // mo/dong bang tay khi dang loc
        this.rows = []; this.index = new Map(); this.more = false;
        this.now = ''; this.mark = '';      // duong dan bai dang phat, va dong dang hien gan no nhat
        let c = null;
        try { c = new Intl.Collator('vi', { numeric: true }); } catch (e) { }
        this.compare = c ? (a, b) => c.compare(a.name, b.name) : (a, b) => a.name.localeCompare(b.name);
    }
    static fold(s) { return TypeAhead.fold(s); }

    /** Doc thu vien. Tra ve true neu cay doi (chi doi tag thi khong dung lai). */
    load() {
        const handles = fb.GetLibraryItems();
        handles.OrderByRelativePath();
        const paths = handles.GetLibraryRelativePaths(), old = this.paths;
        this.handles = handles; this.paths = paths;
        if (old && old.length === paths.length && old.every((p, i) => p === paths[i])) return false;
        this._build();
        this.flatten();
        return true;
    }
    _node(dir, name, path, parent) {
        return { dir, name, path, parent, depth: parent ? parent.depth + 1 : -1, dirs: dir ? [] : null, files: dir ? [] : null, idx: dir ? null : [],
            count: 0, label: '', labelW: 0, sorted: false, key: null, hit: 0, open: 0, part: undefined };
    }
    _dir(path) {
        if (!path) return this.root;
        let d = this.dirs.get(path); if (d) return d;
        const cut = path.lastIndexOf('\\'), parent = this._dir(cut < 0 ? '' : path.slice(0, cut));
        d = this._node(true, path.slice(cut + 1), path, parent);
        parent.dirs.push(d); this.dirs.set(path, d);
        return d;
    }
    _build() {
        this.root = this._node(true, '', '', null); this.dirs = new Map();
        const files = new Map(), paths = this.paths;
        for (let i = 0; i < paths.length; i++) {
            const path = paths[i]; if (!path) continue;
            let f = files.get(path);
            if (!f) {
                const cut = path.lastIndexOf('\\'), d = this._dir(cut < 0 ? '' : path.slice(0, cut));
                f = this._node(false, path.slice(cut + 1).replace(/\.[a-z0-9]{1,5}$/i, ''), path, d);
                d.files.push(f); files.set(path, f);
            }
            f.idx.push(i);          // file cue: nhieu bai chung mot duong dan
            for (let d = f.parent; d; d = d.parent) d.count++;
        }
    }
    _sort(d) { if (!d.sorted) { d.dirs.sort(this.compare); d.files.sort(this.compare); d.sorted = true; } }

    // ---------- Dong dang hien ----------
    flatten() {
        this.rows = []; this.more = false;
        if (this.root) {
            if (this.filter) { this.gen++; this._scan(this.root, 0); this._walkFiltered(this.root, false); }
            else this._walk(this.root);
        }
        this.index = new Map(this.rows.map((n, i) => [n.path, i]));
        this._setMark();
    }
    _walk(d) {
        this._sort(d);
        for (const c of d.dirs) { this.rows.push(c); if (this.expanded.has(c.path)) this._walk(c); }
        for (const f of d.files) this.rows.push(f);
    }
    /** Nut khop khi du moi tu nam tren duong dan va it nhat mot tu nam trong chinh ten no. */
    _match(n, above) {
        if (n.key === null) n.key = LibTree.fold(n.name);
        let own = 0;
        for (let i = 0; i < this.tokens.length; i++) if (HS.hasWord(n.key, this.tokens[i])) own |= 1 << i;
        if (own && (own | above) === (1 << this.tokens.length) - 1) n.hit = this.gen;
        return own | above;
    }
    _scan(d, above) {
        let any = false;
        for (const c of d.dirs) {
            const sub = this._scan(c, this._match(c, above));
            if (sub || c.hit === this.gen) { c.open = this.gen; any = true; }
        }
        for (const f of d.files) { this._match(f, above); if (f.hit === this.gen) any = true; }
        return any;
    }
    /** all: thu muc nay (hoac cha no) da khop nen hien het con. */
    _walkFiltered(d, all) {
        this._sort(d);
        for (const c of d.dirs) {
            if (!all && c.open !== this.gen) continue;
            if (!this._push(c)) return;
            if (this.isOpen(c)) this._walkFiltered(c, all || c.hit === this.gen);
        }
        for (const f of d.files) if ((all || f.hit === this.gen) && !this._push(f)) return;
    }
    _push(n) {
        if (this.rows.length >= LibTree.LIMIT) { this.more = true; return false; }
        this.rows.push(n); return true;
    }
    isOpen(d) {
        if (!this.filter) return this.expanded.has(d.path);
        return this.override.has(d.path) ? this.override.get(d.path) : d.open === this.gen;
    }
    toggle(d) {
        const open = !this.isOpen(d);
        if (this.filter) this.override.set(d.path, open);
        else if (open) this.expanded.add(d.path); else this.expanded.delete(d.path);
        this.flatten();
    }
    /** Mo moi thu muc cha cua duong dan. */
    expandTo(path) {
        for (let cut = path.lastIndexOf('\\'); cut > 0; cut = path.lastIndexOf('\\', cut - 1)) this.expanded.add(path.slice(0, cut));
    }
    setFilter(q) {
        this.filter = q; this.override.clear();
        this.tokens = LibTree.fold(q).split(/\s+/).filter(t => t).slice(0, 12);
        if (!this.tokens.length) this.filter = '';
        this.flatten();
    }
    /** Dong dang hien la chinh path hoac thu muc cha gan nhat; '' neu khong co. */
    visible(path) {
        while (path && !this.index.has(path)) path = path.slice(0, Math.max(0, path.lastIndexOf('\\')));
        return path;
    }
    _setMark() { this.mark = this.visible(this.now); }
    /** Tra ve true neu dong danh dau doi. */
    setNow(path) {
        const old = this.mark;
        this.now = path; this._setMark();
        return this.mark !== old;
    }
    /** Moi bai trong nut, theo dung thu tu tren cay. */
    items(n) {
        const out = fb.CreateHandleList(), all = this.handles;
        const walk = d => {
            if (!d.dir) { for (const i of d.idx) out.Add(all[i]); return; }
            this._sort(d); d.dirs.forEach(walk); d.files.forEach(walk);
        };
        walk(n);
        return out;
    }
}
LibTree.LIMIT = 400;

class Sidebar extends Component {
    constructor() {
        super();
        window.DlgCode = 4;   // DLGC_WANTALLKEYS

        // Do chu ngoai luc ve
        this.mImg = GX.CreateImage(1, 1);
        this.mGr = this.mImg.GetGraphics();

        // O tim kiem: vung chon la [anchor, caret]; first = ky tu dau tien dang hien
        this.query = HS.nav.query || '';
        this.sent = this.query;
        this.typing = false;
        this.caret = this.anchor = this.query.length;
        this.first = 0;
        this.blinkOn = false; this.blinkTimer = 0; this.sendTimer = 0;
        this.selecting = false;

        this.scroll = new Scroller(this);
        this.view = HS.nav.view;

        this.over = SB.NONE; this.press = SB.NONE;
        this.mx = -1; this.my = -1;
        this.context = -1;        // dong dang mo menu chuot phai
        this.pressY = 0; this.splitting = false; this.split = window.GetProperty(SB.PROP_SPLIT, 38);
        this.b = {};

        this.tree = new LibTree();
        try { JSON.parse(window.GetProperty(SB.PROP_OPEN, '[]')).forEach(p => this.tree.expanded.add(String(p))); } catch (e) { }
        this.sel = ''; this.navFolder = HS.nav.folder || '';
        this.focused = false; this.kbd = false;   // kbd: dang di chuyen trong cay bang ban phim
        this.pressItem = null; this.pressX = 0;
        this.goTimer = 0; this.loadTimer = 0; this.loadTries = 0; this.loaded = false;
        this.tree.setFilter(this.query);
        this.filterText = this.query; this.preScroll = 0;
        this._loadSoon(30);       // de panel hien ra truoc roi moi doc thu vien
        this.pane = new PlaylistPane(this);
        this.near = this.remote = false; HS.findHere = remote => this.find(remote);      // near: mo bang phim tat; remote: phim do khung khac chuyen toi
        this.ahead = new TypeAhead({ count: () => this.tree.rows.length, name: i => this.tree.rows[i].name, at: () => { const p = this.tree.visible(this.sel); return p ? this.tree.index.get(p) : -1; },
            go: i => this._step(i, 350), far: key => this._stepFar(key), redraw: () => this.repaint() });
    }

    /** So bai canh thu muc da do theo co chu cu. */
    rescale(f) { super.rescale(f); this.tree.dirs.forEach(n => { n.label = ''; n.part = undefined; }); }
    // ---------- Bo cuc ----------
    layout() {
        const x = this.x + S(16), w = Math.max(0, this.w - S(32)), lx = this.x + S(8), lw = Math.max(0, this.w - S(16)), row = S(38);
        if (this.w > 0 && this.w !== this.told) { this.told = this.w; window.NotifyOthers('hs_side', this.w); }   // de menu cua thanh phat hien dung cho
        let y = this.y + S(16);
        const b = this.b = {};
        // Nut menu dung truoc o tim kiem. Bieu tuong thang cot voi bieu tuong o hang nut duoi, o tim thang voi chu va mep phai cua hang do
        const mw = HS.chrome ? S(36) : 0;
        b.menu = mw ? { x: lx, y: y + S(3), w: S(34), h: S(34) } : null;
        b.search = { x: lx + mw, y, w: Math.max(0, lw - mw), h: S(40) };
        b.clear = { x: lx + lw - S(38), y, w: S(36), h: S(40) };
        y += S(40) + S(12);
        const g = S(4), slim = lw < S(300), third = slim ? S(36) : Math.floor((lw - 2 * g) / 3), wide = Math.floor((lw - third - 2 * g) / 2);        // hep thi nut Stats chi con hinh
        b.nav = [{ x: lx, y, w: wide, h: row }, { x: lx + wide + g, y, w: wide, h: row }, { x: lx + lw - third, y, w: third, h: row, slim }];
        y += row + S(12);
        // Playlist o tren, cay thu muc o duoi; keo vach giua de chia lai
        const rest = Math.max(0, this.y + this.h - y), min = Math.min(S(110), rest), gap = S(14), head = S(38);
        const ph = Math.round(Math.max(min, Math.min(rest - S(180), rest * this.split / 100)));
        b.rest = { y, h: rest };
        this.pane.setBounds(this.x, y, this.w, ph);
        y += ph;
        b.split = { x: this.x, y, w: this.w, h: gap };
        b.head = { x, y: y + gap, w, h: head };
        y += gap + head;
        b.list = { x: lx, y, w: lw, h: Math.max(0, this.y + this.h - y) };
        this._hint();
        this._fit();
        this._syncScroll();
    }
    /** Chu mo trong o tim: mo bang phim tat thi noi ro tim trong playlist nao. */
    _hint() {
        const p = this.near ? plman.ActivePlaylist : -1, n = p >= 0 && p < plman.PlaylistCount ? plman.GetPlaylistName(p) : '';
        this.hint = n ? 'Find in “' + n + '”' : 'Search songs, artists, albums';
        this.hintFont = this._measure(this.hint, TYPE.meta()) <= this._fieldW() ? TYPE.meta() : TYPE.small();
    }
    _rowH() { return S(36); }
    _rowCount() { return this.tree.rows.length; }
    _measure(str, font) { return str ? this.mGr.CalcTextWidth(str, font, true) : 0; }
    _syncScroll() {
        const l = this.b.list; if (!l) return;
        const n = this._rowCount() + (this.tree.more ? 1 : 0);
        this.scroll.set(n ? n * this._rowH() + S(12) : 0, l.h, { x: this.x + this.w - S(12), y: l.y, w: S(14), h: l.h });
    }
    _revealRow(i, instant) {
        const l = this.b.list; if (!l || !(i >= 0 && i < this._rowCount())) return;
        const row = this._rowH(), top = i * row, bottom = top + row, at = this.scroll.target;
        if (top < at) this.scroll.to(top, instant);
        else if (bottom > at + l.h) this.scroll.to(bottom - l.h + S(12), instant);
    }

    event(name, a) {
        if (name === 'now' || name === 'track' || name === 'state') {
            if (name !== 'state' && this._readNow()) this.repaint();
        } else if (name === 'library') {
            this._loadSoon(1000);
        } else if (name === 'typekey' || name === 'typechar' || name === 'typeend') {
            if (!this.remote) return;
            if (name === 'typekey') this.keyDown(a); else if (name === 'typechar') this.char(a); else this._blur();
        } else if (name === 'nav') {
            let dirty = this.view !== HS.nav.view;
            this.view = HS.nav.view;
            const q = HS.nav.query || '';
            if (q !== this.sent) {      // noi khac vua doi tu khoa
                this._cancelSend();
                this.sent = q;
                this._setText(q);
                dirty = true;
            }
            if (this._syncFilter(q)) dirty = true;
            const f = HS.nav.folder || '';
            if (this.view === 'folder' && f !== this.navFolder) {   // phan noi dung vua mo thu muc khac
                this.navFolder = this.sel = f;
                this._showFolder(f);
                dirty = true;
            }
            if (dirty) this.repaint();
        }
    }

    // ---------- Cay thu muc ----------
    _loadSoon(ms) {
        if (this.loadTimer) clearTimeout(this.loadTimer);
        this.loadTimer = setTimeout(() => { this.loadTimer = 0; this._load(); }, ms);
    }
    _load() {
        let changed = false;
        try { changed = this.tree.load(); } catch (e) { console.log('HS sidebar, doc thu vien: ' + e); }
        const n = this.tree.root ? this.tree.root.count : 0;
        // Luc khoi dong thu vien co the chua san sang
        if (!n && !this.loaded && this.loadTries < 4) { this._loadSoon(1000 << this.loadTries++); return; }
        const first = !this.loaded; this.loaded = true;
        if (first && !this.tree.expanded.size && this.tree.root) {
            const r = this.tree.root;
            if (r.dirs.length === 1 && !r.files.length) { this.tree.expanded.add(r.dirs[0].path); this.tree.flatten(); }
        }
        if (first && this.navFolder) { this.sel = this.navFolder; this._showFolder(this.sel); }
        if (this._readNow() || changed || first) { this._syncScroll(); this.repaint(); }
    }
    _readNow() {
        const h = HS.now.handle; let path = '';
        if (h) try { path = fb.GetLibraryRelativePath(h) || ''; } catch (e) { }
        return this.tree.setNow(path);
    }
    /** Cay di theo tu khoa chung; bo loc thi ve lai cho cu. */
    _syncFilter(q) {
        const t = this.tree, had = t.filter; if (q === this.filterText) return false;
        this.filterText = q;
        if (!had) this.preScroll = this.scroll.target;
        t.setFilter(q);
        const to = t.filter ? 0 : this.preScroll;
        this._syncScroll(); this.scroll.to(to, true);
        return true;
    }
    _saveOpen() {
        // Giu 200 thu muc mo gan day nhat
        window.SetProperty(SB.PROP_OPEN, JSON.stringify(Array.from(this.tree.expanded).slice(-200)));
    }
    /** Mo cac thu muc cha va cuon toi duong dan. */
    _showFolder(path) {
        if (!this.tree.dirs.has(path)) return;
        this.tree.expandTo(path); this.tree.flatten(); this._saveOpen();
        this._syncScroll(); this._revealRow(this.tree.index.get(path));
    }
    _toggle(n) {
        this.tree.toggle(n);
        if (!this.tree.filter) this._saveOpen();
        this._syncScroll(); this.repaint();
    }
    _openFolder(n) {
        const t = this.tree, row = this._rowH();
        this._cancelSend(); this._cancelGo();
        this.sel = this.navFolder = n.path;
        // Mo tu ket qua tim: tu khoa bi xoa, nhung dong vua bam phai nam nguyen duoi con tro
        const at = t.filter && t.index.has(n.path) ? t.index.get(n.path) * row - this.scroll.offset : null;
        if (at !== null) { t.expandTo(n.path); this._saveOpen(); }
        this.sent = ''; this._setText('');
        HS.go('folder', { folder: n.path, query: '' });
        if (at !== null && t.index.has(n.path)) this.scroll.to(t.index.get(n.path) * row - at, true);
        this.repaint();
    }
    _cancelGo() { if (this.goTimer) { clearTimeout(this.goTimer); this.goTimer = 0; } }
    /** Chon dong i bang ban phim; dung lai mot nhip moi mo thu muc, tranh nap lien tuc. */
    /** Khong dong nao dang hien khop: tim ca trong thu muc dang dong, roi mo duong toi do. */
    _stepFar(key) {
        const t = this.tree; if (t.filter) return false; let best = null, rank = 9;
        for (const n of t.dirs.values()) {
            const at = TypeAhead.fold(n.name).indexOf(key); if (at < 0) continue;
            const r = (at ? 4 : 0) + Math.min(3, n.depth); if (r < rank) { rank = r; best = n; }
        }
        if (!best) return false;
        t.expandTo(best.path); t.flatten(); this._saveOpen(); this._syncScroll();
        this._step(t.index.get(best.path), 350);
        return true;
    }
    _step(i, wait) {
        const n = this.tree.rows[i]; if (!n) return;
        this.kbd = true; this.sel = n.path;
        this._cancelGo();
        if (n.dir && !this.tree.filter) this.goTimer = setTimeout(() => { this.goTimer = 0; if (this.sel === n.path) this._openFolder(n); }, wait || 180);
        this._revealRow(i); this.repaint();
    }
    _treeKey(vk) {
        const t = this.tree, rows = t.rows; if (!rows.length) return;
        const path = t.visible(this.sel), i = path ? t.index.get(path) : -1, n = rows[i];
        const page = Math.max(1, Math.floor(this.b.list.h / this._rowH()) - 1);
        switch (vk) {
            case 40: this._step(Math.min(rows.length - 1, i + 1)); break;
            case 38: this._step(Math.max(0, i - 1)); break;
            case 34: this._step(Math.min(rows.length - 1, i + page)); break;
            case 33: this._step(Math.max(0, i - page)); break;
            case 36: this._step(0); break;
            case 35: this._step(rows.length - 1); break;
            case 39:
                if (!n) this._step(0);
                else if (n.dir) { if (t.isOpen(n)) { if (rows[i + 1] && rows[i + 1].parent === n) this._step(i + 1); } else { this.kbd = true; this._toggle(n); } }
                break;
            case 37:
                if (!n) break;
                if (n.dir && t.isOpen(n)) { this.kbd = true; this._toggle(n); }
                else if (n.parent && n.parent.path) this._step(t.index.get(n.parent.path));
                break;
            case 13:
                if (!n) break;
                this.kbd = true;
                if (!n.dir) this._play(t.items(n)); else if (t.filter) this._openFolder(n); else this._toggle(n);
                break;
        }
    }
    // ---------- Phat / them tu cay ----------
    _play(list) {
        if (!list.Count) return;
        try {
            const i = plman.FindOrCreatePlaylist(SB.PLAY_LIST, true);
            plman.UndoBackup(i);
            plman.ClearPlaylist(i);
            plman.InsertPlaylistItems(i, 0, list);
            plman.ExecutePlaylistDefaultAction(i, 0);
        } catch (e) { console.log('HS sidebar, phat tu thu vien: ' + e); }
    }
    _treeMenu(i, x, y) {
        const n = this.tree.rows[i], list = this.tree.items(n), ap = plman.ActivePlaylist;
        const canAdd = ap >= 0 && ap < plman.PlaylistCount && (plman.GetPlaylistLockedActions(ap) || []).indexOf('AddItems') < 0;
        const act = f => () => { try { f(); } catch (e) { console.log('HS sidebar, menu thu muc: ' + e); } };
        this.context = i; this.repaint();
        HS.popup(x, y, [
            { t: 'Play', f: act(() => this._play(list)) },
            { t: canAdd ? 'Add to “' + plman.GetPlaylistName(ap) + '”' : 'Add to current playlist', off: !canAdd, f: act(() => { plman.UndoBackup(ap); plman.InsertPlaylistItems(ap, plman.PlaylistItemCount(ap), list); HS.noteItems(ap, 'Added ' + HS.tracks(list.Count) + ' to “' + plman.GetPlaylistName(ap) + '”'); }) },
            { t: 'Add to new playlist', f: act(() => {
                const j = plman.CreatePlaylist(plman.PlaylistCount, n.name);
                plman.InsertPlaylistItems(j, 0, list); this.pane.noteNew(j); this.pane.refresh(); this.pane.open(j);
            }) }, '-'
        ].concat(HS.trackMenu(x, y, list, m => m.InitContext(list))), () => { this.context = -1; this.repaint(); });
    }

    // ---------- Ve ----------
    paint(gr) {
        this.over = this._zone(this.mx, this.my);   // luon dung ca khi danh sach cuon duoi con tro
        HS.fillSide(gr, this.x, this.y, this.w, this.h);
        this._paintTree(gr);
        HS.fillSide(gr, this.x, this.y, this.w, this.b.list.y - this.y);
        this._paintSearch(gr);
        const mb = this.b.menu;
        if (mb) {
            if (this.over === SB.MENU) roundRect(gr, mb.x, mb.y, mb.w, mb.h, S(8), HS.lit(this.press === SB.MENU ? 0.16 : 0.09));
            icon(gr, ICON.menu, 16, this.over === SB.MENU ? T.text : T.sub, mb.x, mb.y, mb.w, mb.h);
        }
        this._paintNav(gr, this.b.nav[0], SB.NAV_LIST, ICON.artist, 'Artists', this.view === 'artists' || this.view === 'artist');
        this._paintNav(gr, this.b.nav[1], SB.NAV_ALBUM, ICON.album, 'Albums', this.view === 'albums' || this.view === 'album');
        this._paintNav(gr, this.b.nav[2], SB.NAV_STATS, ICON.chart, 'Stats', this.view === 'stats');
        this._paintHead(gr);
        this.scroll.paint(gr);
    }
    /** Ten muc thu muc, va tay nam giua hai danh sach khi re chuot (binh thuong khoang trang da du). Khung playlist goi lai sau khi ve, de che phan dong thua ra duoi mep no. */
    _paintHead(gr) {
        const h = this.b.head, sp = this.b.split, on = this.over === SB.SPLIT || this.splitting;
        text(gr, this.tree.filter ? 'Matching folders' : 'Folders', TYPE.section(), T.text, h.x, h.y, h.w, h.h);
        this.ahead.paint(gr, this, h.x + h.w, h.y, h.h);
        if (on) { const w = S(44), t = S(4); roundRect(gr, sp.x + Math.floor((sp.w - w) / 2), sp.y + Math.floor((sp.h - t) / 2), w, t, S(2), this.splitting ? T.accent : T.sub); }
    }
    /** O sap nhan do tha: vien mau nhan bo goc, ruot mau dac. */
    _ring(gr, x, y, w, h, fill) { const t = S(2); roundRect(gr, x, y, w, h, S(8), T.accent); roundRect(gr, x + t, y + t, w - 2 * t, h - 2 * t, S(8) - t, fill); }
    /** Danh sach mo dan vao nen the o mep y (up: mep tren). far: con cuon duoc bao xa ve phia do, sat mep thi tu ngan lai roi mat. */
    _fade(gr, y, up, far) {
        const h = Math.min(S(24), Math.round(far)); if (h < 1 || HS.bg.fade(gr, this.x, up ? y : y - h, this.w, h, up)) return; const c = HS.sideTone(y / Math.max(1, window.Height)), a = withAlpha(c, 0), m = withAlpha(c, 150);
        gr.FillGradRectV2(this.x, up ? y : y - h, this.w, h, 90, up ? [0, c, 0.45, m, 1, a] : [0, a, 0.55, m, 1, c]);
    }
    _paintSearch(gr) {
        const s = this.b.search, r = Math.floor(s.h / 2), typing = this.typing;
        if (typing) {
            const t = S(2);
            roundRect(gr, s.x, s.y, s.w, s.h, r, T.accent);
            roundRect(gr, s.x + t, s.y + t, s.w - 2 * t, s.h - 2 * t, r - t, HS.side(0.08));
        } else roundRect(gr, s.x, s.y, s.w, s.h, r, this.over === SB.SEARCH || this.over === SB.CLEAR ? HS.lit(0.12) : HS.lit(0.08));
        icon(gr, ICON.search, 16, typing || this.query ? T.text : T.sub, s.x + S(12), s.y, S(20), s.h);

        const fx = this._fieldX(), fw = this._fieldW(), font = TYPE.meta(), up = S(1);      // chu Segoe UI nam thap hon tam o mot chut
        if (!this.query) text(gr, this.hint, this.hintFont, T.sub, fx, s.y - up, fw, s.h);
        else if (!typing) text(gr, this.query, font, T.text, fx, s.y - up, fw, s.h);
        else {
            const lo = Math.max(this.first, Math.min(this.caret, this.anchor)), hi = Math.max(this.caret, this.anchor);
            if (hi > lo) {
                const x1 = Math.min(fw, this._measure(this.query.slice(this.first, lo), font));
                const x2 = Math.min(fw, this._measure(this.query.slice(this.first, hi), font));
                gr.FillSolidRect(fx + x1, s.y + S(10), x2 - x1, s.h - S(20), withAlpha(T.accent, 90));
            }
            text(gr, this.query.slice(this.first), font, T.text, fx, s.y - up, fw, s.h, SB.CLIPPED);
        }
        if (typing && this.blinkOn) {
            const cx = this.query ? this._measure(this.query.slice(this.first, this.caret), font) : 0;
            gr.FillSolidRect(fx + Math.min(cx, fw), s.y + S(11), Math.max(1, S(1)), s.h - S(22), T.text);
        }
        if (this.query) {
            const c = this.b.clear;
            icon(gr, ICON.clear, 12, this.over === SB.CLEAR ? T.text : T.sub, c.x, c.y, c.w, c.h);
        }
    }
    _paintNav(gr, b, zone, glyph, label, on) {
        const hot = this.over === zone, pad = S(1);
        if (on || hot) roundRect(gr, b.x, b.y + pad, b.w, b.h - 2 * pad, S(8), on ? HS.lit(0.16) : HS.lit(0.09));
        icon(gr, glyph, 18, on ? T.accent : hot ? T.text : T.sub, b.x + S(7), b.y, S(20), b.h);
        if (!b.slim) text(gr, label, TYPE.name(), on || hot ? T.text : sideInk(), b.x + S(36), b.y, b.w - S(40), b.h);
    }
    _paintTree(gr) {
        const l = this.b.list, t = this.tree, n = t.rows.length, row = this._rowH(), ink = sideInk();
        if (l.h <= 0 || !this.loaded) return;
        if (!n) {
            text(gr, t.filter ? 'No matching folders or tracks' : 'Your library is empty. Add a folder in Preferences, Media Library.',
                TYPE.small(), sideDim(true), l.x + S(8), l.y + S(4), l.w - S(16), S(60), DT.WRAP);
            return;
        }
        const off = this.scroll.offset, first = Math.max(0, Math.floor(off / row)), last = Math.min(n - 1, Math.floor((off + l.h) / row));
        const pad = S(1), font = TYPE.body(), small = TYPE.small(), right = l.x + l.w - S(8), keys = this.focused && this.kbd;
        for (let i = first; i <= last; i++) {
            const f = t.rows[i], y = l.y + i * row - off, x = this._indent(f), chev = this.over === SB.CHEV + i;
            const picked = f.path === this.sel, on = picked && (!f.dir || keys || this.view === 'folder');
            const hot = chev || this.over === SB.ROW + i || i === this.context, playing = f.path === t.mark;
            if (picked && keys) {
                const o = Math.max(1, S(1));
                roundRect(gr, l.x, y + pad, l.w, row - 2 * pad, S(8), T.accent);
                roundRect(gr, l.x + o, y + pad + o, l.w - 2 * o, row - 2 * pad - 2 * o, S(8) - o, HS.side(0.16));
            } else if (on || hot) roundRect(gr, l.x, y + pad, l.w, row - 2 * pad, S(8), on ? HS.lit(0.16) : HS.lit(0.09));
            let end = right;
            if (f.dir) {
                if (!f.label) { f.label = fmtCount(f.count); f.labelW = this._measure(f.label, small); }
                text(gr, f.label, small, sideDim(on || hot), right - f.labelW - S(4), y, f.labelW + S(4), row, DT.R);
                end -= f.labelW + S(12);
                icon(gr, t.isOpen(f) ? ICON.chevronDown : SB.CHEVRON_RIGHT, 10, chev ? T.text : T.sub, x, y, S(20), row);
            } else icon(gr, ICON.music, 12, playing ? T.accent : on || hot ? T.sub : T.faint, x, y, S(20), row);
            this._paintName(gr, f, font, playing && !on ? ctAccentOn(sideBg(hot ? 0.09 : 0)) : on || hot ? T.text : ink, sideDim(on || hot), x + S(24), y, end - x - S(24), row);
        }
        if (t.more) text(gr, 'More results, keep typing', TYPE.small(), sideDim(true), l.x + S(8), l.y + n * row - off, l.w - S(16), row);
        this._fade(gr, l.y, true, off); this._fade(gr, l.y + l.h, false, this.scroll.max - off);
    }
    /** Ten thu muc: nam o dau va cuoi ten lui ve mau dim de ten nghe si, album noi len. Chi doi cach ve, ten that giu nguyen. */
    _paintName(gr, n, font, ink, dim, x, y, w, h) {
        let p = n.part;
        if (p === undefined) {
            p = null; const a = n.dir ? SB.YEAR_PRE.exec(n.name) : null, pre = a ? a[0] : '', rest = n.name.slice(pre.length), b = n.dir ? SB.YEAR_POST.exec(rest) : null, post = b && b.index > 0 ? b[0].trim() : '';
            // Do ca chuoi roi tru di: khoang trang cuoi chuoi co the khong duoc tinh vao be ngang
            if (pre || post) { const all = this._measure(n.name, font); p = { pre: pre.trim(), rest, main: post ? rest.slice(0, b.index) : rest, post, all, at: pre ? all - this._measure(rest, font) : 0, end: post ? all - this._measure(post, font) : all }; }
            n.part = p;
        }
        if (!p || p.at >= w) { text(gr, n.name, font, ink, x, y, w, h); return; }
        const whole = p.all <= w; if (p.pre) text(gr, p.pre, font, dim, x, y, p.at, h);
        text(gr, whole ? p.main : p.rest, font, ink, x + p.at, y, whole && p.post ? p.end - p.at : w - p.at, h);
        if (whole && p.post) text(gr, p.post, font, dim, x + p.end, y, w - p.end, h);
    }
    /** Mep trai cua mui ten / icon; thut toi da 5 cap de ten con cho. */
    _indent(n) { return this.b.list.x + S(3) + S(16) * Math.min(5, n.depth); }
    // ---------- Chuot ----------
    _zone(x, y) {
        const b = this.b;
        if (!b.list || !this.hit(x, y)) return SB.NONE;
        if (y >= b.list.y) {
            if (this.scroll.max > 0 && x >= this.scroll.box.x) return SB.SCROLL;
            if (x < b.list.x || x >= b.list.x + b.list.w) return SB.NONE;
            const i = Math.floor((y - b.list.y + this.scroll.offset) / this._rowH());
            if (i < 0 || i >= this._rowCount()) return SB.NONE;
            const n = this.tree.rows[i];
            if (n.dir && x < this._indent(n) + S(22)) return SB.CHEV + i;
            return SB.ROW + i;
        }
        if (b.menu && inBox(b.menu, x, y)) return SB.MENU;
        if (inBox(b.search, x, y)) return this.query && inBox(b.clear, x, y) ? SB.CLEAR : SB.SEARCH;
        if (inBox(b.nav[0], x, y)) return SB.NAV_LIST;
        if (inBox(b.nav[1], x, y)) return SB.NAV_ALBUM;
        if (inBox(b.nav[2], x, y)) return SB.NAV_STATS;
        return inBox(b.split, x, y) ? SB.SPLIT : SB.NONE;
    }
    _hover(x, y) {
        this.mx = x; this.my = y;
        const z = this._zone(x, y);
        if (z !== this.over) { this.over = z; this.repaint(); }
        return z;
    }
    move(x, y) {
        if (this.scroll.dragging) { this.mx = x; this.my = y; this.scroll.move(x, y); return; }
        if (this.selecting) {
            window.SetCursor(SB.IBEAM);
            this._moveCaret(this._indexAt(x), true);
            return;
        }
        if (this.splitting) {
            const v = Math.max(15, Math.min(80, (y - this.b.rest.y - this.splitOff) / Math.max(1, this.b.rest.h) * 100));
            window.SetCursor(SB.SIZE_NS); this.split = Math.round(v * 10) / 10; this.layout(); this.repaint(); return;
        }
        if (this.pressItem && this.press >= SB.ROW && Math.abs(x - this.pressX) + Math.abs(y - this.pressY) > S(6)) {
            const n = this.pressItem; this.press = SB.NONE; this.pressItem = null; this._cancelGo();
            HS.startDrag(this.tree.items(n), n.name);
            return;
        }
        const z = this._hover(x, y);
        this.scroll.move(x, y);
        window.SetCursor(z === SB.SEARCH ? SB.IBEAM : z === SB.SPLIT ? SB.SIZE_NS : z === SB.NONE || z === SB.SCROLL ? SB.ARROW : SB.HAND);
        HS.tip(z === SB.MENU ? 'Menu' : z === SB.NAV_STATS && this.b.nav[2].slim ? 'Stats' : '');
    }
    leave() {
        const lit = this.over !== SB.NONE || this.scroll.hot; HS.tip('');
        this.mx = this.my = -1;
        this.over = SB.NONE; this.scroll.hot = false;
        if (lit) this.repaint();
        window.SetCursor(SB.ARROW);
    }
    down(x, y, mask) {
        const z = this._hover(x, y); this.ahead.end();
        if (z !== SB.SEARCH && z !== SB.CLEAR) this._blur();
        this.press = z; this.pressY = y; this.pressX = x;
        this.pressItem = z >= SB.ROW && z < SB.CHEV ? this.tree.rows[z - SB.ROW] : null;
        if (this.kbd) { this.kbd = false; this.repaint(); }
        if (z === SB.SCROLL) { this.press = SB.NONE; this.scroll.down(x, y); }
        else if (z === SB.SEARCH) {
            this._own();
            const i = this._indexAt(x);
            this._focusField();
            this.selecting = true;
            this._moveCaret(i, !!(mask & 4));
        } else if (z === SB.MENU) this.repaint();
        else if (z === SB.SPLIT) { this.splitting = true; this.splitOff = y - this.b.split.y; this.repaint(); }
    }
    up(x, y) {
        if (this.scroll.up()) return;
        this.selecting = false;
        const z = this.press; this.press = SB.NONE;
        if (this.splitting) { this.splitting = false; window.SetProperty(SB.PROP_SPLIT, this.split); this._hover(x, y); this.repaint(); return; }
        if (z === SB.NONE || z !== this._hover(x, y)) return;
        if (z === SB.CLEAR) { this._own(); this._focusField(); this._replace(0, this.query.length, ''); this._send(); }
        else if (z === SB.MENU) { const m = this.b.menu; HS.mainMenu(m.x, m.y + m.h + S(4)); }
        else if (z === SB.NAV_LIST) HS.go('artists', { album: null, artist: null });
        else if (z === SB.NAV_ALBUM) HS.go('albums', { album: null });
        else if (z === SB.NAV_STATS) HS.go('stats', { album: null });
        else if (z >= SB.CHEV) this._toggle(this.tree.rows[z - SB.CHEV]);
        else if (z >= SB.ROW) {
            const n = this.pressItem;
            if (n && n.dir) this._openFolder(n);
            else if (n) { this._cancelGo(); this.sel = n.path; this.repaint(); this._peekSoon(n); }
        }
    }
    dbl(x, y, mask) {
        const z = this._hover(x, y);
        if (this.pressItem) {
            const n = this.pressItem; this.pressItem = null; clearTimeout(this.peekTimer);
            if (n.dir) this._toggle(n); else this._play(this.tree.items(n));
        } else if (z === SB.SEARCH) {
            this._focusField();
            this.anchor = 0; this._moveCaret(this.query.length, true);
        } else if (z === SB.SPLIT) { this.split = 38; window.SetProperty(SB.PROP_SPLIT, 38); this.layout(); this.repaint(); }
        else this.down(x, y, mask);   // bam nhanh hai lan van tinh du hai lan
    }
    wheel(step) {
        if (this.scroll.max > 0) this.scroll.by(-step * S(40) * 2);
    }

    /** Hien thong tin bai vua bam; doi mot nhip de nhan dup (phat) khong lam nhay man hinh. */
    _peekSoon(n) {
        clearTimeout(this.peekTimer);
        this.peekTimer = setTimeout(() => { const l = this.tree.items(n); if (l.Count) HS.peek(l[0]); }, 200);
    }
    grab(x, y) { return this._zone(x, y) === SB.NONE; }

    /** Tha vao playlist thi co playlists.js lo; phan con lai cua cot nay khong nhan. */
    dragOver(a) { a.Effect = 0; }
    rightUp(x, y) {
        const z = this._hover(x, y);
        if (!this.scroll.dragging && z >= SB.ROW) this._treeMenu(z >= SB.CHEV ? z - SB.CHEV : z - SB.ROW, x, y);
    }

    // ---------- O tim kiem ----------
    _fieldX() { return this.b.search.x + S(40); }
    _fieldW() { return Math.max(0, this.b.search.w - S(40) - (this.query ? S(36) : S(12))); }
    _repaintField() { const s = this.b.search; if (s) window.RepaintRect(s.x, s.y, s.w, s.h); }
    /** Vi tri con tro ke tiep/truoc do, khong tach cap surrogate hay dau thanh to hop. */
    _next(i) {
        const q = this.query; if (i >= q.length) return q.length;
        i += /[\ud800-\udbff]/.test(q[i]) && i + 1 < q.length ? 2 : 1;
        while (i < q.length && SB.COMBINING.test(q[i])) i++;
        return i;
    }
    _prev(i) {
        const q = this.query; if (i <= 0) return 0;
        i--;
        while (i > 0 && SB.COMBINING.test(q[i])) i--;
        return i > 0 && /[\udc00-\udfff]/.test(q[i]) ? i - 1 : i;
    }
    _indexAt(x) {
        const font = TYPE.meta(), rel = x - this._fieldX();
        if (rel <= 0) return this.selecting ? this._prev(this.first) : this.first;
        let i = this.first, left = 0;
        while (i < this.query.length) {
            const n = this._next(i), right = this._measure(this.query.slice(this.first, n), font);
            if (rel < (left + right) / 2) return i;
            i = n; left = right;
        }
        return i;
    }
    /** Giu con tro trong khung nhin khi chuoi dai hon o. */
    _fit() {
        if (!this.b.search) return;
        if (!this.typing) { this.first = 0; return; }
        const font = TYPE.meta(), w = this._fieldW() - S(2);
        if (this.first > this.query.length) this.first = this.query.length;
        if (this.caret < this.first) this.first = this.caret;
        while (this.first < this.caret && this._measure(this.query.slice(this.first, this.caret), font) > w) this.first = this._next(this.first);
        while (this.first > 0) {
            const p = this._prev(this.first);
            if (this._measure(this.query.slice(p), font) > w) break;
            this.first = p;
        }
    }
    _setText(s) {
        this.query = s; this.caret = this.anchor = s.length;
        this._fit();
    }
    _moveCaret(i, extend) {
        this.caret = i; if (!extend) this.anchor = i;
        this._fit(); this._wake();
    }
    /** Hien con tro ngay va bat dau lai nhip nhay. */
    _wake() {
        if (!this.typing) return;
        if (this.blinkTimer) clearInterval(this.blinkTimer);
        this.blinkOn = true;
        this.blinkTimer = setInterval(() => { this.blinkOn = !this.blinkOn; this._repaintField(); }, SB.BLINK);
        this._repaintField();
    }
    /** Mo o tim bang phim tat (Ctrl+F), chu dang co duoc chon san. */
    find(remote) {
        this.remote = !!remote; this.near = true; if (!remote) setFocusTo(this); this._hint(); this._focusField(); this.anchor = 0; this._moveCaret(this.query.length, true); this.repaint();
        if (this.query.trim() && !HS.nav.near) { this.sent = ''; this._send(); }
    }
    /** Bam chuot vao o: ban phim ve thang khung nay, tim nhu binh thuong. */
    _own() { if (this.remote) { this.remote = false; window.NotifyOthers('hs_typeoff', ''); } if (this.near && !this.query) { this.near = false; this._hint(); this._repaintField(); } }
    _focusField() { this.typing = true; this._shortcuts(true); this._wake(); }
    /** Khi dang go, phim chu khong duoc chay phim tat cua foobar2000 (chi JSplitter co ham nay). */
    _shortcuts(block) { HS.keys.soft(block); }
    _blur() {
        if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = 0; }
        this.selecting = false;
        if (!this.typing) return;
        this.typing = false; this.blinkOn = false; this._own();
        this._shortcuts(this.focused);
        this.anchor = this.caret;
        this._fit(); this._repaintField();
    }
    focus(on) {
        this.focused = on; this._shortcuts(on);
        if (on) return;
        this._blur(); this.ahead.end();
        if (this.kbd) { this.kbd = false; this.repaint(); }
    }

    _replace(from, to, s) {
        if (from === to && !s) return;
        s = s.slice(0, Math.max(0, SB.MAX_QUERY - (this.query.length - (to - from))));
        this.query = this.query.slice(0, from) + s + this.query.slice(to);
        this._moveCaret(from + s.length, false);
        this._cancelSend();
        this.sendTimer = setTimeout(() => { this.sendTimer = 0; this._send(); }, SB.DEBOUNCE);
    }
    /** Chen s vao cho con tro, thay phan dang chon. */
    _insert(s) { this._replace(Math.min(this.caret, this.anchor), Math.max(this.caret, this.anchor), s); }
    _cancelSend() { if (this.sendTimer) { clearTimeout(this.sendTimer); this.sendTimer = 0; } }
    _send() {
        this._cancelSend();
        const q = this.query.trim();
        if (q === this.sent) return;
        this.sent = q;
        HS.go(HS.nav.view, { query: q, near: this.near });       // khung giua hien ket qua ben canh, man hinh dang xem giu nguyen
    }
    _copy() {
        const s = this.query.slice(Math.min(this.caret, this.anchor), Math.max(this.caret, this.anchor));
        if (!s) return false;
        try { utils.SetClipboardText(s); return true; } catch (e) { return false; }
    }

    // Backspace xu ly o char() chu khong o keyDown(): bo go tieng Viet gui backspace
    // xen giua cac ky tu Unicode, di chung mot duong thi thu tu luon dung.
    char(code) {
        if (!this.typing) { this.ahead.char(code); return; }
        const sel = this.caret !== this.anchor;
        if (code === 8) {
            if (sel) this._insert('');
            else if (this.caret > 0) {
                const q = this.query, c = this.caret;
                const pair = c > 1 && /[\udc00-\udfff]/.test(q[c - 1]) && /[\ud800-\udbff]/.test(q[c - 2]);
                this._replace(c - (pair ? 2 : 1), c, '');
            }
        } else if (code === 127) {     // Ctrl+Backspace: xoa mot tu
            if (sel) this._insert('');
            else this._replace(this.query.slice(0, this.caret).replace(/\S*\s*$/, '').length, this.caret, '');
        } else if (code === 1) { this.anchor = 0; this._moveCaret(this.query.length, true); }
        else if (code === 3) this._copy();
        else if (code === 24) { if (this._copy()) this._insert(''); }
        else if (code === 22) {
            let s = null;
            try { s = utils.GetClipboardText(); } catch (e) { }
            if (s) this._insert(String(s).replace(/[\u0000-\u001f\u007f]+/g, ' '));
        } else if (code >= 32) this._insert(String.fromCharCode(code));
    }
    keyDown(vk) {
        if (!this.typing) {
            if (vk === 27 && this.ahead.text) this.ahead.end();
            else if (vk === 27 && this.query) { this._setText(''); this._send(); this.repaint(); }
            else this._treeKey(vk);
            return;
        }
        const shift = utils.IsKeyPressed(0x10), lo = Math.min(this.caret, this.anchor), hi = Math.max(this.caret, this.anchor);
        switch (vk) {
            case 27:   // Esc: xoa tu khoa, bam lan nua thi roi o
                if (this.query) { this._replace(0, this.query.length, ''); this._send(); if (!this.near) break; }
                this._blur();       // mo bang phim tat thi mot lan Esc la xong
                break;
            case 13: this._send(); window.NotifyOthers('hs_find', vk); break;       // phat ket qua dang chon
            case 38: if (this.query) window.NotifyOthers('hs_find', vk); break;
            case 40:   // dang co tu khoa: di trong khung ket qua; khong thi xuong cay
                this._send(); if (this.query) { window.NotifyOthers('hs_find', vk); break; } if (this.remote) break; this._blur();
                if (this.tree.rows.length) this._step(0);
                break;
            case 46: if (lo !== hi) this._insert(''); else this._replace(this.caret, this._next(this.caret), ''); break;
            case 37: this._moveCaret(lo !== hi && !shift ? lo : this._prev(this.caret), shift); break;
            case 39: this._moveCaret(lo !== hi && !shift ? hi : this._next(this.caret), shift); break;
            case 36: this._moveCaret(0, shift); break;
            case 35: this._moveCaret(this.query.length, shift); break;
        }
    }
}
