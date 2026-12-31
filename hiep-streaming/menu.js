'use strict';
/**
 * Menu chuot phai tu ve: chu to bang phan con lai cua giao dien (menu cua Windows khong doi duoc co chu).
 * Muc: { t: nhan, f: ham, off: mo di, on: co dau chon, sub: [muc], hint: chu phu, note: chi de doc, danger: mau do, dot: cham mau, ic: icon dau dong,
 *   sw: cong tac tat/bat, step: { v: gia tri, wide: moi gia tri co the co, less, more: ham hoac false, ask: bam vao dong thi hoi gia tri } } hoac '-' (vach ngan).
 * HS.popup(x, y, muc, done): done chay khi menu dong, truoc f.
 * Menu dang cay (show co make, ham tra ve danh sach muc): muc con mo ngay duoi dong vua bam, chon mot tuy chon thi menu van mo va danh sach duoc doc lai. Muc keep, hoac nam trong nhom co dau chon, la tuy chon; con lai la lenh, bam thi dong.
 */
const MN = HS.sized({ CHECK: '\uE73E', MORE: '\uE76C', BACK: '\uE76B', RED: RGB(255, 128, 118), GLASS: 212,
    IC: { text: '\uE8E9', font: '\uE8D2', back: '\uE91B', frames: '\uE81E', full: '\uE740', sound: '\uE7F5', rate: '\uEC4A', keys: '\uE765', dr: '\uE9D9', cover: '\uE8B9', menu: '\uE700', prefs: '\uE713', sleep: '\uE708', web: '\uE774' } }, () => ({ ROW: S(38), SEP: S(11), PAD: S(6), MIN: S(210), MAX: S(380), R: S(12), DEEP: S(16), WIDE: S(316), BTN: S(28) }));
const mnTidy = a => a.filter(Boolean).filter((it, i, l) => it !== '-' || (i > 0 && i < l.length - 1 && l[i - 1] !== '-'));

