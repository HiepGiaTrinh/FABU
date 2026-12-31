'use strict';
/** Pho am thanh cua bai dang phat, mau theo bia. Keo o bat ky dau de di chuyen cua so. */
const VZ = HS.sized({
    LO: 20, HI: 20000,
    // Theo thu tu uu tien: hep qua thi bot nhan phia sau truoc
    FREQ: [[20, '20 Hz'], [20000, '20 kHz'], [1000, '1k'], [100, '100'], [10000, '10k'], [200, '200'], [5000, '5k'], [500, '500'], [2000, '2k'], [50, '50']],
    // Chieu cao the, px thiet ke. SMALL: thu gon; TALL: khi chua biet nguoi dung de bao nhieu; SPARE: phai cao hon SMALL chung nay moi dang thu; LOW, FREE: khoang duoc keo tu do
    SMALL: 76, TALL: 165, SPARE: 20, LOW: 48, FREE: 4000, WAIT: 300
}, () => ({ TOP: S(24), BOTTOM: S(34), LEFT: S(48), SIDE: S(16), BAR: S(6), GAP: S(3), TIGHT: S(92) }));
/**
 * Tu ha khung hinh khi card man hinh ban (dang choi game, render...). Hoi nvidia-smi 8 giay mot lan, chi khi dang phat va khung nay dang hien.
 * Card chay xung thap de tiet kiem dien thi % cao cung khong tinh la ban (vol: xung hien tai / xung toi da).
 * Hai lan lien tiep tu HIGH% tro len thi con SLOW hinh/giay; ba lan lien tiep duoi LOW% thi tra lai nhu cu.
 */
