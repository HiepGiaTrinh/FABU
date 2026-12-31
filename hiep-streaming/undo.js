'use strict';
// Hoan tac / lam lai (Ctrl+Z, Ctrl+Y) cho moi thao tac tren playlist. Nhat ky dung chung giua cac panel.
// Noi dung playlist: dung bo nho hoan tac san co cua foobar2000. Tao / xoa / doi ten / doi cho playlist: tu dao nguoc.
HS.journal = { past: [], next: [] };
HS.plId = function (pl) { try { return plman.GetGUID(pl); } catch (e) { return ''; } };
HS._journalSync = function (toast) {
    window.NotifyOthers('hs_journal', JSON.stringify({ past: HS.journal.past, next: HS.journal.next, toast }));
    if (toast) HS.host.emit('toast', toast);
};
/**
 * Ghi mot thao tac vua lam. e.k: 'items' (noi dung playlist e.id da doi, da goi UndoBackup truoc do),
 * 'create', 'remove', 'rename' (old, now), 'move' (from, to). text: cau bao cho nguoi dung.
 */
HS.did = function (e, text) {
    e.text = text; HS.journal.past.push(e); if (HS.journal.past.length > 60) HS.journal.past.shift();
    HS.journal.next = [];
    HS._journalSync({ text, undo: true });
};
HS.quote = function (s) { return '“' + s + '”'; };
(function () {
    const find = e => { try { return e.id ? plman.FindByGUID(e.id) : -1; } catch (x) { return -1; } };
    const sign = pl => { const l = plman.GetPlaylistItems(pl), out = []; for (let i = 0; i < l.Count; i++) { const h = l[i]; out.push(h.RawPath + '|' + h.SubSong); } return out.join('\n'); };
    /** Dau van tay noi dung playlist. Luc tha file chua biet co bai nao vao hay khong: e.was giu dau truoc khi tha, con y nguyen thi khong lui. */
    HS.plMark = pl => HS.thumb.hash(sign(pl));
    /** Lui / tien mot buoc. Co luc foobar2000 tu ghi them mot moc trung (khi tha file): buoc nao khong doi gi thi di tiep. */
    // Ban chup noi dung truoc khi lui: playlist bi xoa roi khoi phuc thi foobar2000 quen het moc cu cua no
    const snaps = new Map(); let serial = 0;
    const content = (e, redo) => {
        const pl = find(e); if (pl < 0) return false;
        if (redo && !plman.IsRedoAvailable(pl)) {
            const s = snaps.get(e.snap); if (!s) return false;
            plman.UndoBackup(pl); plman.ClearPlaylist(pl); plman.InsertPlaylistItems(pl, 0, s); return true;
        }
        if (!redo) { e.snap = window.ID + '_' + (++serial); snaps.set(e.snap, plman.GetPlaylistItems(pl)); if (snaps.size > 60) snaps.delete(snaps.keys().next().value); }
        const old = sign(pl);
        for (let i = 0; i < 3; i++) {
            if (!(redo ? plman.IsRedoAvailable(pl) : plman.IsUndoAvailable(pl))) return i > 0;
            if (redo) plman.Redo(pl); else plman.Undo(pl);
            if (sign(pl) !== old) return true;
        }
        return true;
    };
    /**
     * Chay mot lenh trong menu Edit cua foobar2000 roi ghi vao nhat ky neu playlist dang mo doi, de Ctrl+Z lui dung thu tu. foobar2000 tu luu moc hoan tac cho cac lenh nay.
     * Lenh co the xong muon (hop thoai, quet file): HS.editSeen nghe tin playlist doi trong 15 giay. Co viec khac vao nhat ky thi thoi: thay doi do khong con chac la cua lenh nay.
     */
    let wait = null; const last = () => HS.journal.past[HS.journal.past.length - 1], check = () => {
        const w = wait; if (!w) return; if (Date.now() - w.t > 15000 || last() !== w.top) { wait = null; return; }
        const pl = find(w); if (pl < 0 || HS.plMark(pl) === w.mark) return; wait = null; if (plman.IsUndoAvailable(pl)) HS.noteItems(pl, w.name + ', “' + plman.GetPlaylistName(pl) + '”');
    };
    HS.editCmd = function (path, run) {
        if (path === 'Edit/Undo' || path === 'Edit/Redo') { HS.undoStep(path === 'Edit/Redo'); return; }
        const pl = plman.ActivePlaylist, name = path.split('/').pop().replace(/(\.\.\.|…)$/, ''); wait = null; if (pl < 0 || /^(select|invert|copy|search|find)/i.test(name)) { run(); return; }      // nhom nay khong doi noi dung
        wait = { id: HS.plId(pl), mark: HS.plMark(pl), name, top: last(), t: Date.now() }; run(); check();
    };
    /** Tin co the toi giua luc giao dien dang tu doi playlist, truoc khi no kip ghi nhat ky: cho mot nhip roi moi xet. */
    HS.editSeen = function () { if (wait) setTimeout(check, 60); };
    const ids = () => { const s = new Set(); for (let i = 0; i < plman.PlaylistCount; i++) s.add(HS.plId(i)); return s; };
    const drop = e => {
        const pl = find(e); if (pl < 0) return false;
        e.name = plman.GetPlaylistName(pl); e.at = pl; e.active = plman.ActivePlaylist === pl;
        plman.RemovePlaylistSwitch(pl); return true;
    };
    /** Lay lai playlist da xoa tu thung rac cua foobar2000. */
    const back = e => {
        const R = plman.PlaylistRecycler; let k = -1;
        for (let i = 0; i < R.Count && k < 0; i++) if (R.GetName(i) === e.name) k = i;
        if (k < 0) return false;
        const had = ids(); R.Restore(k);
        let pl = -1; for (let i = 0; i < plman.PlaylistCount; i++) if (!had.has(HS.plId(i))) pl = i;
        if (pl < 0) return false;
        const id = HS.plId(pl), old = e.id;
        if (id !== old) HS.journal.past.concat(HS.journal.next, [e]).forEach(j => { if (j.id === old) j.id = id; });
        if (e.at >= 0 && e.at < plman.PlaylistCount && e.at !== pl) { plman.MovePlaylist(pl, e.at); pl = e.at; }
        if (e.active) plman.ActivePlaylist = pl;
        return true;
    };
    const name = (e, s) => { const pl = find(e); if (pl < 0) return false; plman.RenamePlaylist(pl, s); return true; };
    const move = (e, to) => { const pl = find(e); if (pl < 0 || to >= plman.PlaylistCount) return false; plman.MovePlaylist(pl, to); return true; };
    const UNDO = { items: e => content(e, false), create: drop, remove: back, rename: e => name(e, e.old), move: e => move(e, e.from) };
    const REDO = { items: e => content(e, true), create: back, remove: drop, rename: e => name(e, e.now), move: e => move(e, e.to) };
    HS.undoStep = function (redo) {
        const J = HS.journal, from = redo ? J.next : J.past, to = redo ? J.past : J.next, e = from.pop();
        if (!e) {
            // Chua lam gi o day: van dung duoc moc hoan tac cua foobar2000 cho playlist dang mo
            const pl = plman.ActivePlaylist, ok = pl >= 0 && (redo ? plman.IsRedoAvailable(pl) : plman.IsUndoAvailable(pl));
            if (ok) { if (redo) plman.Redo(pl); else plman.Undo(pl); }
            HS._journalSync({ text: ok ? (redo ? 'Redone' : 'Undone') : redo ? 'Nothing to redo' : 'Nothing to undo' });
            return;
        }
        if (!redo && e.was && find(e) >= 0 && HS.plMark(find(e)) === e.was) { HS._journalSync({ text: 'Nothing to undo: no tracks were added' }); return; }
        let ok = false; try { ok = (redo ? REDO : UNDO)[e.k](e); } catch (x) { console.log('HS undo: ' + x); }
        if (ok) to.push(e);
        const what = e.text.charAt(0).toLowerCase() + e.text.slice(1);
        HS._journalSync(ok ? { text: (redo ? 'Redone: ' : 'Undone: ') + what, redo: !redo, undo: redo } : { text: (redo ? 'Can’t redo' : 'Can’t undo') + ': the playlist changed or no longer exists' });
        HS.host.emit('playlists');
    };
})();