class PopupMenu extends Component {
    constructor() {
        super(); this.stack = []; this.done = null; this.box = null; this.off = 0; this.hot = -1; this.downAt = -1; this.part = 0; this.downPart = 0;
        this.mGr = GX.CreateImage(1, 1).GetGraphics(); this.shot = this.glass = null; this.glassAt = '';
    }
    get open() { return this.stack.length > 0; }
    get rows() { return this.stack.length ? this.stack[this.stack.length - 1].rows : []; }
    show(x, y, items, done, up, make) {
        this.close(); this.make = make || null; this.spread = new Set();
        this.at = { x, y, up: !!up }; this.done = done || null; this.back = HS.host.focused === this ? null : HS.host.focused;
        this.shoot();
        this.setBounds(0, 0, window.Width, window.Height);
        this.push(null, items);
        const H = HS.host; if (H.hot && H.hot !== this) { H.hot.leave(); H.hot = null; }
        setFocusTo(this); window.SetCursor(32512);
        window.NotifyOthers('hs_menu', true);
    }
    // ---------- Nen kinh ----------
    /** Chup khung phia sau (khong co menu) mot lan; moi hop ve sau deu cat tu anh nay. */
    shoot() { const w = this.w, h = this.h; this.w = this.h = 0; this.glass = null; this.glassAt = ''; this.shot = HS.frost.take(); this.w = w; this.h = h; }
    /** Tam kinh cho hop hien tai; chi tao lai khi hop doi cho, doi co. Khong chup duoc thi null: ve nen dac. */
    pane() {
        const b = this.box, k = b && this.shot ? [b.x, b.y, b.w, b.h].join() : ''; if (k === this.glassAt) return;
        this.glassAt = k; this.glass = k ? HS.frost.card(this.shot, b.x, b.y, b.w, b.h, MN.R, T.raised, MN.GLASS) : null;
    }
    push(title, items) {
        if (title !== null) HS.menuShut = HS.clock();      // nhay dup vao muc co menu con: bo cu bam thu hai
        const rows = title === null ? [] : [{ back: true, t: title }, '-'];
        this.items = items; this.stack.push({ rows: this.make ? this.flat(items) : rows.concat(mnTidy(items)) }); this.off = 0; this.hot = -1; this.place(); window.Repaint();
    }
    // ---------- Dang cay ----------
    /** Trai cac muc dang mo thanh mot danh sach phang; deep: cap, id: duong dan nhan, keep: chon xong van mo menu. */
    flat(items, deep, path) {
        const out = [], l = mnTidy(items), group = l.some(r => r !== '-' && r.on !== undefined); deep = deep || 0;
        l.forEach(r => {
            if (r === '-') { if (!deep) out.push(r); return; } const id = (path || '') + '/' + r.t;
            out.push(Object.assign({}, r, { deep, id, keep: !!r.keep || (group && !!deep) || r.on !== undefined || r.sw !== undefined || !!r.step, wide: !!r.sub && this.spread.has(id) })); if (r.sub && this.spread.has(id)) out.push(...this.flat(r.sub, deep + 1, id));
        });
        return out;
    }
    /** Doc lai cac muc (dau chon, chu phu co the vua doi), giu cho dang cuon va dong dang chon. */
    fresh(again) {
        if (!this.make || !this.open) return; if (again) this.items = this.make(); const at = this.rows[this.hot], id = at && at.id;
        this.stack[0].rows = this.flat(this.items); this.hot = id ? this.rows.findIndex(r => r.id === id) : -1; this.place(); this.off = Math.min(this.off, this.max); this.repaint();
    }
    toggle(i) {
        const r = this.rows[i], b = this.box; HS.menuShut = HS.clock(); if (!this.spread.delete(r.id)) this.spread.add(r.id); this.hot = i; this.fresh(false); if (!this.spread.has(r.id)) return;
        let e = i + 1; while (e < this.rows.length && this.rows[e] !== '-' && this.rows[e].deep > r.deep) e++;      // cuon cho thay cac muc con, nhung dong vua bam khong duoc troi mat
        const end = this.tops[e - 1] + MN.ROW + MN.PAD - this.box.h; this.off = Math.min(this.max, Math.max(this.off, Math.min(end, this.tops[i] - MN.PAD))); this.repaint();
    }
    event(name) {
        if (name === 'playlist_items' && HS.editSeen) HS.editSeen(); if (!this.open) return; if (name === 'fps' || name === 'output' || name === 'sleep') this.fresh(true);
        else if (name === 'frame') { this.shoot(); this.pane(); } else if (name === 'now') { this.glassAt = ''; this.pane(); }      // doi khung thi chup lai; doi bai thi chi pha lai mau
    }
    pop() { if (this.stack.length > 1) { HS.menuShut = HS.clock(); this.stack.pop(); this.off = 0; this.hot = -1; this.place(); window.Repaint(); } }
    place() {
        const f = TYPE.body(), g = this.mGr, m = S(8), rows = this.rows; let w = this.box ? this.box.w : MN.MIN, h = 2 * MN.PAD;
        this.tick = rows.some(r => r !== '-' && (r.on !== undefined || r.ic)); if (this.make) w = Math.max(w, MN.WIDE);
        this.tops = rows.map(r => {
            const t = h; h += r === '-' ? MN.SEP : MN.ROW;
            if (r !== '-') w = Math.max(w, Math.ceil(g.CalcTextWidth(r.t, f, true)) + S(42) + (r.deep || 0) * MN.DEEP + (this.tick || r.back ? S(26) : 0) + (r.sub ? S(28) : 0) + (r.sw !== undefined ? S(42) : 0) + (r.step ? this.stepW(r) + S(16) : 0) + (r.dot ? S(26) : 0) + (r.hint ? Math.ceil(g.CalcTextWidth(r.hint, TYPE.small(), true)) + S(24) : 0));
            return t;
        });
        this.sc = HS.scale; this.full = h; w = Math.min(w, MN.MAX, this.w - 2 * m); h = Math.min(h, this.h - 2 * m);
        const a = this.at, old = this.make && this.box; let x = a.x, y = a.up ? a.y - h : a.y; if (old) { y = old.y; h = Math.min(h, this.h - m - y); }      // cay: mep tren dung yen
        if (x + w > this.w - m) x = Math.max(m, a.x - w); if (x + w > this.w - m) x = this.w - m - w;
        if (y + h > this.h - m) y = this.h - m - h;
        this.box = { x: Math.round(Math.max(m, x)), y: Math.round(Math.max(m, y)), w: Math.round(w), h: Math.round(h) };
        this.max = Math.max(0, this.full - this.box.h); this.pane();
    }
    /** Be ngang cum nut - gia tri +; giu theo gia tri dai nhat de nut khong chay khi doi. */
    stepW(r) { return 2 * MN.BTN + S(8) + Math.max.apply(null, r.step.wide.map(q => Math.ceil(this.mGr.CalcTextWidth(q, TYPE.smallBold(), true)))); }
    /** Con tro dang o nut nao cua hang i: -1, 1, hay 0. */
    partAt(i, x) { const r = this.rows[i]; if (!r || !r.step) return 0; const e = this.box.x + this.box.w - S(12), a = e - this.stepW(r), m = S(4); return x >= a - m && x < a + MN.BTN + m ? -1 : x >= e - MN.BTN - m && x < e + m ? 1 : 0; }
    layout() { if (this.open && this.stack.length && this.box && this.w > 0) this.place(); }
    /** Giao dien vua doi ty le: menu dang cay giu mo, dat lai cho moi; menu chuot phai thi dong. */
    refit() {
        if (!this.open) return; if (!this.make) { this.close(); return; } const d = this.box ? (this.box.y - this.at.y) * HS.scale / (this.sc || HS.scale) : 0, p = HS.menuWhere && HS.menuWhere(); if (p) { this.at.x = p.x; this.at.y = p.y; }
        const k = this.full ? this.off / this.full : 0; this.box = { w: MN.MIN, y: Math.round(this.at.y + d) }; this.shoot(); this.w = window.Width; this.h = window.Height; this.place(); this.off = Math.round(Math.min(this.max, k * this.full)); this.repaint();
    }
    /** Dong menu. Tra ve true neu dang mo. */
    close() {
        if (!this.open) return false;
        HS.menuShut = HS.clock();
        HS.keys.stop(); HS.keys.msg = ''; const d = this.done; this.stack = []; this.done = null; this.box = null; this.shot = this.glass = null; this.glassAt = ''; this.downAt = this.hot = -1;
        this.x = this.y = this.w = this.h = 0;
        if (HS.host.focused === this) { HS.host.focused = null; if (this.back) setFocusTo(this.back); }
        this.back = null; window.Repaint(); window.NotifyOthers('hs_menu', false);
        if (d) d();
        return true;
    }
    rowAt(x, y) {
        const b = this.box; if (!b || !inBox(b, x, y)) return -1;
        const v = y - b.y + this.off;
        for (let i = 0; i < this.rows.length; i++) { const r = this.rows[i]; if (r !== '-' && v >= this.tops[i] && v < this.tops[i] + MN.ROW) return i; }
        return -1;
    }
    usable(i) { const r = this.rows[i]; return !!r && r !== '-' && !r.off && !r.note; }
    run(i, part) {
        if (!this.usable(i)) return;
        const r = this.rows[i];
        if (r.step) { const g = part < 0 ? r.step.less : part > 0 ? r.step.more : null; if (g) { g(); this.fresh(true); } else if (!part && r.step.ask) { this.close(); setTimeout(r.step.ask, 0); } else this.repaint(); return; }
        if (r.back) this.pop(); else if (r.sub) { if (this.make) this.toggle(i); else this.push(r.t, r.sub); }
        else if (this.make && r.keep) { if (r.f) r.f(); this.fresh(true); }
        else { this.close(); if (r.f) r.f(); }
    }
    move(x, y) { const i = this.rowAt(x, y), p = i < 0 ? 0 : this.partAt(i, x); if (i !== this.hot || p !== this.part) { this.hot = i; this.part = p; this.repaint(); } }
    leave() { if (this.hot >= 0) { this.hot = -1; this.repaint(); } }
    down(x, y) { this.downAt = this.rowAt(x, y); this.downPart = this.downAt < 0 ? 0 : this.partAt(this.downAt, x); if (this.downAt >= 0) this.repaint(); if (this.box && !inBox(this.box, x, y)) this.close(); }
    up(x, y) { const i = this.rowAt(x, y), was = this.downAt; this.downAt = -1; const p = i < 0 ? 0 : this.partAt(i, x); if (i >= 0 && i === was) this.run(i, p === this.downPart ? p : 0); else this.repaint(); }
    dbl(x, y) { this.down(x, y); }
    rightUp(x, y, mask) {
        if (this.box && inBox(this.box, x, y)) { this.run(this.rowAt(x, y)); return; }
        this.close(); const c = HS.host.at(x, y); if (c) { setFocusTo(c); c.rightUp(x, y, mask); }     // chuot phai cho khac: mo menu o do
    }
    wheel(step) { const o = Math.min(this.max, Math.max(0, this.off - step * MN.ROW)); if (o !== this.off) { this.off = o; this.hot = -1; this.repaint(); } }
    keyDown(vk) {
        if (HS.keys.wait) { HS.keys.take(vk); this.fresh(true); return; }      // dang doi phim tat
        const n = this.rows.length;
        if (vk === 0x1B) { if (this.stack.length > 1) this.pop(); else this.close(); return; }
        if (vk === 0x0D || vk === 0x20) { this.run(this.hot); return; }
        const st = this.rows[this.hot] && this.rows[this.hot].step; if (st && (vk === 0x25 || vk === 0x27)) { this.run(this.hot, vk === 0x25 ? -1 : 1); return; }
        if (this.make && (vk === 0x25 || vk === 0x08)) {                 // thu muc dang mo, hoac lui ve muc cha
            let i = this.hot; const r = this.rows[i]; if (!r || r === '-') return; if (!r.wide && r.deep) while (i > 0 && !(this.rows[i].deep < r.deep)) i--;
            if (this.rows[i].wide) this.toggle(i); return;
        }
        if (vk === 0x25 || vk === 0x08) { this.pop(); return; }
        if (vk === 0x27) { if (this.usable(this.hot) && this.rows[this.hot].sub && !this.rows[this.hot].wide) this.run(this.hot); return; }
        const d = vk === 0x28 ? 1 : vk === 0x26 ? -1 : 0; if (!d || !n) return;
        let i = this.hot < 0 && d < 0 ? 0 : this.hot;
        for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (this.usable(i)) break; }
        this.hot = i; this.off = Math.min(this.max, Math.max(this.tops[i] + MN.ROW + MN.PAD - this.box.h, Math.min(this.off, this.tops[i] - MN.PAD))); this.repaint();
    }
    focus(on) { if (!on) this.close(); }
    paint(gr) {
        const b = this.box; if (!b) return;
        const o = Math.max(1, S(1)), bg = mix(T.raised, T.wash, 0.3), f = TYPE.body(), end = b.y + b.h, white = v => RGBA(255, 255, 255, v), faint = mix(T.sub, T.text, 0.35);
        HS.shadow(gr, b.x, b.y, b.w, b.h, MN.R);
        if (this.glass) gr.DrawImage(this.glass, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); else roundRect(gr, b.x, b.y, b.w, b.h, MN.R, bg);
        HS.rim(gr, b.x, b.y, b.w, b.h, MN.R);
        gr.PushClip(b.x, b.y + S(2), b.w, b.h - S(4));                  // dong o mep hien mot nua: thay ngay la con cuon duoc
        for (let i = 0; i < this.rows.length; i++) {
            const r = this.rows[i], y = b.y + this.tops[i] - this.off, h = r === '-' ? MN.SEP : MN.ROW;
            if (y + h <= b.y || y >= end) continue;
            if (r === '-') { gr.FillSolidRect(b.x + S(14), y + Math.floor(h / 2), b.w - S(28), o, white(26)); continue; }
            if (r.deep) gr.FillSolidRect(b.x + S(6), y, b.w - S(12), h, RGBA(0, 0, 0, 34 * Math.min(2, r.deep)));      // muc con nam tren nen tram hon
            if (i === this.hot && this.usable(i) && (!r.step || (r.step.ask && !this.part))) roundRect(gr, b.x + MN.PAD, y, b.w - 2 * MN.PAD, h, S(8), white(i === this.downAt ? 18 : 30));
            const c = r.off ? mix(bg, T.text, 0.35) : r.danger ? MN.RED : T.text; let x = b.x + S(18) + (r.deep || 0) * MN.DEEP, right = b.x + b.w - S(18);
            if (r.back) { icon(gr, MN.BACK, 11, faint, x - S(4), y, S(20), h); x += S(26); }
            else if (this.tick) { if (r.ic) icon(gr, r.ic, 15, r.wide ? T.accent : faint, x - S(4), y, S(20), h); else if (r.on) icon(gr, MN.CHECK, 14, T.accent, x - S(4), y, S(20), h); x += r.ic ? S(28) : S(26); }
            if (r.sw !== undefined) {
                const w = S(34), k = S(18), d = S(12), sx = right - w + S(4), sy = y + ((h - k) >> 1); HS.drawSwitch(gr, sx, sy, w, k, d, r.sw); right = sx - S(10);
            }
            if (r.step) {
                const w = this.stepW(r), n = MN.BTN, e = right + S(6), a = e - w, cy = y + ((h - n) >> 1), hot = i === this.hot ? this.part : 0;
                roundRect(gr, a, cy, w, n, n >> 1, white(20));
                [[-1, a, ICON.minus, r.step.less], [1, e - n, ICON.add, r.step.more]].forEach(q => { if (q[3] && hot === q[0]) circle(gr, q[1], cy, n, white(i === this.downAt ? 24 : 44)); icon(gr, q[2], 11, q[3] ? T.text : mix(bg, T.text, 0.3), q[1], cy, n, n); });
                text(gr, r.step.v, TYPE.smallBold(), T.text, a + n, y, w - 2 * n, h, DT.C); right = a - S(10);
            }
            if (r.dot) { const d = S(16); circle(gr, x, y + Math.round((h - d) / 2), d, r.dot); x += S(26); }
            if (r.sub) { icon(gr, !this.make ? MN.MORE : r.wide ? ICON.chevronUp : ICON.chevronDown, 11, r.off ? c : r.wide ? T.accent : faint, right - S(12), y, S(14), h); right -= S(28); }
            if (r.hint) text(gr, r.hint, TYPE.small(), faint, x, y, right - x, h, DT.R);
            text(gr, r.t, r.back || r.wide ? TYPE.bodyBold() : f, c, x, y, right - x, h);
        }
        gr.PopClip();
        if (this.max > 0) {                                              // vach cuon
            const t = Math.max(S(24), Math.round(b.h * b.h / this.full)), y = b.y + S(4) + Math.round((b.h - S(8) - t) * this.off / this.max);
            roundRect(gr, b.x + b.w - S(5), y, S(3), t, S(1), white(80));
        }
    }
}