const GPU = {
    PROP: 'HS.Tu ha khung hinh', EVERY: 8000, HIGH: 80, LOW: 60, SLOW: 30, on: !!window.GetProperty('HS.Tu ha khung hinh', true),
    busy: false, dead: false, load: -1, run: 0, task: -1, at: 0,
    step: 0, fresh: true,
    /** Che do Auto luon can biet tai GPU. */
    get watch() { return this.on || HS.auto; },
    get fps() { return this.watch && this.busy ? Math.min(HS.fps, this.SLOW) : HS.fps; },
    ask() {
        const t = Date.now(); if (!this.watch || this.dead || this.task >= 0 || t - this.at < this.EVERY) return; this.at = t;
        try { this.task = utils.RunCmdAsync('nvidia-smi.exe', '--query-gpu=utilization.gpu,display_active,clocks.gr,clocks.max.gr --format=csv,noheader,nounits', '', 0, 5000); } catch (e) { this.dead = true; console.log('HS gpu: ' + e); }
    },
    /** Tra ve true neu muc khung hinh vua doi. */
    done(id, ok, out) {
        if (id !== this.task) return false; this.task = -1;
        const m = /^\s*(\d+)\s*,\s*(\w+)(?:\s*,\s*(\d+)\s*,\s*(\d+))?/.exec(String(out || ''));
        if (!ok || !m || m[2] === 'Disabled') { this.dead = true; if (HS.auto) this.share(90); return this.turn(false); }     // khong co card NVIDIA, hoac man hinh khong chay bang card nay
        this.load = +m[1]; const vol = m[4] > 0 ? m[3] / m[4] : 1, real = this.load * vol; if (HS.auto) this.pace(real); const want = this.busy ? this.load < this.LOW || vol < 0.3 : this.load >= this.HIGH && vol >= 0.4; this.run = want ? this.run + 1 : 0;
        return this.run >= (this.busy ? 3 : 2) && this.turn(!this.busy);
    },
    /** Auto: GPU ranh 120, ban vua 90, ban nhieu 60 (visualizer con xuong 30 khi busy). real = tai tinh theo xung toi da, vi luc nghi card ha xung nen % bao cao hon that. */
    level(v) { return v < 30 ? 120 : v < 60 ? 90 : 60; },
    /** Cham lai sau 2 lan do, nhanh len sau 3 lan va phai cach nguong 8 diem, de khong nhay qua lai. Lan do dau tien ap dung ngay. */
    pace(real) {
        const cur = HS.fps, slow = this.level(real), quick = this.level(real + 8), to = slow < cur ? slow : quick > cur ? quick : cur, need = this.fresh ? 1 : to < cur ? 2 : 3; this.fresh = false;
        if (to === cur) { this.step = 0; return; } if (++this.step >= need) this.share(to);
    },
    share(n) { this.step = 0; if (n === HS.fps) return; HS.useFps(n); window.NotifyOthers('hs_fpsnow', n); },
    /** Vua chon Auto: do lai ngay. */
    restart() { this.step = 0; this.fresh = true; this.at = 0; },
    turn(b) { this.run = 0; if (this.busy === b) return false; this.busy = b; return true; },
    set(on) { this.on = on; this.at = 0; this.load = -1; window.SetProperty(this.PROP, on); if (!on) this.turn(false); }
};
class Visualizer extends Component {
    constructor() {
        super(); this.dragAll = true;                    // ca khung la tay nam de keo cua so
        this.mGr = GX.CreateImage(1, 1).GetGraphics(); this.marks = []; this.veil = 0; this.press = ''; this.read = null;
        const get = (n, d) => window.GetProperty('HS.Visualizer ' + n, d);
        this.style = get('kieu', 'bars'); this.range = +get('dai dB', 80); this.peaks = !!get('dinh', true); this.scale = !!get('thang do', true);
        this.src = vis.Create(1, {
            fftSize: 8192, fftWindow: 'hann', bands: 64, minFrequency: VZ.LO, maxFrequency: VZ.HI, minDb: -this.range, maxDb: 0
        }, (gr, x, y, w, h, d) => { this.levels = d.levels; this.held = d.peaks; });
        this.speed = get('toc do', 'fast'); this.pace();
        this.mode = (m => m === 'full' || m === 'small' ? m : 'auto')(get('chieu cao', 'auto')); this.full = +get('cao day du', 0); this.folded = get('dang thu', false) === true;
        this.list = false; this.turned = this.hand = -1e9; this.later = this.opening = 0;      // list: danh sach dang cuon xuong
        this.levels = null; this.held = null; this.ramp = []; this.mx = this.my = -1; this.last = 0; this.rest = false; this.autoWas = HS.auto; this.colours();
        this.beat();
        const small = this.mode === 'small'; if (small || this.folded) this.turn(small, true);      // lan truoc tat luc dang thu: mo lai theo chieu cao da nho
    }
    // ---------- Thu gon ----------
    /** Dang thap (do thu lai, hoac do nguoi dung keo). */
    get small() { return this.folded || !!this.tight; }
    get tall() { return this.full >= VZ.SMALL + VZ.SPARE && this.full <= 2000 ? this.full : VZ.TALL; }
    /**
     * Doi chieu cao panel trong mot buoc bang gioi han kich thuoc. hand: do nguoi dung chon (khong phai do cuon danh sach).
     * Chi nho chieu cao day du ngay truoc khi thu, nen khong bao gio nho nham chieu cao thu gon.
     */
    turn(small, hand) {
        const H = window.Height, pad = HS.frame.pad(false), room = H > S(VZ.SMALL + VZ.SPARE + pad); clearTimeout(this.later); this.later = 0;
        if (small && !this.opening) { if (room) { this.full = Math.round((H / HS.scale - pad) * 100) / 100; window.SetProperty('HS.Visualizer cao day du', this.full); } else if (!hand) return; }
        clearTimeout(this.opening); this.opening = 0; this.folded = small; this.turned = HS.clock(); window.SetProperty('HS.Visualizer dang thu', small);
        const h = small ? VZ.SMALL : this.tall, d = H > 0 ? H - S(h + pad) : 0; if (d) window.NotifyOthers('hs_visfold', JSON.stringify({ on: small, d }));
        HS.lockSize(small ? { MinHeight: h, MaxHeight: h } : { MaxHeight: h, MinHeight: h });      // thu tu nay de min khong bao gio lon hon max
        if (!small) this.loosen(0); if (this.w) this.repaint();
    }
    /** Mo xong thi noi gioi han cho nguoi dung keo duoc duong chia; foobar chua kip xep lai thi cho them. */
    loosen(n) {
        this.opening = setTimeout(() => {
            this.opening = 0; if (n < 7 && Math.abs(window.Height - S(this.tall + HS.frame.pad(false))) > 2) { this.loosen(n + 1); return; }
            HS.lockSize({ MaxHeight: VZ.FREE, MinHeight: VZ.LOW });
        }, 400);
    }
    /** Muon thu / mo: hai lan doi cach nhau it nhat WAIT ms, trong luc cho chi giu y muon sau cung. */
    ask(small, hand) {
        clearTimeout(this.later); this.later = 0; const left = VZ.WAIT - (HS.clock() - this.turned);
        if (left > 0) this.later = setTimeout(() => { this.later = 0; this.ask(small, hand); }, left + 5); else if (small !== this.folded || (hand && small !== this.small)) this.turn(small, hand);
    }
    /** Nut mui ten. Dang de Always full / compact thi doi luon lua chon do. */
    flip() {
        if (HS.clock() - this.turned < VZ.WAIT) return; const small = !this.small; this.hand = HS.clock();
        if (this.mode !== 'auto') { this.mode = small ? 'small' : 'full'; window.SetProperty('HS.Visualizer chieu cao', this.mode); }
        this.turn(small, true);
    }
    /** Vua doi giua hai cach ve: noi dung hien dan trong 0.15 giay. */
    unveil() { this.veil = 1; HS.animate('visveil', dt => { this.veil = Math.max(0, this.veil - dt / 0.15); this.repaint(); return this.veil > 0; }); }
    /** Do nhay: fast bam sat nhac (chi do 60 ms am thanh moi nhat), smooth em hon. */
    pace() {
        const fast = this.speed !== 'smooth', s = this.src;
        s.FftWindowDurationMs = fast ? 60 : 0; s.AttackMs = fast ? 0 : 14; s.ReleaseMs = fast ? 70 : 150; s.PeakHoldMs = fast ? 180 : 350; s.PeakGravity = fast ? 5 : 2;
    }
    /** Nhip ve theo gioi han khung hinh chung; do am thanh cung nhip do. rest: khong co gi de ve (dung, tam dung, thu nho cua so) thi chi ngo lai 4 lan / giay. */
    beat(rest) { if (rest !== undefined) this.rest = rest; const ms = this.rest ? 250 : GPU.fps < HS.fps ? Math.round(1000 / GPU.fps) : HS.frameMs; if (this.timer) clearInterval(this.timer); vis.UpdateIntervalMs = Math.max(8, ms); this.timer = setInterval(() => this.tick(), ms); }
    /** Mot cot day du ve san: moi khung hinh chi chep phan can dung (dai mau rieng cho tung cot ton gan ca mot nhan CPU). */
    build() {
        const h = this.p ? this.p.h : 0; if (h < 2) return;
        const im = GX.CreateImage(VZ.BAR, h), g = im.GetGraphics(), n = 63;
        for (let i = 0; i < n; i++) { const a = Math.round(i * h / n), b = Math.round((i + 1) * h / n); if (b > a) g.FillSolidRect(0, a, VZ.BAR, b - a, mix(this.ramp[63 - i], this.ramp[62 - i], 0.5)); }
        im.ReleaseGraphics(g);
        try {                                            // chan cot bo tron, cat san trong anh
            if (!this.mask || this.mask.Height !== h) { const b = VZ.BAR, r = Math.floor(b / 2), k = GX.CreateImage(b, h), m = k.GetGraphics(); m.FillSolidRect(0, 0, b, h, 0xffffffff); m.SetSmoothingMode(4); m.FillRoundRect(0, -b, b, h + b, r, r, 0xff000000); k.ReleaseGraphics(m); this.mask = k; }
            im.ApplyMask(this.mask);
        } catch (e) { console.log('HS vis: ' + e); }
        this.bar = im;
    }
    /** Sap co cai de ve: chay lai du nhip ngay, khong doi lan ngo sau. */
    wake() { this.last = Date.now(); if (this.rest) this.beat(false); }
    set(n, prop, v) { this[prop] = v; window.SetProperty('HS.Visualizer ' + n, v); if (prop === 'range') this.src.MinDb = -v; if (prop === 'speed') this.pace(); if (prop === 'mode') this.ask(v === 'auto' ? this.list : v === 'small', true); this.layout(); this.repaint(); this.wake(); }
    tick() {
        const now = Date.now(); let live = false;
        if (this.w > 0 && HS.seen()) {
            if (fb.IsPlaying && !fb.IsPaused) { this.last = now; GPU.ask(); }
            if (live = now - this.last < 1500) this.flow();         // tam dung: ve them mot luc cho cot ha xuong het
        }
        if (live === this.rest) this.beat(!live);
    }
    /** Chi vung cot doi theo nhac; nhan, nen, vien dung yen. Dang ro chuot thi con so doc va nut. */
    flow() { const p = this.p, e = S(2); if (this.mx >= 0 || !p) this.repaint(); else window.RepaintRect(p.x - e, p.y - e, p.w + 2 * e, p.h + 2 * e); }
    /** Mau theo do cao, 0 = chan cot, 63 = 0 dB. */
    colours() {
        const lo = mix(T.accent, T.wash, 0.3), hi = mix(T.accent, RGB(255, 255, 255), 0.45); this.ramp = [];
        for (let i = 0; i < 64; i++) { const k = i / 63; this.ramp.push(k < 0.35 ? mix(lo, T.accent, k / 0.35) : mix(T.accent, hi, Math.min(1, (k - 0.35) / 0.4))); }
        this.build();
    }
    rescale() { this.bar = this.mask = null; }
    layout() {
        const was = this.tight, t = this.tight = this.h < VZ.TIGHT, k = this.scale, l = k && !t ? VZ.LEFT : VZ.SIDE, step = VZ.BAR + VZ.GAP, w = Math.max(0, this.w - l - VZ.SIDE);
        this.n = Math.max(4, Math.min(512, Math.floor((w + VZ.GAP) / step)));
        const used = this.n * step - VZ.GAP, top = t ? S(10) : k ? VZ.TOP : VZ.SIDE, bottom = k ? (t ? S(28) : VZ.BOTTOM) : t ? S(10) : VZ.SIDE;
        this.p = { x: this.x + l + Math.floor((w - used) / 2), y: this.y + top, w: used, h: Math.max(1, this.h - top - bottom) };
        if (this.src.Bands !== this.n) { this.src.Bands = this.n; this.levels = this.held = null; }
        if (!this.bar || this.bar.Height !== this.p.h) this.build();
        this.mark(); if (was !== undefined && was !== t && this.w > 0) this.unveil();
    }
    /** Nhan tan so: hai dau dai luon co va nam gon trong be ngang cot, con lai them vao khi du cho. */
    mark() {
        const p = this.p, l = this.marks = [], f = TYPE.small(), gap = S(8); if (!this.scale) return;
        VZ.FREQ.forEach(q => {
            const at = this.fx(q[0]), w = Math.ceil(this.mGr.CalcTextWidth(q[1], f, true)) + S(2), x = q[0] === VZ.LO ? p.x : q[0] === VZ.HI ? p.x + p.w - w : at - (w >> 1);
            if (l.every(m => x >= m.x + m.w + gap || x + w + gap <= m.x)) l.push({ s: q[1], x, w, at: Math.min(at, p.x + p.w - Math.max(1, S(1))) });
        });
    }
    fx(f) { return this.p.x + Math.round(Math.log(f / VZ.LO) / Math.log(VZ.HI / VZ.LO) * this.p.w); }
    event(name, a) { if (name === 'now' || name === 'tint') { this.colours(); this.repaint(); } else if (name === 'fps') { if (this.autoWas !== HS.auto) { this.autoWas = HS.auto; GPU.restart(); if (!GPU.watch) GPU.turn(false); } this.beat(); } else if (name === 'state' || name === 'output') this.wake(); else if (name === 'listscroll') this.follow(a === 'down'); }
    /** Danh sach cuon xuong thi thu, ve dau thi mo. Vua bam tay thi bo qua: chieu cao doi lam danh sach tu xe dich, co the bao them mot lan. */
    follow(down) { this.list = down; if (this.mode === 'auto' && HS.clock() - this.hand > 2 * VZ.WAIT) this.ask(down); }
    paint(gr) {
        const p = this.p; if (!p || p.w <= 0) return;
        if (this.rest && fb.IsPlaying && !fb.IsPaused && HS.seen()) this.wake();        // vua mo lai cua so dang thu nho
        this.ground(gr, 255);
        this.src.Draw(gr, p.x, p.y, p.w, p.h);           // chi lay so lieu moi nhat, tu ve o duoi
        const q = this.read = this.readout(p), hide = m => q && this.tight && m.x < q.x + q.w && m.x + m.w > q.x;
        const ink = RGB(255, 255, 255), o = Math.max(1, S(1)), f = TYPE.small(), mir = this.style === 'mirror', end = p.y + p.h;
        if (this.scale) {
            if (!this.tight) {
                const H = mir ? p.h / 2 : p.h, R = this.range, step = [20, R / 2, R].find(d => H * d / R >= S(17)) || R;
                for (let d = 0; d <= R; d += step) {
                    const y = Math.round(p.y + H * d / R);
                    gr.FillSolidRect(p.x, y, p.w, o, withAlpha(ink, d ? 16 : 34));
                    if (mir && d < R) gr.FillSolidRect(p.x, 2 * p.y + p.h - y, p.w, o, withAlpha(ink, d ? 16 : 34));
                    text(gr, d ? '-' + d : '0 dB', f, withAlpha(ink, 175), this.x + S(8), y - S(9), p.x - this.x - S(16), S(18), DT.R);
                }
            }
            this.marks.forEach(m => { gr.FillSolidRect(m.at, end + S(3), o, S(4), withAlpha(ink, 90)); if (!hide(m)) text(gr, m.s, f, withAlpha(ink, this.tight ? 200 : 175), m.x, end + S(7), m.w, S(18), DT.C); });
        }
        if (this.style === 'line') this.paintLine(gr, p); else this.paintBars(gr, p, this.style === 'mirror');
        if (this.veil > 0) this.ground(gr, Math.round(255 * this.veil));
        if (this.mx < 0) return;
        this.paintPointer(gr);
        const put = (m, g, px) => { const hot = inBox(m, this.mx, this.my); circle(gr, m.x, m.y, m.w, RGBA(0, 0, 0, hot ? 200 : 140)); icon(gr, g, px, hot ? T.text : T.sub, m.x, m.y, m.w, m.h); };
        put(this.more(), ICON.more, 14); put(this.arrow(), this.small ? ICON.chevronDown : ICON.chevronUp, 12);
    }
    ground(gr, a) { if (!HS.bg.put(gr, this.x, this.y, this.w, this.h, a)) gr.FillGradRect(this.x, this.y - 1, this.w, this.h + 2, 90, withAlpha(T.wash, a), withAlpha(mix(T.base, T.wash, 0.6), a), 1); }
    paintBars(gr, p, mirror) {
        const L = this.levels, K = this.held, b = VZ.BAR, r = Math.floor(b / 2), step = b + VZ.GAP, mid = p.y + p.h / 2, H = mirror ? p.h / 2 : p.h;
        gr.SetSmoothingMode(4);
        for (let i = 0; i < this.n; i++) {
            const v = L && i < L.length ? Math.min(1, L[i] / 0.98) : 0, h = Math.max(b, Math.round(v * H)), x = p.x + i * step, c = v > 0.004 ? this.ramp[Math.round(v * 63)] : withAlpha(T.accent, 70);
            if (mirror) { gr.FillRoundRect(x, Math.round(mid - h), b, 2 * h, r, r, c); continue; }
            const y = p.y + p.h - h;
            if (h > 3 * b) {                             // dinh tron, than chep tu cot ve san
                gr.FillRoundRect(x, y, b, 2 * b, r, r, c);
                gr.DrawImage(this.bar, x, y + r, b, h - r, 0, p.h - h + r, b, h - r);
            } else gr.FillRoundRect(x, y, b, h, r, r, v > 0.004 ? this.ramp[0] : c);
            if (this.peaks && K && i < K.length) { const k = Math.min(1, K[i] / 0.98) * p.h; if (k > h + S(3)) gr.FillSolidRect(x, Math.round(p.y + p.h - k), b, Math.max(1, S(2)), withAlpha(this.ramp[63], 170)); }
        }
        gr.SetSmoothingMode(0);
    }
    paintLine(gr, p) {
        const L = this.levels, n = L ? L.length : 0, y0 = p.y + p.h; if (n < 2) { gr.FillSolidRect(p.x, y0 - S(2), p.w, S(2), withAlpha(T.accent, 90)); return; }
        const pts = [], area = [p.x, y0], dx = p.w / (n - 1);
        for (let i = 0; i < n; i++) {                    // lam muot nhe voi hai ben
            const v = (L[Math.max(0, i - 1)] + 2 * L[i] + L[Math.min(n - 1, i + 1)]) / 4 / 0.98, x = p.x + i * dx, y = y0 - Math.min(1, v) * p.h; pts.push(x, y); area.push(x, y);
        }
        area.push(p.x + p.w, y0);
        gr.SetSmoothingMode(4);
        gr.FillPolygon(withAlpha(T.accent, 70), 0, area);
        for (let i = 2; i < pts.length; i += 2) gr.DrawLine(pts[i - 2], pts[i - 1], pts[i], pts[i + 1], S(2), T.accent);
        gr.SetSmoothingMode(0);
    }
    /** Tan so va muc tai cho con tro. */
    paintPointer(gr) { const r = this.read; if (!r) return; roundRect(gr, r.x, r.y, r.w, r.h, r.h >> 1, this.tight ? T.active : RGBA(0, 0, 0, 160)); text(gr, r.s, TYPE.small(), T.text, r.x, r.y, r.w, r.h, DT.C); }
    /** O ghi tan so duoi con tro; dang thu thi nam tren hang nhan de khong che cot. */
    readout(p) {
        if (this.mx < p.x || this.mx >= p.x + p.w || !this.levels) return null;
        const k = (this.mx - p.x) / p.w, f = VZ.LO * Math.pow(VZ.HI / VZ.LO, k), v = Math.min(1, (this.levels[Math.min(this.levels.length - 1, Math.floor(k * this.levels.length))] || 0) / 0.98);
        const s = (f >= 1000 ? (f / 1000).toFixed(1) + ' kHz' : Math.round(f) + ' Hz') + (v > 0.004 ? '   ' + Math.round((v - 1) * this.range) + ' dB' : ''), w = S(128), t = this.tight;
        return { s, w, h: t ? S(20) : S(26), x: Math.max(p.x, Math.min(t ? p.x + p.w - w : this.more().x - S(8) - w, this.mx - Math.round(w / 2))), y: t ? p.y + p.h + S(6) : this.y + S(8) };
    }
    /** Hai nut chi hien khi ro chuot: mo menu, va thu / mo. */
    more() { return { x: this.x + this.w - S(68), y: this.y + S(8), w: S(28), h: S(28) }; }
    arrow() { return { x: this.x + this.w - S(36), y: this.y + S(8), w: S(28), h: S(28) }; }
    button(x, y) { return inBox(this.arrow(), x, y) ? 'arrow' : inBox(this.more(), x, y) ? 'more' : ''; }
    grab(x, y) { return !this.button(x, y); }
    down(x, y) { this.press = this.button(x, y); }
    up(x, y) { const b = this.press; this.press = ''; if (!b || this.button(x, y) !== b) return; if (b === 'more') this.rightUp(x, y); else { this.flip(); this.move(x, y); } }
    move(x, y) {
        this.mx = x; this.my = y; const b = this.button(x, y); window.SetCursor(b ? 32649 : 32512); HS.tip(b === 'more' ? 'Visualizer options' : b ? this.small ? 'Expand' : 'Shrink' : '');
        if (Date.now() - this.last >= 1500) this.repaint();      // dang phat thi nhip ve san co da du
    }
    leave() { this.mx = this.my = -1; HS.tip(''); this.repaint(); }
    rightUp(x, y) {
        const pick = (n, p, l) => l.map(o => ({ t: o[1], on: this[p] === o[0], f: () => this.set(n, p, o[0]) }));
        HS.popup(x, y, pick('kieu', 'style', [['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['line', 'Line']]).concat([
            '-', { t: 'Peak markers', on: this.peaks, off: this.style !== 'bars', f: () => this.set('dinh', 'peaks', !this.peaks) },
            { t: 'Scale (dB and Hz)', on: this.scale, f: () => this.set('thang do', 'scale', !this.scale) },
            { t: 'Height', sub: pick('chieu cao', 'mode', [['auto', 'Shrinks while scrolling'], ['full', 'Always full'], ['small', 'Always compact']]) },
            { t: 'Motion', sub: pick('toc do', 'speed', [['fast', 'Fast, follows the beat'], ['smooth', 'Smooth']]) },
            { t: 'Range', sub: pick('dai dB', 'range', [[60, '60 dB'], [80, '80 dB'], [100, '100 dB']]) },
            '-', HS.auto ? { t: 'Frame rate: Auto', off: true, hint: (GPU.load >= 0 ? 'GPU ' + GPU.load + '%, ' : '') + GPU.fps + ' fps' } : { t: 'Slow down when GPU is busy', on: GPU.on && !GPU.dead, off: GPU.dead, hint: GPU.on && GPU.load >= 0 ? 'GPU ' + GPU.load + '%' + (GPU.busy ? ', ' + GPU.fps + ' fps' : '') : '', f: () => { GPU.set(!GPU.on); this.beat(); } }
        ]));
    }
}
function on_run_cmd_async_done(id, ok, code, out) { if (GPU.done(id, ok, out)) HS.host.items.forEach(c => { if (c.beat) c.beat(); }); }
