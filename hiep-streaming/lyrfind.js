'use strict';
/**
 * Cua so tim loi bai hat, mo o khung giua: ben trai la cac ban tim duoc, ben phai xem truoc loi, bam nut thi dung cho bai do.
 * Nguon doc thang: LRCLIB va lyrics.ovh (API mo). LyricFind va Google khong cho ung dung doc, nen chi mo trang trong trinh duyet; nguoi dung chep loi roi bam Paste lyrics.
 */
const LFD = { MAX: 60, WAIT: 500, NEAR: 4, BLINK: 530 };

class LyricsFinder extends Component {
    constructor() {
        super(); this.area = null; this.h1 = null; this.list = []; this.sel = -1; this.hotId = ''; this.press = ''; this.ticket = 0; this.state = ''; this.btns = []; this.lines = []; this.foot = 0; this.shot = this.glass = null; this.glassAt = '';
        this.scroll = new Scroller(this); this.pv = new Scroller(this); this.q = ''; this.caret = this.anchor = this.first = 0; this.typing = false; this.blink = false; this.blinkT = 0; this.waitT = 0; this.asked = '';
    }
    rescale(f) { super.rescale(f); this.pv.scale(f); this.pvKey = ''; }
    setArea(x, y, w, h) { this.area = { x, y, w, h }; if (this.h1) this.setBounds(x, y, w, h); }
    open(h) {
        if (!h) return; if (HS.hist) HS.hist.touch(); const a = this.area; if (!(this.w > 0)) this.shot = HS.frost.take();
        this.h1 = h; this.key = h.RawPath + '|' + h.SubSong; this.title = TF.title.EvalWithMetadb(h).replace(/^\s*\[[^\]]*\]\s*/, ''); this.artist = TF.artist.EvalWithMetadb(h); this.len = h.Length || 0;
        this.own = this.q = HS.lyOwn.plain(this.title); this.caret = this.anchor = this.q.length; this.first = 0; this.list = []; this.sel = -1; this.pvKey = '';
        this.setBounds(a.x, a.y, a.w, a.h); setFocusTo(this); this.search();
    }
    close() {
        if (HS.hist) HS.hist.touch(); this.ticket++; clearTimeout(this.waitT); this.blur(); this.h1 = null; this.list = []; this.lines = []; this.sel = -1; this.shot = this.glass = null; this.glassAt = this.hotId = ''; HS.stopAnim(this.scroll); HS.stopAnim(this.pv);
        this.setBounds(0, 0, 0, 0); window.SetCursor(32512); if (HS.host.focused === this) setFocusTo(HS.host.items[0]); window.Repaint();
    }

    // ---------- Tim ----------
    /** Hoi cac nguon cung luc, nguon nao xong thi hien ngay. */
    async search() {
        clearTimeout(this.waitT); this.waitT = 0; const q = this.q.trim(); if (!q) return; const t = ++this.ticket, e = encodeURIComponent, O = HS.lyOwn, base = 'https://lrclib.net/api/search?', who = this.artist.split(/\s*(?:[;,&\/]|\bfeat\.?|\bft\.?)\s*/i).filter(a => a)[0] || '';
        this.asked = q; this.list = []; this.sel = -1; this.pvKey = ''; this.scroll.to(0, true); this.state = 'Searching…'; this.layout(); this.repaint();
        const urls = [base + 'q=' + e(q)], own = O.fold(q) === O.fold(this.own); let left = 0, bad = 0;
        if (own && who) urls.push(base + 'track_name=' + e(q) + '&artist_name=' + e(who)); if (O.fold(q) !== q.toLowerCase()) urls.push(base + 'q=' + e(O.fold(q)));
        const jobs = urls.map(u => async () => (await O.ask(u) || []).map(r => ({ t: r.trackName || r.name || '', a: r.artistName || '', al: r.albumName || '', len: +r.duration || 0, sync: r.syncedLyrics || '', plain: r.plainLyrics || '', from: 'LRCLIB' })));
        if (who) jobs.push(async () => { const j = await O.ask('https://api.lyrics.ovh/v1/' + e(who) + '/' + e(q)); return j && j.lyrics ? [{ t: q, a: who, al: '', len: 0, sync: '', plain: String(j.lyrics), from: 'lyrics.ovh' }] : []; });
        left = jobs.length;
        jobs.forEach(run => run().catch(x => { bad++; console.log('HS lyrics find: ' + x); return []; }).then(l => {
            if (t !== this.ticket) return; left--; this.add(l);
            this.state = this.list.length ? '' : left ? 'Searching…' : bad === jobs.length ? 'The lyrics services did not answer. Check your connection, then search again.' : 'No lyrics found. Try a shorter name, or copy the lyrics from a website and press Paste lyrics.';
            this.layout(); this.repaint();
        }));
    }
    /** Them ket qua, bo ban trung, xep: dung ca si, do dai gan bai dang nghe, co moc gio. Giu dong dang chon. */
    add(l) {
        const O = HS.lyOwn, me = O.fold(this.artist), name = O.fold(this.asked), was = this.list[this.sel], mine = this.touched, seen = new Map();
        l.forEach(r => {
            r.near = this.len > 0 && r.len > 0 && Math.abs(r.len - this.len) <= LFD.NEAR; const a = O.fold(r.a);
            r.k = (me && a && (a.indexOf(me) >= 0 || me.indexOf(a) >= 0) ? 8 : 0) + (O.fold(O.plain(r.t)) === name ? 4 : 0) + (r.near ? 2 : 0) + (r.sync ? 1 : 0);
        });
        this.list.concat(l.filter(r => (r.sync || r.plain).trim())).forEach(r => { const k = O.fold(r.t) + '|' + O.fold(r.a) + '|' + Math.round(r.len / 3) + (r.sync ? 's' : ''); const o = seen.get(k); if (!o || r.k > o.k) seen.set(k, o && o === was ? o : r); });
        this.list = Array.from(seen.values()).sort((x, y) => y.k - x.k || Math.abs(x.len - this.len) - Math.abs(y.len - this.len)).slice(0, LFD.MAX);
        const i = mine && was ? this.list.indexOf(was) : -1; this.sel = i >= 0 ? i : this.list.length ? 0 : -1; if (i < 0) this.touched = false; this.pvKey = '';
    }
    /** Loi cua ban r; timed: giu moc gio. */
    raw(r, timed) { return timed && r.sync ? r.sync : r.plain || HS.parseLyrics(r.sync).lines.map(l => l.s).join('\n'); }
    use(timed) {
        const r = this.list[this.sel]; if (!r) return; const s = this.raw(r, timed === undefined ? r.near || !r.len : timed), name = this.title;
        if (HS.lyricsKey() === this.key) HS.lyricsDo('paste', s); else { HS.lyOwn.save(this.key, s); HS.say('Lyrics saved for ' + name); }      // da sang bai khac: van luu cho dung bai
        this.close();
    }
    go(url) { HS.copyText((this.q.trim() + ' ' + this.artist).trim()); utils.Run(url); this.list = []; this.sel = -1; this.pvKey = ''; this.ticket++; }

    // ---------- Bo cuc ----------
    buttons(x0, w) {
        const r = this.list[this.sel], out = []; let x = x0, y = 0;
        (r ? [['use', 'Use these lyrics']].concat(r.sync && r.len && !r.near ? [['timed', 'Use with timing']] : []) : []).concat([['paste', 'Paste lyrics'], ['lf', 'LyricFind'], ['google', 'Google'], ['more', 'Other services']]).forEach(([id, label]) => {
            const bw = Math.min(w, ctTextWidth(label, TYPE.smallBold()) + S(32)); if (x > x0 && x + bw > x0 + w) { x = x0; y += S(42); } out.push({ id, label, x, y, w: bw, h: S(34) }); x += bw + S(8);
        });
        this.foot = y + S(68); return out;
    }
    layout() {
        if (this.w <= 0) return; const w = Math.min(S(880), this.w - S(32)), h = Math.min(S(640), this.h - S(32)), b = this.box = { x: this.x + Math.round((this.w - w) / 2), y: this.y + Math.round((this.h - h) / 2), w, h }, p = S(24), iw = b.w - 2 * p;
        this.btns = this.buttons(b.x + p, iw); const down = b.y + b.h - this.foot + S(16); this.btns.forEach(r => { r.y += down; }); this.btns.push({ id: 'close', x: b.x + b.w - S(52), y: b.y + S(16), w: S(36), h: S(36) });
        this.field = { x: b.x + p, y: b.y + S(82), w: iw, h: S(40) }; const top = this.field.y + this.field.h + S(14), room = Math.max(1, b.y + b.h - this.foot - top), wide = iw >= S(560), g = S(20);
        this.lv = wide ? { x: b.x + p, y: top, w: Math.round((iw - g) * 0.46), h: room } : { x: b.x + p, y: top, w: iw, h: Math.max(1, Math.round((room - S(12)) * 0.5)) };
        this.tv = wide ? { x: this.lv.x + this.lv.w + g, y: top, w: iw - this.lv.w - g, h: room } : { x: b.x + p, y: top + this.lv.h + S(12), w: iw, h: Math.max(1, room - this.lv.h - S(12)) };
        this.rh = S(56); const v = this.lv; this.scroll.set(this.list.length * this.rh, v.h, { x: v.x + v.w - S(10), y: v.y, w: S(12), h: v.h }); this.preview(); this.fit();
        const at = this.shot && this.shot.w === window.Width && this.shot.h === window.Height ? [b.x, b.y, b.w, b.h].join() : ''; if (at === this.glassAt) return;
        this.glassAt = at; this.glass = at ? HS.frost.card(this.shot, b.x, b.y, b.w, b.h, S(14), T.raised, 214) : null;
    }
    /** Ngat dong loi xem truoc; chi lam khi doi ban hoac doi be ngang. */
    preview() {
        const r = this.list[this.sel], v = this.tv, key = r ? this.sel + '|' + this.list.length + '|' + r.from + r.a + r.len + '|' + v.w : ''; if (key !== this.pvKey || !r) {
            this.pvKey = key; this.lines = []; let y = S(14); const w = v.w - S(36), f = TYPE.body(); ctTextWidth('', f);
            if (r) HS.parseLyrics(this.raw(r, true)).lines.forEach(l => {
                if (!l.s) { if (this.lines.length) y += S(12); return; } const cut = ctMeasureGr.CalcTextWidth(l.s, f) > w ? ctMeasureGr.EstimateLineWrap(l.s, f, w) || [] : [l.s, 0]; for (let i = 0; i < cut.length; i += 2) { const s = String(cut[i]).trim(); if (s) { this.lines.push({ s, y }); y += S(24); } }
            });
            this.pvH = y + S(14); this.pv.pos = this.pv.target = 0;
        }
        this.pv.set(this.lines.length ? this.pvH : 0, v.h, { x: v.x + v.w - S(14), y: v.y + S(4), w: S(12), h: Math.max(1, v.h - S(8)) });
    }
    pick(i) { if (i < 0 || i >= this.list.length) return; this.touched = true; if (i !== this.sel) { this.sel = i; this.layout(); } const y = i * this.rh, s = this.scroll; if (y < s.target) s.to(y); else if (y + this.rh > s.target + this.lv.h) s.to(y + this.rh - this.lv.h); this.repaint(); }

    // ---------- Ve ----------
    paint(gr) {
        const b = this.box, p = S(24), dim = ctDim(T.hover), v = this.lv, t = this.tv, f = this.field; gr.FillSolidRect(this.x, this.y, this.w, this.h, RGBA(0, 0, 0, 150));
        HS.shadow(gr, b.x, b.y, b.w, b.h, S(14)); if (this.glass) gr.DrawImage(this.glass, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); else roundRect(gr, b.x, b.y, b.w, b.h, S(14), T.raised); HS.rim(gr, b.x, b.y, b.w, b.h, S(14));
        text(gr, 'Find lyrics', TYPE.title(), T.text, b.x + p, b.y + S(16), b.w - 2 * p - S(40), S(32));
        text(gr, 'For “' + this.title + '”' + (this.artist ? ' by ' + this.artist : '') + (this.len ? ', ' + this.time(this.len) : ''), TYPE.small(), dim, b.x + p, b.y + S(48), b.w - 2 * p - S(40), S(20));
        this.paintField(gr, f, dim);
        if (this.list.length) {
            if (gr.PushClip) gr.PushClip(v.x, v.y, v.w, v.h); const off = this.scroll.offset, i0 = Math.max(0, Math.floor(off / this.rh)), i1 = Math.min(this.list.length, Math.ceil((off + v.h) / this.rh)), rw = v.w - S(12);
            for (let i = i0; i < i1; i++) {
                const r = this.list[i], y = v.y + i * this.rh - off, on = i === this.sel, hot = this.hotId === 'r' + i; if (on || hot) roundRect(gr, v.x, y + S(1), rw, this.rh - S(2), S(8), RGBA(255, 255, 255, on ? 36 : 18));
                const tag = r.sync ? 'Synced' : 'Text', tw = S(58); text(gr, tag, TYPE.small(), r.sync ? ctAccentOn(T.hover) : dim, v.x + rw - tw - S(12), y, tw, this.rh, DT.R);
                const x = v.x + S(12), w = rw - tw - S(32); text(gr, r.t, TYPE.name(), T.text, x, y + S(8), w, S(22)); text(gr, [r.a, r.len ? this.time(r.len) : r.from].filter(s => s).join(', '), TYPE.small(), dim, x, y + S(30), w, S(18));
            }
            if (gr.PopClip) gr.PopClip(); this.scroll.paint(gr); roundRect(gr, t.x, t.y, t.w, t.h, S(10), RGBA(0, 0, 0, 60));
            if (gr.PushClip) gr.PushClip(t.x, t.y, t.w, t.h); const o = this.pv.offset; this.lines.forEach(l => { const y = t.y + l.y - o; if (y > t.y - S(24) && y < t.y + t.h) text(gr, l.s, TYPE.body(), T.text, t.x + S(16), y, t.w - S(32), S(24)); }); if (gr.PopClip) gr.PopClip(); this.pv.paint(gr);
        } else { const y0 = v.y, y1 = t.y + t.h, w = Math.min(S(460), f.w - S(24)); gr.GdiDrawText(this.state, TYPE.body(), dim, f.x + Math.round((f.w - w) / 2), y0 + Math.round((y1 - y0) * 0.36), w, S(76), DT.WRAP | 1); }
        this.btns.forEach(r => {
            const hot = this.hotId === r.id; if (r.id === 'close') { if (hot) circle(gr, r.x, r.y, r.w, RGBA(255, 255, 255, 30)); icon(gr, ICON.clear, 14, hot ? T.text : dim, r.x, r.y, r.w, r.h); return; }
            const main = r.id === 'use'; roundRect(gr, r.x, r.y, r.w, r.h, r.h >> 1, main ? hot ? mix(T.accent, T.text, 0.2) : T.accent : RGBA(255, 255, 255, hot ? 52 : 28)); text(gr, r.label, TYPE.smallBold(), main ? T.rail : T.text, r.x, r.y, r.w, r.h, DT.C);
        });
    }
    paintField(gr, f, dim) {
        roundRect(gr, f.x, f.y, f.w, f.h, f.h >> 1, RGBA(0, 0, 0, this.typing ? 110 : this.hotId === 'field' ? 90 : 70)); if (this.typing) HS.rim(gr, f.x, f.y, f.w, f.h, f.h >> 1);
        icon(gr, ICON.search, 14, dim, f.x + S(8), f.y, S(32), f.h); const x = f.x + S(44), w = f.w - S(60), font = TYPE.body(), s = this.q.slice(this.first);
        if (this.typing && this.caret !== this.anchor) { const lo = Math.max(this.first, Math.min(this.caret, this.anchor)), hi = Math.max(this.caret, this.anchor), a = this.wide(this.first, lo), z = Math.min(w, this.wide(this.first, hi)); gr.FillSolidRect(x + a, f.y + S(9), Math.max(0, z - a), f.h - S(18), mix(T.raised, T.accent, 0.45)); }
        text(gr, s || (this.typing ? '' : 'Song name'), font, s ? T.text : dim, x, f.y, w, f.h); if (this.typing && this.blink) gr.FillSolidRect(x + this.wide(this.first, this.caret), f.y + S(10), Math.max(1, S(1)), f.h - S(20), T.text);
    }
    time(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

    // ---------- O nhap ----------
    wide(a, b) { return b > a ? ctTextWidth(this.q.slice(a, b).replace(/ /g, '\u00a0'), TYPE.body()) : 0; }
    fit() { const w = this.field.w - S(64); if (this.caret < this.first) this.first = this.caret; while (this.first < this.caret && this.wide(this.first, this.caret) > w) this.first++; }
    wake() { clearInterval(this.blinkT); this.blink = true; this.blinkT = setInterval(() => { this.blink = !this.blink; const f = this.field; if (this.w > 0) window.RepaintRect(f.x, f.y, f.w, f.h); }, LFD.BLINK); this.repaint(); }
    type() { this.typing = true; this.wake(); }
    blur() { clearInterval(this.blinkT); this.blinkT = 0; this.typing = this.blink = false; this.anchor = this.caret; }
    focus(on) { if (typeof window.SetShortcutFilter === 'function') window.SetShortcutFilter(on, true); if (!on && this.typing) { this.blur(); this.repaint(); } }
    caretTo(i, keep) { this.caret = Math.max(0, Math.min(this.q.length, i)); if (!keep) this.anchor = this.caret; this.fit(); this.wake(); }
    put(a, b, s) { this.q = (this.q.slice(0, a) + s + this.q.slice(b)).slice(0, 200); this.caretTo(a + s.length); clearTimeout(this.waitT); this.waitT = setTimeout(() => { if (this.q.trim() !== this.asked) this.search(); }, LFD.WAIT); }
    indexAt(x) { const d = x - this.field.x - S(44); let i = this.first; while (i < this.q.length && (this.wide(this.first, i) + this.wide(this.first, i + 1)) / 2 < d) i++; return i; }
    char(c) {
        if (!this.typing) { if (c < 32) return; this.type(); this.anchor = 0; this.caret = this.q.length; }      // go luon la thay ten dang co
        const lo = Math.min(this.caret, this.anchor), hi = Math.max(this.caret, this.anchor), copy = () => hi > lo && HS.copyText(this.q.slice(lo, hi));
        if (c === 8) this.put(hi > lo ? lo : Math.max(0, lo - 1), hi, ''); else if (c === 127) this.put(hi > lo ? lo : this.q.slice(0, lo).replace(/\S*\s*$/, '').length, hi, '');
        else if (c === 1) { this.anchor = 0; this.caretTo(this.q.length, true); } else if (c === 3) copy(); else if (c === 24) { if (copy()) this.put(lo, hi, ''); }
        else if (c === 22) { let s = ''; try { s = utils.GetClipboardText(); } catch (e) { } if (s) this.put(lo, hi, String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ')); } else if (c >= 32) this.put(lo, hi, String.fromCharCode(c));
    }
    keyDown(vk) {
        if (vk === 0x1B) { if (this.typing) { this.blur(); this.repaint(); } else this.close(); return; }
        if (vk === 0x26 || vk === 0x28) { this.pick(this.sel + (vk === 0x28 ? 1 : -1)); return; }
        if (vk === 0x0D) { if (this.q.trim() !== this.asked) this.search(); else this.use(); return; }
        if (vk === 0x21 || vk === 0x22) { this.pv.by((vk === 0x22 ? 1 : -1) * this.tv.h * 0.8); return; }
        if (!this.typing) return; const sh = utils.IsKeyPressed(0x10), lo = Math.min(this.caret, this.anchor), hi = Math.max(this.caret, this.anchor);
        if (vk === 0x25) this.caretTo(hi > lo && !sh ? lo : this.caret - 1, sh); else if (vk === 0x27) this.caretTo(hi > lo && !sh ? hi : this.caret + 1, sh); else if (vk === 0x24) this.caretTo(0, sh); else if (vk === 0x23) this.caretTo(this.q.length, sh); else if (vk === 0x2E) this.put(lo, hi > lo ? hi : lo + 1, '');
    }

    // ---------- Chuot ----------
    at(x, y) {
        const b = this.btns.find(r => inBox(r, x, y)); if (b) return b.id; if (inBox(this.field, x, y)) return 'field'; const v = this.lv;
        if (this.list.length && inBox(v, x, y) && x < v.x + v.w - S(12)) { const i = Math.floor((y - v.y + this.scroll.offset) / this.rh); if (i < this.list.length) return 'r' + i; } return inBox(this.box, x, y) ? '' : 'out';
    }
    move(x, y, m) {
        if (this.press === 'field' && (m & 1)) { this.caretTo(this.indexAt(x), true); return; }
        const s = this.scroll.move(x, y), k = this.pv.move(x, y), z = s || k ? '' : this.at(x, y); window.SetCursor(z === 'field' ? 32513 : z && z !== 'out' ? 32649 : 32512); if (z !== this.hotId) { this.hotId = z; this.repaint(); }
    }
    leave() { if (this.hotId) { this.hotId = ''; this.repaint(); } }
    down(x, y) { this.press = ''; if (this.scroll.down(x, y) || this.pv.down(x, y)) return; const z = this.press = this.at(x, y); if (z === 'field') { this.typing = true; this.caretTo(this.indexAt(x)); } else if (this.typing) { this.blur(); this.repaint(); } }
    dbl(x, y) { const z = this.at(x, y); if (z[0] === 'r' && z.length > 1) { this.press = ''; this.pick(+z.slice(1)); this.use(); } else if (z === 'field') { this.type(); this.anchor = 0; this.caretTo(this.q.length, true); } else this.down(x, y); }
    up(x, y) {
        const a = this.scroll.up(), c = this.pv.up(); if (a || c) return; const z = this.at(x, y), was = this.press; this.press = ''; if (!z || z !== was || z === 'field') return;
        if (z === 'close' || z === 'out') this.close(); else if (z === 'use') this.use(); else if (z === 'timed') this.use(true); else if (/^r\d/.test(z)) this.pick(+z.slice(1));
        else if (z === 'more') { this.close(); HS.lyricsOther(); }
        else if (z === 'paste') { const s = HS.lyricsClip(); if (!s) { HS.say('Copy the lyrics text first, then press Paste lyrics'); return; } this.list = [{ t: this.title, a: 'From the clipboard', al: '', len: 0, near: false, sync: HS.parseLyrics(s).synced ? s : '', plain: s, from: '', k: 0 }]; this.ticket++; this.sel = 0; this.pvKey = ''; this.scroll.to(0, true); this.layout(); this.repaint(); }
        else if (z === 'lf') { this.go('https://lyrics.lyricfind.com/'); this.tell('The song name is copied. Paste it in the search box on LyricFind. If you can copy the lyrics there, come back and press Paste lyrics.'); }
        else if (z === 'google') { this.go('https://www.google.com/search?q=' + encodeURIComponent([this.q.trim(), this.artist, 'lyrics'].filter(s => s).join(' '))); this.tell('Copy the lyrics in your browser, then come back and press Paste lyrics.'); }
    }
    tell(s) { this.state = s; this.layout(); this.repaint(); }
    wheel(step, x, y) { (inBox(this.tv, x, y) && this.list.length ? this.pv : this.scroll).by(-step * S(72)); }
    panner() { return null; }
    event(name, h) { if (name === 'lyrfind') this.open(fb.IsPlaying ? fb.GetNowPlaying() : null); else if (this.h1 && (name === 'locate' || name === 'pick' || name === 'embed' || (name === 'view' && h) || name === 'nav')) this.close(); }
}