HS.menuBox = null; HS.menuAway = false; HS.menuSent = null; HS.sideW = S(340);
HS.useMenu = function () { HS.menuBox = new PopupMenu(); HS.host.items.push(HS.menuBox); };
/** Thanh phat qua thap de chua menu: HS.menuRemote = true thi nho panel o giua ve ho. */
HS.popup = function (x, y, items, done) {
    if (!HS.menuRemote) { HS.menuBox.show(Math.round(x), Math.round(y), items, done); return; }
    const flat = [], pack = l => mnTidy(l).map(r => { if (r === '-') return r; const o = { t: r.t, off: !!r.off, hint: r.hint, note: r.note, danger: r.danger }; if (r.on !== undefined) o.on = !!r.on; if (r.sub) o.sub = pack(r.sub); else o.id = flat.push(r.f) - 1; return o; });
    const list = pack(items); HS.menuSent = { flat, done, key: ++HS.menuKey };
    window.NotifyOthers('hs_popup', JSON.stringify({ x, items: list, key: HS.menuKey, top: !!HS.menuTop }));
};
HS.menuKey = 0;
/** Tin tu panel khac lien quan toi menu. Tra ve true neu da xu ly. */
HS.menuNotice = function (name, info) {
    if (name === 'hs_menu') { HS.menuAway = !!info; if (!info) HS.menuGone = HS.clock(); if (info && HS.menuBox) { const b = HS.menuBox; if (b.open && !b.remote) b.close(); } return true; }
    if (name === 'hs_closemenu') { if (HS.menuBox) HS.menuBox.close(); return true; }
    if (name === 'hs_menukey') { if (HS.menuBox && HS.menuBox.open) HS.menuBox.keyDown(+info); return true; }
    if (name === 'hs_side') { HS.sideW = +info || HS.sideW; return true; }
    if (name === 'hs_popup') {
        if (!HS.menuHost) return true;
        const j = JSON.parse(info), tell = id => window.NotifyOthers('hs_popup_end', JSON.stringify({ key: j.key, id }));
        const wire = l => l.map(r => { if (r === '-') return r; if (r.sub) r.sub = wire(r.sub); else r.f = () => tell(r.id); return r; });
        // top: khung visualizer nam ngay tren khung nay; con lai la thanh phat o duoi
        if (j.top) HS.menuBox.show(j.x, S(8), wire(j.items), () => tell(-1)); else HS.menuBox.show(Math.max(S(8), j.x - HS.sideW), window.Height, wire(j.items), () => tell(-1), true);
        return true;
    }
    if (name === 'hs_popup_end') {
        const s = HS.menuSent, j = JSON.parse(info); if (!s || s.key !== j.key) return true;
        if (j.id < 0) { if (s.done) s.done(); } else { HS.menuSent = null; if (s.flat[j.id]) s.flat[j.id](); }
        return true;
    }
    return false;
};