/** Dong bao nho o day vung noi dung, co nut hoan tac ngay tai cho. */
class Toast extends Component {
    constructor() { super(); this.msg = null; this.k = 0; this.timer = 0; this.hot = false; this.area = null; this.mGr = GX.CreateImage(1, 1).GetGraphics(); }
    get label() { return this.msg && (this.msg.label ? this.msg.label : this.msg.undo ? 'Undo' : this.msg.redo ? 'Redo' : ''); }
    setArea(x, y, w, h) { this.area = { x, y, w, h }; this.place(); }
    place() {
        const a = this.area; if (!a || !this.msg) { this.setBounds(0, 0, 0, 0); return; }
        const tw = this.mGr.CalcTextWidth(this.msg.text, TYPE.body(), true), bw = this.label ? this.mGr.CalcTextWidth(this.label, TYPE.bodyBold(), true) + S(28) : 0;
        this.bw = bw; const w = Math.min(a.w - S(32), tw + bw + S(36)), h = S(44);
        this.setBounds(a.x + Math.round((a.w - w) / 2), a.y + a.h - Math.round((h + S(20)) * this.k), w, h);
    }
    event(name, m) { if (name === 'toast') this.show(m); }
    show(m) {
        this.msg = m; this.slide(1); clearTimeout(this.timer);
        this.timer = setTimeout(() => { this.timer = 0; this.slide(0); }, 6000);
    }
    slide(to) {
        const from = this.k; HS.tween('toast', HS.PACE.list, e => { this.k = from + (to - from) * e; if (!to && e === 1) this.msg = null; this.shift(); }); this.shift(true);
    }
    /** Dat lai cho va chi ve lai cho vua roi di cung cho moi, ke ca bong. all: ve ca khi dung yen (chu vua doi). */
    shift(all) {
        const m = S(20), o = [this.x, this.y, this.w, this.h]; this.place(); if (!all && this.w === o[2] && this.y === o[1]) return;
        const l = [o, [this.x, this.y, this.w, this.h]].filter(b => b[2] > 0); if (!l.length) return; const x = Math.min(...l.map(b => b[0])) - m, y = Math.min(...l.map(b => b[1])) - m;
        window.RepaintRect(x, y, Math.max(...l.map(b => b[0] + b[2])) + m - x, Math.max(...l.map(b => b[1] + b[3])) + m - y);
    }
    paint(gr) {
        if (!this.msg) return;
        HS.shadow(gr, this.x, this.y, this.w, this.h, S(12));
        roundRect(gr, this.x, this.y, this.w, this.h, S(12), mix(T.raised, T.wash, 0.3)); HS.rim(gr, this.x, this.y, this.w, this.h, S(12));
        if (this.label && this.hot) roundRect(gr, this.x + this.w - this.bw + S(2), this.y + S(8), this.bw - S(10), this.h - S(16), S(8), RGBA(255, 255, 255, 26));
        text(gr, this.msg.text, TYPE.body(), T.text, this.x + S(18), this.y, this.w - this.bw - S(30), this.h);
        if (this.label) text(gr, this.label, TYPE.bodyBold(), this.hot ? T.text : T.accent, this.x + this.w - this.bw + S(2), this.y, this.bw - S(10), this.h, DT.C);
    }
    onButton(x) { return !!this.label && x >= this.x + this.w - this.bw; }
    move(x) { const h = this.onButton(x); window.SetCursor(h ? 32649 : 32512); if (h !== this.hot) { this.hot = h; this.repaint(); } }
    leave() { this.hot = false; this.repaint(); }
    up(x, y) { if (!this.hit(x, y) || !this.onButton(x)) return; const f = this.msg.act; if (!f) { HS.undoStep(!!this.msg.redo); return; } clearTimeout(this.timer); this.timer = 0; this.slide(0); f(); }
}
