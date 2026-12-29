'use strict';
/**
 * Lich su man hinh cho nut Back / Forward cua chuot. Chi panel noi dung giu lich su; panel khac nho no qua 'hs_back' (common.js).
 * Mot muc = { key, view, pl (GUID), folder, album, query, over: '' | 'lyrics' | 'view' | 'pick', h, scroll }.
 */
HS.hist = {
    list: [], at: -1, timer: 0, quiet: 0, MAX: 50, content: null, layers: {},
    /** content: Content; layers: { lyrics, view, pick }. */
    start(content, layers) { this.content = content; this.layers = layers; this.timer = setTimeout(() => this.settle(), 700); },
    snap() {
        const n = HS.nav, L = this.layers, over = L.pick.h1 ? 'pick' : L.view.h1 ? 'view' : L.lyrics.on ? 'lyrics' : '', h = over && over !== 'lyrics' ? L[over].h1 : null;
        const s = { view: n.view, pl: n.view === 'playlist' && plman.ActivePlaylist >= 0 ? HS.plId(plman.ActivePlaylist) : '', folder: n.view === 'folder' ? n.folder || '' : '', album: n.view === 'album' ? n.album : null, artist: n.view === 'artist' ? n.artist : null, via: n.view === 'album' ? n.via : null, query: String(n.query || '').trim(), over, h, scroll: this.offset() };
        s.key = JSON.stringify([s.view, s.pl, s.folder, s.album ? s.album.key : s.artist ? s.artist.key : '', s.query, over, h ? (h.build ? h.sig : HS.artKey(h)) : '']);
        return s;
    },
    offset() { const c = this.content.cur; return c ? c.scroll.target : 0; },
    /** Goi ngay TRUOC khi man hinh doi: nho cho dang cuon. Vai su kien lien nhau (doi playlist roi doi man hinh) gop thanh mot buoc. */
    touch() {
        if (this.timer) return; const s = this.list[this.at];
        if (s && Date.now() > this.quiet) s.scroll = this.offset();
        this.timer = setTimeout(() => this.settle(), 60);
    },
    settle() {
        this.timer = 0; const s = this.snap(), old = this.list[this.at], prev = this.list[this.at - 1]; if (old && old.key === s.key) return;
        if (!old) { this.list = [s]; this.at = 0; return; }
        // Dang go tiep tu khoa, hoac vua quay lai mot muc: sua muc hien tai, khong them buoc
        if (Date.now() < this.quiet || (old.query && s.query && old.over === s.over)) { this.list[this.at] = s; return; }
        // Tu tay dong lyrics / anh bia / album / tim kiem thi nhu da bam Back
        if (prev && prev.key === s.key && (old.over || old.query || old.view === 'album' || old.view === 'artist')) { this.at--; return; }
        this.list.length = this.at + 1; this.list.push(s); if (this.list.length > this.MAX) this.list.shift(); this.at = this.list.length - 1;
    },
    /** Su kien doi playlist nay la do chinh lich su vua doi: khung phu vua mo lai khong duoc dong. */
    own() { return Date.now() < this.quiet && !!this.goal && this.goal.pl === HS.plId(plman.ActivePlaylist); },
    /** d = -1: ve man hinh truoc, 1: tien toi. */
    go(d) {
        if (this.timer) { clearTimeout(this.timer); this.settle(); }
        if (this.list[this.at]) this.list[this.at].scroll = this.offset();
        for (let i = this.at + d; i >= 0 && i < this.list.length; i += d) if (this.show(this.list[i])) { this.at = i; return true; }
        return false;
    },
    show(s) {
        const L = this.layers, C = this.content, pl = s.view === 'playlist' && s.pl ? plman.FindByGUID(s.pl) : -1;
        if (s.view === 'playlist' && s.pl && pl < 0) return false;                  // playlist nay da bi xoa: bo qua
        this.quiet = Date.now() + 400; this.goal = s;
        L.pick.h1 && L.pick.close(); L.view.h1 && L.view.close(); L.lyrics.on && s.over !== 'lyrics' && L.lyrics.close();
        const moved = pl >= 0 && pl !== plman.ActivePlaylist; if (moved) plman.ActivePlaylist = pl;
        const n = HS.nav;
        if (n.view !== s.view || (s.view === 'folder' && (n.folder || '') !== s.folder) || (s.view === 'album' && n.album !== s.album) || (s.view === 'artist' && n.artist !== s.artist) || String(n.query || '').trim() !== s.query) HS.go(s.view, { folder: s.folder, album: s.album, artist: s.artist, via: s.via, query: s.query });
        else if (moved) C.sync();                                                   // nap danh sach ngay, su kien doi playlist co the toi sau
        if (C.cur) C.cur.scroll.to(s.scroll, true);
        if (s.over === 'lyrics') { if (!L.lyrics.on) L.lyrics.open(); } else if (s.over && s.h.build) L.view.openFace(s.h); else if (s.over) L[s.over].open(s.h);
        window.Repaint(); return true;
    }
};
