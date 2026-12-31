'use strict';
// Thong tin day du cua bai dang phat, hoac cua bai vua bam vao de xem.
const SPEC_GROUPS = [
    ['Track', [
        ['Title', '%title%'], ['Artist', '[%artist%]'], ['Album', '[%album%]'], ['Album artist', '[%album artist%]'],
        ['Release date', '[%date%]'], ['Genre', '[%genre%]'], ['Composer', '[%composer%]'],
        ['Track', '[%tracknumber%][ / %totaltracks%]'], ['Disc', '[%discnumber%][ / %totaldiscs%]'], ['Comment', '[%comment%]']
    ]],
    ['Audio', [
        ['Format', '$if(' + YT_TF + ',YouTube,%codec%[  %codec_profile%])'], ['Encoding', '[%__encoding%]'], ['Sample rate', '[%samplerate% Hz]'],
        ['Bit depth', '[%__bitspersample% bit]'], ['Bitrate', '[%bitrate% kbps]'], ['Channels', '[%channels%]'], ['Duration', '[%length%]'],
        ['Dynamic range', ''], ['Album DR', '[%album dynamic range%]'],
        ['Track gain', '[%replaygain_track_gain%]'], ['Album gain', '[%replaygain_album_gain%]'], ['Peak', '[%replaygain_track_peak%]'], ['Encoder', '[%__tool%]']
    ]],
    ['File', [
        ['File name', '$if(' + YT_TF + ',,%filename_ext%)'], ['Folder', '$if(' + YT_TF + ',,$directory_path(%path%))'], ['Size', '[%filesize_natural%]'], ['Modified', '[%last_modified%]']
    ]]
].map(g => [g[0], g[1].map(r => [r[0], r[1] && fb.TitleFormat(r[1])])]);
const HAS_DR = typeof DR !== 'undefined';
function drText(h) {
    const r = HAS_DR && !HS.yt.is(h) ? DR.get(h) : null; if (!r) return '';
    return r.busy ? 'Measuring…' : r.error ? r.error : 'DR' + r.value + (r.own ? ' (measured)' : '');
}

/** Cac the con lai trong file (ngoai nhung the da co o tren), de xem duoc het metadata. */
const SPEC_KNOWN = /^(title|artist|album|album artist|date|genre|composer|tracknumber|totaltracks|discnumber|totaldiscs|comment|(album )?dynamic range|replaygain_.*)$/i;
function extraTags(h) {
    const out = [];
    try {
        const f = h.GetFileInfo && h.GetFileInfo(); if (!f) return out;
        for (let i = 0; i < f.MetaCount && out.length < 40; i++) {
            const name = f.MetaName(i); if (SPEC_KNOWN.test(name)) continue;
            const v = []; for (let k = 0; k < f.MetaValueCount(i); k++) v.push(f.MetaValue(i, k));
            const s = v.join(', ').replace(/\s+/g, ' ').trim(); if (!s) continue;
            const label = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
            out.push(/lyric/i.test(name) ? { label: 'Lyrics', value: 'Embedded in file' } : { label, value: s });
        }
    } catch (e) { console.log('HS specs: ' + e); }
    return out;
}

