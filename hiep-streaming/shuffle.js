'use strict';
/**
 * Thu tu cac bai sap phat. foobar2000 khong cho biet thu tu ngau nhien cua no, nen khi bat shuffle thi khung nay tu xao playlist mot lan,
 * roi luon dat dung bai ke tiep o cuoi hang doi cua foobar ("bai dat san"). Bai nguoi dung tu them vao hang doi luon duoc phat truoc.
 * Khong xao ma them bai vao hang doi: foobar se di tiep o playlist cua bai do, nen khung nay nho cho dang nghe de quay lai (auto).
 * mode: 'shuffle' | 'custom' (nguoi dung da keo doi cho khi phat theo thu tu, hoac auto) | '' (khong can thiep). Chi khung loi bai hat chay phan nay.
 * seq: chi so bai trong playlist id, seq[pos] la bai dang phat. away: dang phat mot bai cua hang doi nam ngoai playlist nay.
 */
class Planner extends Component {
    constructor() {
        super(); this.mode = ''; this.kind = 0; this.id = ''; this.seq = []; this.pos = 0; this.keys = []; this.away = false;
        this.put = null; this.backTo = -1; this.mine = []; this.gone = null; this.busy = false; this.dirty = false; this.timer = 0; this.told = null; this.auto = false; this.loose = false;
        this.KEY = fb.TitleFormat('%path%|%subsong%'); this.GROUP = { 5: fb.TitleFormat('%album artist%|%album%|%date%'), 6: fb.TitleFormat('$directory_path(%path%)') };
    }
    get on() { return !!this.mode; }
    get pl() { if (!this.id) return -1; try { return plman.FindByGUID(this.id); } catch (e) { return -1; } }
    here() { const l = fb.IsPlaying ? plman.GetPlayingItemLocation() : null; return l && l.IsValid ? { pl: l.PlaylistIndex, i: l.PlaylistItemIndex } : null; }