// ---------- Lenh cua foobar2000 ----------
/** Menu goc cua foobar2000 (chu nho cua Windows), cho nhung lenh khong co trong menu to. */
HS.nativeMenu = function (x, y, init) {
    const m = window.CreatePopupMenu(), cm = fb.CreateContextMenuManager(); init(cm); cm.BuildMenu(m, 1, -1);
    const id = m.TrackPopupMenu(Math.round(x), Math.round(y)); if (id > 0) cm.ExecuteByID(id - 1);
};
HS.oneItem = function (h) { const l = fb.CreateHandleList(); l.Add(h); return l; };
/** Cac lenh hay dung cho mot danh sach bai. init: nap ngu canh cho menu goc. */
HS.trackMenu = function (x, y, items, init) {
    const native = () => HS.nativeMenu(x, y, init); let web = HS.yt.has && items.Count > 0 && items.Count < 500; for (let i = 0; web && i < items.Count; i++) web = HS.yt.is(items[i]);
    const c = (t, path, danger) => ({ t, danger, f: () => { let ok = false; try { ok = fb.RunContextCommandWithMetadb(path, items, 8); } catch (e) { console.log('HS menu: ' + e); } if (!ok) native(); } });
    const g = (t, dir, l) => ({ t, sub: l.map(n => n === '-' ? n : c(n[1] || n[0], dir + '/' + n[0], n[2])) });
    if (web) return (HS.fav ? [HS.fav.menu(items)] : []).concat([{ t: 'Open on YouTube', off: items.Count > 1, f: () => utils.Run(HS.yt.page(items[0])) }, { t: items.Count > 1 ? 'Copy links' : 'Copy link', f: () => { const l = []; for (let i = 0; i < items.Count; i++) l.push(HS.yt.page(items[i])); HS.copyText(l.join('\r\n')); } }, c('Properties', 'Properties')]);
    return (HS.fav ? [HS.fav.menu(items)] : []).concat([
        c('Properties', 'Properties'), c('Open containing folder', 'Open containing folder'),
        g('Convert', 'Convert', [['Quick convert'], ['...', 'Convert with options...']]),
        g('Tags', 'Tagging', [['Get tags from freedb'], ['Sanitize tags...'], ['Batch attach pictures']]),
        g('Files', 'File Operations', [['Copy to...'], ['Move to...'], ['Rename to...'], '-', ['Delete files', 'Delete files', true]]),
        { t: 'More', sub: [
            c('Measure dynamic range', 'DR Meter/Measure Dynamic Range'),
            g('ReplayGain', 'ReplayGain', [['Scan per-file track gain'], ['Scan as a single album'], ['Scan as albums (by tags)']]),
            g('Utilities', 'Utilities', [['Verify integrity'], ['Verify album with AccurateRip'], ['Save as playlist...'], ['Bit-compare tracks...'], ['Decoding speed test'], ['Optimize file layout']]),
            '-', { t: 'All foobar2000 commands...', f: native }
        ] }
    ]);
};
// ---------- Che do phat: dung chung voi app khac / danh rieng thiet bi cho foobar2000 ----------
/** Dau ra rieng: thiet bi co "[exclusive]" (WASAPI) hoac ASIO trong ten. Nho lai lua chon cuoi cua moi che do de bam mot lan la doi. */
HS.out = {
    list: [], excl: null, known: false,
    isAsio: d => /\basio/i.test(d.name),
    isExcl: d => HS.out.isAsio(d) || /\[exclusive\]/i.test(d.name),
    /** Chu tren nut: Shared, Exclusive (WASAPI) hay ASIO. */
    label() { return !this.excl ? 'Shared' : this.isAsio(this.now) ? 'ASIO' : 'Exclusive'; },
    name: d => d.name.replace(/\s*\[exclusive\]/i, '').replace(/^[^:]+:\s*/, '').replace(/^.*?\((?:\d+-\s*)?(.+)\)$/, '$1').trim(),
    key: d => d.output_id + '|' + d.device_id,
    read() {
        try { this.list = JSON.parse(fb.GetOutputDevices()); this.known = this.list.length > 0; } catch (e) { this.known = false; console.log('HS output: ' + e); }
        const on = this.list.find(d => d.active); this.now = on || null; this.excl = on ? this.isExcl(on) : null;
        if (on) this.keep(this.excl, this.key(on));
        return this;
    },
    prop: x => x ? 'HS.Dau ra rieng' : 'HS.Dau ra chung',
    keep(x, key) { if (window.GetProperty(this.prop(x), '') === key) return; window.SetProperty(this.prop(x), key); window.NotifyOthers('hs_out', JSON.stringify({ x, key })); },
    learn(o) { if (window.GetProperty(this.prop(o.x), '') !== o.key) window.SetProperty(this.prop(o.x), o.key); },
    set(d) { try { fb.SetOutputDevice(d.output_id, d.device_id); } catch (e) { console.log('HS output: ' + e); } this.read(); HS.host.emit('output'); },
    /** Thiet bi se dung khi chuyen sang che do x; null neu phai hoi. */
    pick(x) {
        const l = this.list.filter(d => this.isExcl(d) === x), old = window.GetProperty(this.prop(x), '');
        const was = l.find(d => this.key(d) === old); if (was) return was;
        if (!x) return l.find(d => /^default\b/i.test(d.name) || /primary sound driver/i.test(d.name)) || null;
        return l.length === 1 ? l[0] : null;
    },
    items() {
        this.read(); const priv = this.list.filter(d => this.isExcl(d)), as = priv.filter(d => this.isAsio(d)), ex = priv.filter(d => !this.isAsio(d)), row = d => ({ t: this.name(d), on: d.active, f: () => this.set(d) }), sh = this.excl === false ? this.now : this.pick(false);
        return [{ t: 'Shared with other apps', on: this.excl === false, off: !sh, f: () => this.set(sh) }, '-', { t: 'Exclusive (WASAPI), other apps go silent', note: true }]
            .concat(ex.length ? ex.map(row) : [{ t: 'No exclusive device found', off: true }], as.length ? ['-', { t: 'ASIO', note: true }].concat(as.map(row)) : []);
    },
    /** Bam nut: doi che do; lan dau co nhieu thiet bi thi mo danh sach de chon. */
    toggle(x, y) { this.read(); const d = this.pick(!this.excl); if (d) this.set(d); else HS.popup(x, y, this.items()); }
};
/** Menu chinh cua foobar2000, thay cho thanh menu da an. Dang cay: chinh nhieu muc lien nhau ma menu khong dong. */
HS.mainMenu = function (x, y, spread, off) {
    const M = HS.menuBox, make = () => HS.mainItems(); M.show(Math.round(x), Math.round(y), make(), null, false, make);
    if (spread) { M.spread = new Set(spread); M.fresh(false); M.off = Math.min(M.max, Math.max(0, off || 0)); M.repaint(); }
};
HS.menuWhere = null;      // cho dat menu chinh, tinh lai khi doi ty le
/** JSplitter chua bat bo dem gio do phan giai cao thi khong giu duoc nhip khung hinh: chi cach bat, thay vi giau muc nay di. */
HS.fpsHelp = function () {
    return [{ t: 'JSplitter\'s high-resolution timers are off.', note: true }, { t: 'Preferences > Advanced > Tools >', note: true }, { t: 'JSplitter > Performance: turn on', note: true }, { t: '"Use high-resolution timers",', note: true }, { t: 'then restart foobar2000.', note: true }, '-', { t: 'Open Preferences', f: () => fb.ShowPreferences() }];
};
/** Hai cho dung font: ten bai va chu thuong, tieu de lon va loi bai hat. So lieu luon la Segoe UI de cot so thang hang. */
HS.fontItems = function () {
    const l = (t, all, now, msg, set) => ({ t, hint: (all.find(q => q[0] === now) || all[0])[1], sub: all.map(q => ({ t: q[1], on: q[0] === now, f: () => { window.NotifyOthers(msg, q[0]); set(q[0]); } })) });
    return [l('Track names', HS.TEXTS, HS.textFace, 'hs_text', HS.setText), l('Titles and lyrics', HS.FACES, HS.face, 'hs_face', HS.setFace)];
};
HS.mainItems = function () {
    const roots = ['File', 'Edit', 'View', 'Playback', 'Library', 'Help'], tree = {};
    let all = []; try { all = JSON.parse(fb.EnumerateMainMenuCommands()); } catch (e) { console.log('HS menu: ' + e); }
    all.forEach(c => {
        if (c.HiddenByDefault || c.Visible === false) return;
        const p = c.FullPath.split('/'); if (p.length < 2) return;
        let at = tree; p.slice(0, -1).forEach(n => { if (!at[n] || at[n].cmd) at[n] = { kids: {} }; at = at[n].kids; });
        at[p[p.length - 1]] = { cmd: c };
    });
    const rows = kids => Object.keys(kids).map(n => {
        const k = kids[n]; if (k.kids) return { t: n, sub: rows(k.kids) };
        const r = { t: n, off: k.cmd.Disabled, f: () => { const p = k.cmd.FullPath, go = () => fb.RunMainMenuCommand(p); if (/^Edit\//.test(p) && HS.editCmd) HS.editCmd(p, go); else go(); } }; if (k.cmd.Checked) r.on = true; return r;
    });
    const dr = window.GetProperty('HS.Tu do DR', true), ac = window.GetProperty('HS.Tu tim bia', true), l = ZOOM.steps, at = l.find(z => z[0] === HS.zoom), out = HS.out.items();
    // Thu tu: thu nhin thay ngay, roi am thanh va dieu khien, roi viec chay ngam, sau cung la foobar2000 goc
    return [
        { t: 'Text size', ic: MN.IC.text, step: { v: at ? at[1] : HS.zoom + '%', wide: l.map(z => z[1]), less: HS.zoom > l[0][0] && (() => HS.stepZoom(-1, true)), more: HS.zoom < l[l.length - 1][0] && (() => HS.stepZoom(1, true)) } },
        { t: 'Font', ic: MN.IC.font, sub: HS.fontItems() },
        { t: 'Background', ic: MN.IC.back, hint: HS.bg.label(), sub: HS.bg.items() },
        { t: 'Glass frames', ic: MN.IC.frames, sw: HS.frame.mode !== 'off', f: () => { const m = HS.frame.mode === 'off' ? 'glass' : 'off'; window.NotifyOthers('hs_frame', m); HS.frame.set(m); } },
        { t: 'Full screen', ic: MN.IC.full, hint: HS.keys.label('full'), sw: !!(fb.Window && fb.Window.Fullscreen), f: () => HS.fullScreen() },
        '-', { t: 'Sound output', ic: MN.IC.sound, hint: HS.out.known ? HS.out.label() : '', sub: out },
        { t: 'Sleep timer', ic: MN.IC.sleep, hint: HS.sleep.label(), sub: HS.sleep.items() },
        { t: 'Frame rate', ic: MN.IC.rate, hint: !HS.steady ? '' : HS.auto ? 'Auto' : HS.fps + ' fps', sub: !HS.steady ? HS.fpsHelp() : HS.FPS.map(z => ({ t: z[1], on: z[0] === (HS.auto ? 'auto' : HS.fps), hint: HS.auto && z[0] === 'auto' ? HS.fps + ' fps now' : '', f: () => { window.NotifyOthers('hs_fps', z[0]); HS.setFps(z[0]); } })) },
        { t: 'Keyboard shortcuts', ic: MN.IC.keys, sub: HS.keys.items() },
        '-', { t: 'Measure DR on click', ic: MN.IC.dr, sw: dr, f: () => { window.SetProperty('HS.Tu do DR', !dr); window.NotifyOthers('hs_autodr', !dr); } },
        { t: 'Find missing covers', ic: MN.IC.cover, sw: ac, f: () => { window.SetProperty('HS.Tu tim bia', !ac); window.NotifyOthers('hs_autocover', !ac); } }
    ].concat(HS.yt.has ? [{ t: 'YouTube in search', ic: MN.IC.web, sw: HS.yt.want, f: () => { const on = !HS.yt.want; window.NotifyOthers('hs_yt', on); HS.yt.set(on); } }] : [], [
        '-', { t: 'foobar2000 menu', ic: MN.IC.menu, sub: roots.filter(n => tree[n]).map(n => ({ t: n, sub: rows(tree[n].kids) })) },
        { t: 'Preferences', ic: MN.IC.prefs, f: () => fb.ShowPreferences() }
    ]);
};