/** Bang thong tin day du. peek: bai dang xem (khac bai dang phat); khong co thi la bai dang phat. */
class Specs extends Component {
    constructor(onBack) {
        super(); this.onBack = onBack || function () { }; this.peek = null;
        this.scroll = new Scroller(this); this.rows = []; this.hot = -1; this.copied = -1; this.copyTimer = 0; this.key = '';
        this.head = { title: '', artist: '' }; this.cover = null; this.coverKey = ''; this.wash = 0; this.overBack = false; this.ticket = 0;
    }
    rescale(f) { super.rescale(f); this.coverKey = ''; this.loadCover(this.source()); }
    source() { return this.peek || (fb.IsPlaying ? fb.GetNowPlaying() : fb.GetFocusItem()); }
    setPeek(h) { this.peek = h; if (HAS_DR) DR.ask(h); this.build(); }
    get backLabel() { return this.peek && fb.IsPlaying ? 'Back to now playing' : 'Back'; }
    build(force) {
        const h = this.source(), key = h ? h.RawPath + '|' + h.SubSong : '';
        const rows = [];
        if (h) {
            SPEC_GROUPS.forEach(g => {
                const items = [];
                g[1].forEach(r => { const v = r[1] ? r[1].EvalWithMetadb(h).trim() : drText(h); if (v && v !== '?') items.push({ label: r[0], value: v }); });
                if (items.length) { rows.push({ head: g[0] }); items.forEach(i => rows.push(i)); }
            });
            const more = extraTags(h); if (more.length) { rows.push({ head: 'Other tags' }); more.forEach(i => rows.push(i)); }
        }
        const sig = key + JSON.stringify(rows);
        if (sig === this.sig && !force) return;
        this.sig = sig; this.rows = rows; this.hot = -1; this.copied = -1;
        this.head = h ? { title: TF.title.EvalWithMetadb(h), artist: TF.artist.EvalWithMetadb(h) } : { title: '', artist: '' };
        if (key !== this.key) { this.key = key; this.scroll.to(0, true); }
        this.layout(); this.loadCover(h); this.repaint();
    }
    loadCover(h) {
        const size = S(72); if (!h || (this.coverKey === this.key && this.cover)) return;
        const ticket = ++this.ticket, key = this.key;
        const done = img => {
            if (ticket !== this.ticket) return;
            this.coverKey = key; this.cover = null; this.wash = img ? HS.coloursFromImage(img).wash : 0;
            if (img) try { this.cover = HS.coverBitmap(img, size, S(6)); } catch (e) { console.log('HS specs: ' + e); }
            this.repaint();
        };
        HS.art(h, 0).then(done);
    }
    layout() {
        const pad = S(16); let y = S(4);
        this.headH = HS.TOP + S(72) + S(20);
        this.art = { x: this.x + pad, y: this.y + HS.TOP, w: S(72), h: S(72) };
        this.back = { x: this.x + S(8), y: this.y + S(2), w: S(152), h: S(32) };
        this.rows.forEach((r, i) => { if (r.head && i) y += S(12); r.y = y; r.h = r.head ? S(30) : S(26); y += r.h; });
        this.labelW = Math.min(S(112), Math.round(this.w * 0.36));
        this.pad = pad;
        const top = this.y + this.headH, h = Math.max(1, this.h - this.headH);
        this.scroll.set(y + S(12), h, { x: this.x + this.w - S(12), y: top, w: S(12), h });
    }
    paint(gr) {
        const x = this.x + this.pad, right = this.x + this.w - this.pad, top = this.y + this.headH, bottom = this.y + this.h;
        if (!HS.bg.put(gr, this.x, this.y, this.w, this.h)) gr.FillGradRect(this.x, this.y - 1, this.w, this.h + 1, 90, !this.wash ? T.wash : HS.frame.on ? mix(this.wash, RGB(9, 9, 11), 0.42) : this.wash, T.base, 1);
        const b = this.back;
        if (this.overBack) roundRect(gr, b.x, b.y, b.w, b.h, Math.floor(b.h / 2), RGBA(255, 255, 255, 24));
        icon(gr, ICON.back, 12, this.overBack ? T.text : T.sub, b.x + S(4), b.y, S(28), b.h);
        text(gr, this.backLabel, TYPE.small(), this.overBack ? T.text : T.sub, b.x + S(34), b.y, b.w - S(40), b.h);
        if (!this.rows.length) { text(gr, 'No track selected', TYPE.body(), T.sub, this.x, this.y, this.w, this.h, DT.C); return; }
        const cs = S(72), cy = this.y + HS.TOP, tx = x + cs + S(16);
        if (this.cover) gr.DrawImage(this.cover, x, cy, cs, cs, 0, 0, this.cover.Width, this.cover.Height); else HS.drawNoCover(gr, x, cy, cs, S(6));
        text(gr, this.head.title, TYPE.section(), T.text, tx, cy + S(12), right - tx, S(24));
        text(gr, this.head.artist, TYPE.body(), T.sub, tx, cy + S(38), right - tx, S(20));
        const clip = !!gr.PushClip; if (clip) gr.PushClip(this.x, top, this.w, bottom - top);
        this.rows.forEach((r, i) => {
            const y = top + r.y - this.scroll.offset;
            if (y + r.h < top || y > bottom || (!clip && y < top)) return;
            if (r.head) { text(gr, r.head, TYPE.bodyBold(), T.text, x, y, right - x, r.h); return; }
            if (i === this.hot) roundRect(gr, x - S(8), y, right - x + S(12), r.h, S(6), RGBA(255, 255, 255, 18));
            text(gr, r.label, TYPE.small(), T.sub, x, y, this.labelW - S(8), r.h);
            const done = i === this.copied;
            text(gr, done ? 'Copied' : r.value, TYPE.small(), done ? T.accent : r.label === 'Bit depth' && parseInt(r.value, 10) >= 24 ? T.gold : T.text, x + this.labelW, y, right - x - this.labelW, r.h);
        });
        if (clip) gr.PopClip();
        if (this.scroll.offset < this.scroll.max && this.h > S(200)) { const e = S(22); if (!HS.bg.fade(gr, this.x, bottom - e, this.w, e)) gr.FillGradRect(this.x, bottom - e, this.w, e, 90, withAlpha(T.base, 0), T.base, 1); }      // chu chui dan vao dai thong so, khong bi cat ngang
        this.scroll.paint(gr);
    }
    /** Bia nho o dau khung: bam de xem lon. */
    onArt(x, y) { return !!this.cover && this.rows.length > 0 && inBox(this.art, x, y); }
    grab(x, y) { return !inBox(this.back, x, y) && !this.onArt(x, y); }
    at(x, y) {
        if (y < this.y + this.headH) return -1;
        const yy = y - this.y - this.headH + this.scroll.offset;
        return this.rows.findIndex(r => !r.head && yy >= r.y && yy < r.y + r.h);
    }
    move(x, y) {
        if (this.onUse) this.onUse();
        const on = this.scroll.move(x, y), i = on ? -1 : this.at(x, y), back = inBox(this.back, x, y);
        window.SetCursor(i >= 0 || back || this.onArt(x, y) ? 32649 : 32512);
        if (back !== this.overBack) { this.overBack = back; this.repaint(); }
        if (i !== this.hot) {
            this.hot = i; this.repaint();
            const r = this.rows[i];
            this.tip(r && TYPE.small && r.value.length > 26 ? r.value : '');
        }
    }
    tip(t) {
        if (!this.tt) this.tt = window.Tooltip;
        if (t) { this.tt.SetMaxWidth(S(420)); this.tt.Text = t; this.tt.Activate(); } else this.tt.Deactivate();
    }
    leave() { this.scroll.move(-1, -1); if (this.hot !== -1 || this.overBack) { this.hot = -1; this.overBack = false; this.repaint(); } this.tip(''); }
    down(x, y) { this.scroll.down(x, y); }
    up(x, y) {
        if (this.scroll.up()) return;
        if (inBox(this.back, x, y)) { this.overBack = false; this.onBack(); return; }
        if (this.onArt(x, y)) { HS.viewCover(this.source()); return; }
        const i = this.at(x, y); if (i < 0) return;
        if (!HS.copyText(this.rows[i].value)) return;
        this.copied = i; this.repaint();
        clearTimeout(this.copyTimer); this.copyTimer = setTimeout(() => { this.copied = -1; this.repaint(); }, 1100);
    }
    wheel(step) { if (this.onUse) this.onUse(); this.scroll.by(-step * S(50)); }
    rightUp(x, y) {
        const h = this.source(); if (!h) return;
        const v = this.at(x, y) < 0 ? '' : this.rows[this.at(x, y)].value;
        HS.popup(x, y, [{ t: 'Copy value', off: !v, f: () => HS.copyText(v) }, '-',
            { t: 'Properties', f: () => fb.RunContextCommandWithMetadb('Properties', h) }, { t: 'Open containing folder', f: () => fb.RunContextCommandWithMetadb('Open containing folder', h) }]);
    }
    event(name) {
        if (name === 'track' || name === 'metadb' || name === 'state') this.build();
        else if (name === 'cover') { this.coverKey = ''; this.build(true); }
        else if (name === 'now') { if (!this.peek) this.coverKey = ''; this.build(true); }
        else if ((name === 'focus_item' || name === 'playlist_switch') && !fb.IsPlaying && !this.peek) this.build();
    }
}