    // ---------- Lap thu tu ----------
    mix(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    /** Mot vong xao du n bai, khong co bai cur. Xao theo album / thu muc thi giu thu tu trong nhom va nghe not nhom dang phat truoc. */
    cycle(cur) {
        const n = this.keys.length, tf = this.GROUP[this.kind], all = []; for (let i = 0; i < n; i++) if (i !== cur) all.push(i); if (!tf) return this.mix(all);
        const g = tf.EvalWithMetadbs(plman.GetPlaylistItems(this.pl)), map = new Map(), late = []; let own = [];
        all.forEach(i => { const k = g[i]; if (cur >= 0 && k === g[cur]) (i > cur ? own : late).push(i); else if (map.has(k)) map.get(k).push(i); else map.set(k, [i]); });
        this.mix(Array.from(map.values())).forEach(l => { own = own.concat(l); }); return own.concat(late);
    }
    read() { this.dirty = false; const p = this.pl; this.keys = p >= 0 ? this.KEY.EvalWithMetadbs(plman.GetPlaylistItems(p)) : []; }
    start(at) { this.id = HS.plId(at.pl); this.read(); this.mode = 'shuffle'; this.auto = false; this.away = false; this.seq = [at.i].concat(this.cycle(at.i)); this.pos = 0; }
    stop() { this.auto = false; this.mode = ''; this.id = ''; this.seq = []; this.keys = []; this.pos = 0; this.away = false; }
    again() { const at = this.here(); if (this.mode !== 'shuffle') return; if (at && !this.away) this.start(at); else this.seq = this.seq.slice(0, this.pos + 1).concat(this.cycle(this.seq[this.pos])); this.sync(); HS.host.emit('plan'); }
    /** Phat theo thu tu ma nguoi dung keo doi cho: tu day di theo thu tu rieng, bat dau sau bai at. */
    custom(at, wrap) {
        this.stop(); this.id = HS.plId(at.pl); this.read(); this.mode = 'custom'; const n = this.keys.length, h = this.here(); this.away = !(h && h.pl === at.pl && h.i === at.i);
        this.seq = [at.i]; for (let j = 1; j <= (wrap ? n - 1 : n - 1 - at.i); j++) this.seq.push((at.i + j) % n);
    }
    /** Playlist vua doi: giu nguyen thu tu cac bai con lai, bai moi chen vao phan sap phat. */
    fix() {
        if (!this.dirty || !this.on) return; const old = this.keys, p = this.pl; if (p < 0) { this.stop(); return; }
        this.read(); const now = this.keys, at = new Map(), to = new Array(old.length).fill(-1), used = new Set(), h = this.here();
        now.forEach((k, i) => { if (at.has(k)) at.get(k).push(i); else at.set(k, [i]); });
        old.forEach((k, i) => { const l = at.get(k); if (l && l.length) { to[i] = l.shift(); used.add(to[i]); } });
        const cur = this.pos >= 0 && this.seq.length ? to[this.seq[this.pos]] : -1;
        if (this.mode === 'shuffle' && cur < 0 && !this.away && h && h.pl === p) { this.start(h); return; }
        const was = this.seq.slice(0, this.pos + 1).map(i => to[i]).filter(i => i >= 0), next = this.seq.slice(this.pos + 1).map(i => to[i]).filter(i => i >= 0);
        now.forEach((k, i) => {
            if (used.has(i)) return; if (this.mode === 'shuffle') { next.splice(Math.floor(Math.random() * (next.length + 1)), 0, i); return; }
            const b = next.indexOf(i - 1); next.splice(b < 0 ? (was[was.length - 1] === i - 1 ? 0 : next.length) : b + 1, 0, i);
        });
        this.seq = was.concat(next); this.pos = was.length - 1; if (cur < 0) this.away = true;
    }
    /** Chi so bai ke tiep, -1 neu het. */
    next() {
        this.fix(); if (!this.on) return -1;
        if (this.pos + 1 >= this.seq.length && this.mode === 'shuffle' && this.keys.length > 1) { const from = Math.max(0, this.pos - 200); this.seq = this.seq.slice(from).concat(this.cycle(this.seq[this.pos])); this.pos -= from; }
        return this.pos + 1 < this.seq.length ? this.seq[this.pos + 1] : -1;
    }
    /** Cac bai sap phat, toi da max: [{ h, pl, i, q: 0, s: vi tri trong seq }]. */
    list(max) {
        if (this.next() < 0) return []; const p = this.pl, l = plman.GetPlaylistItems(p), n = l.Count, out = [];
        for (let s = this.pos + 1; s < this.seq.length && out.length < max; s++) if (this.seq[s] < n) out.push({ h: l[this.seq[s]], pl: p, i: this.seq[s], q: 0, s }); return out;
    }
    /** Dua bai o vi tri s den truoc vi tri to. */
    move(s, to) { if (!(s > this.pos && s < this.seq.length) || to === s || to === s + 1) return; this.auto = false; const v = this.seq.splice(s, 1)[0]; this.seq.splice(Math.max(this.pos + 1, to > s ? to - 1 : to), 0, v); this.sync(); }

    /** Bo bai o vi tri s khoi cac bai sap phat (khong dung toi playlist). Tra ve cach dat no lai cho Undo. */
    skip(s) {
        if (!(s > this.pos && s < this.seq.length)) return null; this.auto = false; const v = this.seq.splice(s, 1)[0], o = { id: this.id, i: v, before: s < this.seq.length ? this.seq[s] : -1 }; this.sync(); return o;
    }
    unskip(o) { this.fix(); if (!this.on || this.id !== o.id || o.i >= this.keys.length) return; const k = o.before < 0 ? -1 : this.seq.indexOf(o.before, this.pos + 1); this.seq.splice(k < 0 ? this.seq.length : k, 0, o.i); this.sync(); }

    // ---------- Hang doi cua foobar ----------
    /** Nguoi dung co the them dung bai nay lan nua: uu tien muc cung cho trong playlist, roi muc nam ngay sau hang doi lan truoc. */
    findPut(q) {
        const w = this.put; if (!w) return -1; let c = q.map((e, k) => k).filter(k => q[k].Handle.Compare(w.h)); const s = c.filter(k => q[k].PlaylistIndex === w.pl && q[k].PlaylistItemIndex === w.i); if (s.length) c = s;
        return !c.length ? -1 : c.indexOf(this.mine.length) >= 0 ? this.mine.length : c[c.length - 1];
    }
    /** Hang doi khong chua het duoc playlist: het hang doi thi di tiep sau bai at. Tra ve trang thai cu de con Undo. */
    follow(at) {
        const was = { mode: this.mode, kind: this.kind, id: this.id, seq: this.seq, pos: this.pos, keys: this.keys, away: this.away, auto: this.auto };
        this.custom(at, plman.PlaybackOrder === 1); this.auto = true; return { was, h: HS.now.handle };
    }
    unfollow(o) { const h = HS.now.handle; if (o.h && h && o.h.Compare(h)) { Object.assign(this, o.was); this.dirty = true; } else this.stop(); }
    /** Hang doi cua rieng nguoi dung: [{ e: muc cua foobar, at: vi tri that }]. */
    own() { const q = plman.GetPlaybackQueueContents(), k = this.findPut(q); return q.map((e, at) => ({ e, at })).filter(o => o.at !== k); }
    /** Lam nhieu viec voi hang doi mot luc, xong moi dat lai bai ke tiep. */
    hold(f) { this.busy = true; try { const k = this.findPut(plman.GetPlaybackQueueContents()); if (k >= 0) plman.RemoveItemFromPlaybackQueue(k); this.put = null; f(); } finally { this.busy = false; } this.sync(); }
    /** Phat theo thu tu: co bai trong hang doi thi giu cho dang nghe; hang doi het va da ve dung mach thi thoi can thiep. */
    settle() {
        const o = plman.PlaybackOrder; if (!fb.IsPlaying || o > 1) return; const at = this.here(), q = this.own(), any = q.length > 0, loose = this.loose; this.loose = false;
        if (!this.on) {
            // Bam phat luc dang dung: bai dang nghe cung tu hang doi ra, nen mach se tiep tu bai cuoi trong hang doi
            let from = at; if (loose) q.forEach(({ e }) => { if (e.PlaylistIndex >= 0 && e.PlaylistItemIndex >= 0) from = { pl: e.PlaylistIndex, i: e.PlaylistItemIndex }; });
            if (any && from) { this.custom(from, o === 1); this.auto = true; } return;
        }
        if (!this.auto || any || this.gone || this.away || !at || at.pl !== this.pl || this.seq[this.pos] !== at.i) return;
        const n = this.keys.length, rest = this.seq.slice(this.pos + 1); if (rest.length ? rest.every((v, k) => v === (at.i + 1 + k) % n) : at.i === n - 1) this.stop();
    }
    sync() {
        if (this.busy) return; this.busy = true;
        try {
            this.settle();
            const i = fb.IsPlaying ? this.next() : -1, p = i >= 0 ? this.pl : -1, l = p >= 0 ? plman.GetPlaylistItems(p) : null, want = l && i < l.Count ? { h: l[i], pl: p, i } : null;
            const q = plman.GetPlaybackQueueContents(), k = this.findPut(q), e = k >= 0 ? q[k] : null;
            this.tell(!!want);
            if (!(want && e && k === q.length - 1 && e.PlaylistIndex === p && e.PlaylistItemIndex === i && e.Handle.Compare(want.h))) {
                if (e) plman.RemoveItemFromPlaybackQueue(k); this.put = null;
                // foobar chi nhan 256 bai: day roi thi thoi, dung nham bai cua nguoi dung la bai dat san
                if (want) { plman.AddPlaylistItemToPlaybackQueue(p, i); if (plman.GetPlaybackQueueContents().length > q.length - (e ? 1 : 0)) this.put = want; }
            }
        } catch (x) { console.log('HS plan: ' + x); }
        this.busy = false; this.mine = this.own().map(o => o.e.Handle);
    }
    /** Thanh phat khong tinh bai dat san vao so bai trong hang doi. */
    tell(on, force) { if (on !== this.told || force) { this.told = on; window.NotifyOthers('hs_autoq', on); } }
    soon() { if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; const m = this.own(), w = this.mine; if (w.length && m.length === w.length - 1 && m.every((o, k) => o.e.Handle.Compare(w[k + 1]))) this.gone = w[0]; this.sync(); }, 60); }

    // ---------- Theo doi ----------
    track() {
        const o = plman.PlaybackOrder, at = this.here(), h = HS.now.handle, b = this.backTo, queued = !!h && ((!!this.mine[0] && this.mine[0].Compare(h)) || (!!this.gone && this.gone.Compare(h)));
        this.backTo = -1; this.gone = null; if (!h) return;
        const p = this.pl; if (this.on && p >= 0 && plman.PlaylistItemCount(p) !== this.keys.length) this.dirty = true; this.fix();
        this.loose = queued && !this.on;
        if (!this.on) { if (o >= 3 && at) { this.kind = o; this.start(at); } }
        else if (at && at.pl === this.pl) {
            const i = at.i; if (b >= 0 && this.seq[b] === i) this.pos = b; else if (this.seq[this.pos + 1] === i) this.pos++; else if (this.seq[this.pos] === i) { /* nghe lai bai nay */ }
            else if (this.mode === 'custom' && !queued) this.stop();
            else { const k = this.seq.indexOf(i, this.pos + 1); if (k > 0) this.seq.splice(k, 1); this.seq.splice(++this.pos, 0, i); }
            this.away = false;
        } else if (queued || !at) this.away = true;
        else if (this.mode === 'custom') this.stop(); else this.start(at);
        this.sync(); this.tell(this.told, true);
    }
    order() {
        const o = plman.PlaybackOrder, at = this.here();
        if (o >= 3) { if ((this.mode !== 'shuffle' || this.kind !== o) && (at || this.mode)) { this.kind = o; if (at) this.start(at); } } else if (this.mode === 'shuffle' || o === 2 || (this.auto && !this.away)) this.stop();
        this.sync();
    }
    /** Nut Previous: ve dung bai vua nghe trong thu tu nay. */
    prev() {
        this.fix(); if (!this.on) { fb.Prev(); return; } const t = this.away ? this.pos : this.pos - 1, p = this.pl; if (t < 0 || p < 0) { fb.PlaybackTime = 0; return; }
        this.backTo = t; plman.ExecutePlaylistDefaultAction(p, this.seq[t]);
    }
    event(name, a) {
        if (name === 'track') this.track();
        else if (name === 'order') this.order();
        else if (name === 'queue') { if (!this.busy) this.soon(); }
        else if (name === 'prev') this.prev();
        else if (name === 'state') { if (!fb.IsPlaying) setTimeout(() => { if (!fb.IsPlaying) this.sync(); }, 250); }      // dung han: khong de bai dat san lam doi bai se phat khi bam Play
        else if (name === 'playlists' || (name === 'playlist_items' && a === this.pl)) { if (this.on) { this.dirty = true; this.soon(); } }
    }
    /** Dong khung: khong de lai bai dat san trong hang doi. */
    close() { try { const k = this.findPut(plman.GetPlaybackQueueContents()); if (k >= 0) plman.RemoveItemFromPlaybackQueue(k); this.put = null; } catch (e) { } }
}
