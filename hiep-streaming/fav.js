'use strict';
/**
 * Bai yeu thich = mot playlist thuong cua foobar2000, ten "Favorites". Nhan ra no bang GUID (ghi trong favorites.json) nen doi ten van dung.
 * Khong ghi gi vao file nhac.
 */
HS.fav = {
    NAME: 'Favorites', FILE: (fb.ProfilePath || '') + 'hiep-streaming\\favorites.json', id: null, at: -2, set: null,
    /** Chi so playlist yeu thich, -1 neu chua co. */
    get pl() {
        if (this.at !== -2) return this.at;
        if (this.id === null) { this.id = HS.store.load(this.FILE).id || ''; }
        let i = -1; if (this.id) try { i = plman.FindByGUID(this.id); } catch (e) { }
        if (!(i >= 0)) { i = -1; for (let k = 0; k < plman.PlaylistCount && i < 0; k++) if (plman.GetPlaylistName(k) === this.NAME) i = k; }
        return (this.at = i);
    },
    key(h) { return h.RawPath + '|' + h.SubSong; },
    items() { const p = this.pl; return p >= 0 && p < plman.PlaylistCount ? plman.GetPlaylistItems(p) : null; },
    keys() { if (!this.set) { const s = this.set = new Set(), l = this.items(); if (l) for (let i = 0; i < l.Count; i++) s.add(this.key(l[i])); } return this.set; },
    has(h) { return !!h && this.keys().has(this.key(h)); },
    hasAll(l) { const s = this.keys(); if (!s.size || !l.Count) return false; for (let i = 0; i < l.Count; i++) if (!s.has(this.key(l[i]))) return false; return true; },
    /** Danh sach playlist hoac noi dung no vua doi. Tra ve true neu can ve lai. */
    event(name, a) { if (name === 'playlists') { this.at = -2; this.set = null; return true; } if (name === 'playlist_items' && a === this.pl) { this.set = null; return true; } return false; },
    create() { const p = plman.CreatePlaylist(0, this.NAME); this.id = HS.plId(p); this.at = p; HS.store.save(this.FILE, { id: this.id }); window.NotifyOthers('hs_fav', this.id); return p; },
    /** Lan dau dung: tao san playlist rong. Nguoi dung xoa no di thi khong tu tao lai (da co favorites.json). */
    ensure() { try { if (this.pl < 0 && !utils.FileExists(this.FILE)) this.create(); } catch (e) { console.log('HS favorites: ' + e); } },
    add(l) {
        const s = new Set(this.keys()), out = fb.CreateHandleList(); for (let i = 0; i < l.Count; i++) { const h = l[i], k = this.key(h); if (!s.has(k)) { s.add(k); out.Add(h); } } if (!out.Count) return;
        let p = this.pl; const fresh = p < 0;
        if (fresh) p = this.create();
        else if (!HS.canAdd(p)) { HS.say('This playlist is locked'); return; } else plman.UndoBackup(p);
        plman.InsertPlaylistItems(p, plman.PlaylistItemCount(p), out, false); this.set = null; const name = plman.GetPlaylistName(p), text = 'Added ' + (out.Count > 1 ? HS.tracks(out.Count) : 'to') + (out.Count > 1 ? ' to' : '') + ' “' + name + '”';
        if (fresh) HS.note({ k: 'create', id: this.id }, text); else HS.noteItems(p, text);
    },
    remove(l) {
        const p = this.pl, all = this.items(), gone = new Set(), at = []; if (!all) return; for (let i = 0; i < l.Count; i++) gone.add(this.key(l[i]));
        for (let i = 0; i < all.Count; i++) if (gone.has(this.key(all[i]))) at.push(i); if (!at.length) return;
        if ((plman.GetPlaylistLockedActions(p) || []).indexOf('RemoveItems') >= 0) { HS.say('This playlist is locked'); return; }
        plman.UndoBackup(p); plman.ClearPlaylistSelection(p); plman.SetPlaylistSelection(p, at, true); plman.RemovePlaylistSelection(p, false); this.set = null;
        HS.noteItems(p, 'Removed ' + (at.length > 1 ? HS.tracks(at.length) + ' ' : '') + 'from “' + plman.GetPlaylistName(p) + '”');
    },
    /** l: danh sach bai. Da co het thi bo ra, chua thi them phan con thieu. */
    toggle(l) { if (this.hasAll(l)) this.remove(l); else this.add(l); window.Repaint(); },
    /** Bam vao trai tim. redraw: ve lai rieng trai tim do; vua thich thi no nay len mot nhip, bo thich thi khong. */
    flip(h, redraw) {
        if (!h) return; const was = this.has(h); this.toggle(HS.oneItem(h)); if (was || !redraw || !this.has(h)) return; const P = this.pop = { key: this.key(h), s: 0.8 };
        HS.tween('favpop', HS.PACE.list, e => { if (this.pop !== P) return false; P.s = e < 0.5 ? 0.8 + 0.64 * e : 1.24 - 0.24 * e; if (e === 1) this.pop = null; redraw(); });
    },
    pop: null, grow(h) { const P = this.pop; return P && P.key === this.key(h) ? P.s : 0; },
    menu(l) { const on = this.hasAll(l); return { t: on ? 'Remove from Favorites' : 'Add to Favorites', f: () => this.toggle(l) }; }
};