/** Dong thong so gon duoi bia: luon thay; bam de mo / dong bang day du. */
class SpecStrip extends Component {
    constructor(onToggle) {
        super(); this.onToggle = onToggle; this.open = false; this.peek = null; this.over = false; this.items = [];
        this.tf = ['$if(' + YT_TF + ',YouTube,%codec%)', '[%__bitspersample% bit]', '[$div(%samplerate%,1000).$div($mod(%samplerate%,1000),100) kHz]', '[%bitrate% kbps]'].map(f => fb.TitleFormat(f));
    }
    setPeek(h) { this.peek = h; this.build(); }
    build() {
        const h = this.peek || HS.now.handle;
        this.items = h ? this.tf.map(f => f.EvalWithMetadb(h).replace('.0 kHz', ' kHz')).filter(v => v && v.indexOf('?') < 0) : [];
        const r = h && HAS_DR ? DR.get(h) : null; if (r && !r.error) this.items.splice(1, 0, r.busy ? 'Measuring DR' : 'DR ' + r.value);
        this.hires = h ? HS.quality(TF.quality.EvalWithMetadb(h)).hires : '';
        this.repaint();
    }
    paint(gr) {
        if (!HS.bg.put(gr, this.x, this.y, this.w, this.h)) gr.FillSolidRect(this.x, this.y, this.w, this.h, T.base);
        if (!this.items.length) return;
        const pad = S(16), bh = S(24), y = this.y + Math.round((this.h - bh) / 2) - S(4), iconX = this.x + this.w - pad - S(24);
        let x = this.x + pad;
        this.items.forEach((v, i) => {
            const w = gr.CalcTextWidth(v, TYPE.small()) + S(14);
            if (x + w > iconX - S(6)) return;
            const gold = this.hires && / bit$/.test(v);
            roundRect(gr, x, y, w, bh, S(6), gold ? withAlpha(T.gold, 40) : i ? RGBA(255, 255, 255, 20) : withAlpha(T.accent, 48));
            text(gr, v, TYPE.small(), gold ? T.gold : i ? ctDim(mix(HS.bg.on ? HS.bg.top : T.base, RGB(255, 255, 255), 0.08)) : T.accent, x, y, w, bh, DT.C);
            x += w + S(6);
        });
        icon(gr, this.open ? ICON.clear : ICON.info, 15, this.over || this.open ? T.text : T.sub, iconX, y, S(24), bh);
    }
    move() { if (!this.items.length) return; window.SetCursor(32649); if (!this.over) { this.over = true; this.repaint(); if (!this.tt) this.tt = window.Tooltip; this.tt.Text = this.open ? 'Close track info' : 'Show track info'; this.tt.Activate(); } }
    leave() { this.over = false; if (this.tt) this.tt.Deactivate(); this.repaint(); }
    up(x, y) { if (this.items.length && this.hit(x, y)) { this.open = !this.open; if (this.tt) this.tt.Deactivate(); this.onToggle(this.open); } }
    event(name) { if (name === 'track' || name === 'now' || name === 'metadb') this.build(); }
}
