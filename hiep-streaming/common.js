'use strict';
// Hiep Streaming - nen tang dung chung: thang do, mau, font, icon, tien ich, host su kien.
// Moi truong: Spider Monkey Panel 1.6.1 (SpiderMonkey 68 / ES2019: KHONG dung ?. ?? hay class fields).

const HS = {};
// Ve bang Direct2D (GPU). Phai bat truoc khi tao bat ky font / anh nao.
try { window.DrawMode = 1; } catch (e) { }
const GX = (window.DrawMode === 1 && typeof d2d !== 'undefined') ? d2d : gdi;
try { window.EraseOnRepaint = false; } catch (e) { }   // moi panel tu to kin nen, tranh nhap nhay
HS.clock = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();

// ---------- Ty le theo man hinh ----------
// foobar chi biet mot DPI chung cho moi man hinh. Khi Windows khong phong to ho cua so (che do DPI "Application"),
// giao dien tu phong theo dung man hinh dang dung: doc screens.json do screens.ps1 do san.
const SCREENS = { file: (fb.ProfilePath || '') + 'hiep-streaming\\screens.json', prop: 'HS.Ty le lan cuoi', manual: 'HS.Ty le giao dien (0 = tu dong)' };
HS.screenSig = function () { return [76, 77, 78, 79, 80, 0, 1].map(i => utils.GetSystemMetrics(i)).join('_'); };
HS.screens = null; HS.screensAt = -1e9;     // noi dung screens.json, chi doc lai khi bo man hinh doi
/** Ty le dung cho cho cua so dang dung; null neu chua biet (chua do, cua so dang thu nho...). */
HS.detectScale = function () {
    if (!fb.Window || !utils.GetSystemMetrics) return null;
    const own = window.DPI > 0 ? window.DPI / 96 : 1;
    const sig = HS.screenSig(), t = HS.clock();
    if ((!HS.screens || HS.screens.sig !== sig) && t - HS.screensAt > 600) { HS.screensAt = t; try { HS.screens = JSON.parse(utils.ReadTextFile(SCREENS.file)); } catch (e) { HS.screens = null; } }
    const d = HS.screens; if (!d || d.sig !== sig) return null;
    const right = Math.max.apply(null, d.screens.map(s => s.x + s.w)), left = Math.min.apply(null, d.screens.map(s => s.x));
    if (right - left !== utils.GetSystemMetrics(78)) return own;      // Windows dang tu phong to: khong phong them
    const w = fb.Window; if (w.IsMinimized || !(w.Width > 0)) return null;
    const cx = w.X + w.Width / 2, cy = w.Y + w.Height / 2;
    const s = d.screens.find(q => cx >= q.x && cx < q.x + q.w && cy >= q.y && cy < q.y + q.h);
    return s ? s.dpi / 96 : null;
};
/** Ty le man hinh (HS.unit) nhan voi co chu nguoi dung chon (HS.zoom). */
HS.unit = (function () {
    const manual = window.GetProperty(SCREENS.manual, 0);
    if (manual > 0) return manual;
    let k = null; try { k = HS.detectScale(); } catch (e) { }
    return k || window.GetProperty(SCREENS.prop, 0) || (window.DPI > 0 ? window.DPI / 96 : 1);
})();
const ZOOM = { prop: 'HS.Co chu (%)', base: 115, steps: [[85, 'Extra small'], [100, 'Small'], [115, 'Medium'], [130, 'Large'], [145, 'Extra large']] };
HS.zoom = (z => z >= 80 && z <= 200 ? z : 100)(window.GetProperty(ZOOM.prop, ZOOM.base));
HS.scale = HS.unit * HS.zoom / 100;
HS.setZoom = function (z) { if (z === HS.zoom) return; window.SetProperty(ZOOM.prop, z); HS.rescale(HS.unit, z); };
/**
 * Theo doi: keo sang man hinh khac thi moi khung doi ty le ngay tai cho, khong nap lai (nap lai thi giat, va mau, cho dang cuon phai lam lai tu dau).
 * Mot khung (measure) canh roi bao tat ca, nen cac khung doi cung mot luc. build.txt doi, tuc la vua cai ban moi: luc do moi nap lai.
 */
HS.stamp = function () { try { return utils.ReadTextFile((fb.ProfilePath || '') + 'hiep-streaming\\build.txt'); } catch (e) { return ''; } };
HS.watchScreen = function (measure) {
    if (!measure || !fb.Window || !utils.GetSystemMetrics || window.GetProperty(SCREENS.manual, 0) > 0) return;
    const stamp = HS.stamp(); let last = null, asked = '', n = 0;
    const check = () => {
        let k = null; try { k = HS.detectScale(); } catch (e) { console.log('HS screen: ' + e); return; }
        if (k === null) {
            const sig = HS.screenSig();
            if (!(HS.screens && HS.screens.sig === sig) && asked !== sig) {
                asked = sig;
                const dir = fb.ProfilePath + 'hiep-streaming';
                utils.RunCmdAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', dir + '\\screens.ps1', '-Sig', sig, '-Out', SCREENS.file], dir, 0, 20000);
            }
        } else if (Math.abs(k - HS.unit) > 0.01) {
            if (last === k) {                                     // hai lan lien tiep: da qua han man hinh kia
                if (HS.stamp() !== stamp) { window.SetProperty(SCREENS.prop, k); window.NotifyOthers('hs_reload', k); window.Reload(); return; }
                window.NotifyOthers('hs_scale', k); HS.setUnit(k);
            }
        } else if (n++ % 24 === 0) { window.NotifyOthers('hs_scale', k); window.SetProperty(SCREENS.prop, k); }      // khung nao nap sau hay lo tin cung theo kip
        last = k;
    };
    setInterval(check, 150);
};
HS.setUnit = function (k) { if (!(k > 0) || Math.abs(k - HS.unit) < 0.01) return; window.SetProperty(SCREENS.prop, k); HS.rescale(k, HS.zoom); };
/** Cac so do tinh san theo S(): ghi vao o, va tinh lai moi khi doi ty le. */
HS.sizes = [];
HS.sized = function (o, make) { const f = () => Object.assign(o, make()); f(); HS.sizes.push(f); return o; };
/** Khung co dang hien khong. Thu nho cua so thi IsVisible van la true, phai hoi them cua so chinh. */
HS.seen = () => window.IsVisible && !(fb.Window && fb.Window.IsMinimized);
/** Doi ty le tai cho: tinh lai moi so do, font, bo cuc; hinh cu tan dan vao hinh moi trong 0.2 giay. */
HS.rescale = function (unit, zoom, force) {
    const was = HS.scale, now = unit * zoom / 100, f = now / was, H = HS.host; if (!force && !(Math.abs(f - 1) > 0.001)) { HS.unit = unit; HS.zoom = zoom; return; }
    const old = HS.calm ? null : HS.snap(); HS.unit = unit; HS.zoom = zoom; HS.scale = now; HS.scaledAt = HS.clock();
    Object.keys(fontCache).forEach(k => { delete fontCache[k]; }); LIFT.clear(); HS.sizes.forEach(g => g());
    HS.tip(''); HS.pan.stop(); H.captured = null; if (H.hot) { H.hot.leave(); H.hot = null; } H.mx = H.my = -1;
    H.items.forEach(c => { try { c.rescale(f); } catch (e) { console.log('HS scale: ' + e + '\n' + (e.stack || '')); } });
    if (HS.locked) setTimeout(() => HS.lockSize(HS.locked), 40);      // de moi khung doi ty le xong da: be rong doi truoc thi ho ra vet den canh cac khung chua kip ve
    H.relay();
    if (HS.menuBox) HS.menuBox.refit(); if (f > 1) HS.artAgain();
    if (old) { const F = HS.fade = { im: old, a: 1 }; let k = -0.4; HS.animate('scale', dt => { if (HS.fade !== F) return false; k = Math.min(1, k + dt / 0.2); const q = 1 - Math.max(0, k); F.a = q * q; if (k >= 1) HS.fade = null; window.Repaint(); return k < 1; }); }
    window.Repaint();
};
/** Hinh cu dat o dau khi khung doi co (0 trai/tren, 0.5 giua); khong keo gian, keo gian thi nut tron thanh bau duc. */
HS.fadeAt = [0, 0];
HS.fade = null; HS.scaledAt = HS.sizedAt = HS.crossAt = -1e9; HS.locked = null;
/** Chup lai khung nhu dang hien; null neu khong hien hay khong chup duoc. */
HS.snap = function () {
    const w = window.Width, h = window.Height; if (!HS.seen() || !(w > 0 && h > 0)) return null;
    try { const im = GX.CreateImage(w, h), g = im.GetGraphics(); try { HS.draw(g); } finally { im.ReleaseGraphics(g); } return im; } catch (e) { console.log('HS snap: ' + e); return null; }
};
/**
 * Man hinh hay khung phu sap doi trong mot buoc: goi NGAY TRUOC khi doi, hinh cu tan nhanh tren hinh moi (hinh moi da dung duoc ngay).
 * Chi giu mot anh. Doi tiep trong 60 ms la cung mot cu bam (vua sang man hinh vua dong khung phu); doi lien tay thi sang thang.
 * Vua mo foobar, keo cua so, doi co chu, dang keo nhac thi khong lam.
 */
HS.cross = function () {
    const t = HS.clock(), gap = t - HS.crossAt; if (gap < 60) return; if (HS.fade || gap < 250) { HS.uncross(); HS.crossAt = t; return; }
    if (HS.calm || HS.dragLive || t - Math.max(HS.scaledAt, HS.sizedAt) < 300) return; const im = HS.snap(); if (!im) return;
    HS.crossAt = HS.clock(); const F = HS.fade = { im, a: 0.8, quick: true }; HS.tween('scale', HS.PACE.quick, e => { if (HS.fade !== F) return false; F.a = 0.8 * (1 - e); if (e === 1) HS.fade = null; window.Repaint(); });
};
HS.uncross = function () { if (HS.fade && HS.fade.quick) { HS.fade = null; HS.stopAnim('scale'); window.Repaint(); } };
/** Doi px thiet ke -> px that. */
function S(px) { return Math.round(px * HS.scale); }

// ---------- Mau ----------
function RGB(r, g, b) { return (0xff000000 | (r << 16) | (g << 8) | b); }
function RGBA(r, g, b, a) { return ((a << 24) | (r << 16) | (g << 8) | b); }
function toRGB(c) { return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; }
function withAlpha(c, a) { const [r, g, b] = toRGB(c); return RGBA(r, g, b, a); }
function mix(c1, c2, t) {
    const a = toRGB(c1), b = toRGB(c2);
    return RGB(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t));
}
function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
    }
    return [h, s, l];
}
function hslToColour(h, s, l) {
    const f = (p, q, t) => {
        if (t < 0) t += 1; if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    let r, g, b;
    if (s === 0) r = g = b = l;
    else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3);
    }
    return RGB(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255));
}
function luminance(c) {
    const v = toRGB(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Bang mau. accent/wash/onAccent doi theo bia dang phat; con lai co dinh. */
const T = {
    rail: RGB(10, 10, 11),       // thanh ben + thanh phat
    base: RGB(20, 20, 22),       // vung noi dung
    raised: RGB(31, 31, 34),     // o nhap, the, o trong cho bia
    hover: RGB(38, 38, 42),
    active: RGB(50, 50, 55),
    line: RGB(42, 42, 46),
    text: RGB(245, 243, 240),
    sub: RGB(190, 187, 182),     // tuong phan > 6:1 ca tren dai mau bia
    faint: RGB(156, 153, 148),   // chi cho so thu tu / phu chu
    accent: RGB(110, 178, 255),
    gold: RGB(232, 190, 98),     // Hi-Res
    onGold: RGB(32, 23, 6),
    onAccent: RGB(10, 10, 11),   // chu/icon tren nen accent
    wash: RGB(38, 52, 72)        // sac toi cua bia, dung lam dai gradient
};
HS.defaults = { accent: T.accent, wash: T.wash };
const BASE = T.base, RAISED = T.raised, SUB = T.sub;

/** Cap mau { accent, wash } tu mot sac mau: nen toi vua phai, mau nhan luon doc duoc. */
HS.huePair = function (h, s) {
    // Do sang bang nhau cho moi sac mau: vang / luc khong choi hon lam / tim, chu luon doc duoc
    const ws = Math.min(Math.max(s, 0.25), 0.55); let wl = 0.12;
    while (luminance(hslToColour(h, ws, wl)) < 0.05 && wl < 0.4) wl += 0.005;
    const wash = hslToColour(h, ws, wl);
    // Mau nhan phai doc duoc ca tren dong dang chon cua thanh ben
    const as = Math.min(Math.max(s, 0.45), 0.85), lit = mix(mix(T.rail, wash, 0.6), RGB(255, 255, 255), 0.16); let l = 0.6;
    while ((contrast(hslToColour(h, as, l), T.hover) < 5 || contrast(hslToColour(h, as, l), lit) < 4.5) && l < 0.92) l += 0.02;
    return { accent: hslToColour(h, as, l), wash };
};
HS.GREY = { accent: RGB(236, 232, 226), wash: RGB(58, 57, 56) };          // bia den trang
/** Tinh accent + wash tu anh bia. Luon dam bao accent doc duoc tren nen toi. */
HS.coloursFromImage = function (img) {
    const out = { accent: HS.defaults.accent, wash: HS.defaults.wash };
    if (!img) return out;
    try {
        const small = (Math.min(img.Width, img.Height) > HS.thumb.N ? HS.shrink(img, HS.thumb.N) : img).Resize(64, 64, 2);      // qua cung mot co: bia goc va ban nho cho ra cung mau
        const scheme = JSON.parse(small.GetColourSchemeJSON(10));
        let best = null, bestScore = -1;
        scheme.forEach(c => {
            const [r, g, b] = toRGB(c.col), [h, s, l] = rgbToHsl(r, g, b);
            const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
            const score = chroma * (0.35 + Math.sqrt(c.freq)) * (l < 0.12 || l > 0.93 ? 0.3 : 1);
            if (score > bestScore) { bestScore = score; best = [h, s, l, chroma]; }
        });
        const g = HS.GREY; if (!best || best[3] <= 0.08) return { accent: g.accent, wash: g.wash };
        const c = HS.huePair(best[0], best[1]);
        // Bia nhat mau: dam dan tu xam sang mau that. Nhay bac o nguong thi cung mot bia luc xam luc do
        const q = Math.min(1, (best[3] - 0.08) / 0.14), k = q * q * (3 - 2 * q);
        out.accent = mix(g.accent, c.accent, k); out.wash = mix(g.wash, c.wash, k);
    } catch (e) { console.log('HS colours: ' + e); }
    return out;
};

// ---------- Font ----------
// Ten bai, ten playlist, tieu de: Gotham. So lieu va chu phu: Segoe UI tinh (moi chu so rong bang nhau nen cot so thang hang).
const facePick = (...l) => l.find(f => utils.CheckFont(f[0])) || ['Segoe UI', 0];
const FACE = {
    black: facePick(['SVN-Gotham Black', 0], ['SVN-Gotham', 1], ['Segoe UI Semibold', 0]), bold: facePick(['SVN-Gotham', 1], ['Segoe UI Semibold', 0]),
    medium: facePick(['SVN-Gotham', 0], ['Segoe UI Semibold', 0]), book: facePick(['SVN-Gotham Book', 0], ['Segoe UI', 0]),
    data: ['Segoe UI', 0], strong: facePick(['Segoe UI Semibold', 0])
};
/** Bo font nguoi dung chon cho ten playlist co lon (show) va loi bai hat lon (sing); phan con lai giu Gotham. */
HS.FACES = [['gotham', 'Gotham', FACE.black, FACE.bold, 1], ['playfair', 'Playfair', ['Playfair Display', 1], null, 1.02], ['cormorant', 'Cormorant', ['Cormorant Infant', 1], null, 1.18],
    ['oswald', 'Oswald', ['Oswald', 1], null, 1], ['slab', 'Roboto Slab', ['Roboto Slab Black', 0], ['Roboto Slab', 1], 0.96], ['comfortaa', 'Comfortaa', ['Comfortaa', 1], null, 0.92]].filter((f, i) => !i || utils.CheckFont(f[2][0]));
HS.FACEPROP = 'HS.Font tieu de'; HS.faceK = 1;
HS.useFace = function (id) { const f = HS.FACES.find(q => q[0] === id) || HS.FACES[0]; HS.face = f[0]; FACE.show = f[2]; FACE.sing = f[3] || f[2]; HS.faceK = f[4]; };
HS.useFace(window.GetProperty(HS.FACEPROP, 'gotham'));
/** Bo font cho ten bai, ten playlist, ten thu muc va tieu de nho: [ma, ten, vua, thuong, dam, he so co, do nang (thuong, vua, dam) so voi Segoe UI]. */
HS.TEXTS = [['gotham', 'Gotham', FACE.medium, FACE.book, FACE.bold, 1, [0.036, 0.0585, 0.071]], ['product', 'Product Sans', ['SVN-Product Sans', 0], ['SVN-Product Sans', 0], ['SVN-Product Sans', 1], 1.05, [-0.025, -0.025, -0.037]],
    ['segoe', 'Segoe Variable', ['Segoe UI Variable Display Semib', 0], ['Segoe UI Variable Text', 0], ['Segoe UI Variable Display', 1], 1.04, [0, 0, 0]],
    ['montserrat', 'Montserrat', ['Montserrat SemiBold', 0], ['Montserrat Medium', 0], ['Montserrat', 1], 0.98, [-0.055, -0.055, -0.055]],
    ['epilogue', 'Epilogue', ['Epilogue SemiBold', 0], ['Epilogue Medium', 0], ['Epilogue', 1], 0.98, [-0.136, -0.136, -0.136]],
    ['roboto', 'Roboto', ['Roboto Medium', 0], ['Roboto', 0], ['Roboto', 1], 1.03, [-0.07, -0.07, -0.07]],
    ['opensans', 'Open Sans', ['Open Sans SemiBold', 0], ['Open Sans', 0], ['Open Sans', 1], 1, [-0.033, -0.033, -0.033]],
    ['source', 'Source Sans', ['Source Sans Pro SemiBold', 0], ['Source Sans Pro', 0], ['Source Sans Pro', 1], 1.08, [-0.04, -0.04, -0.04]]].filter((f, i) => !i || utils.CheckFont(f[2][0]));
HS.TEXTPROP = 'HS.Font ten bai'; HS.textK = 1;
HS.useText = function (id) { const f = HS.TEXTS.find(q => q[0] === id) || HS.TEXTS[0]; HS.textFace = f[0]; FACE.medium = f[2]; FACE.book = f[3]; FACE.bold = f[4]; HS.textK = f[5]; RISE.book = f[6][0]; RISE.medium = f[6][1]; RISE.bold = f[6][2]; };
HS.setText = function (id) { if (id === HS.textFace) return; window.SetProperty(HS.TEXTPROP, id); HS.useText(id); HS.rescale(HS.unit, HS.zoom, true); };
HS.setFace = function (id) { if (id === HS.face) return; window.SetProperty(HS.FACEPROP, id); HS.useFace(id); HS.rescale(HS.unit, HS.zoom, true); };
HS.familyBook = 'Segoe UI';
HS.iconFamily = utils.CheckFont('Segoe Fluent Icons') ? 'Segoe Fluent Icons' : 'Segoe MDL2 Assets';
const fontCache = {};
// Gotham nam thap hon Segoe UI 1-2 px tren cung mot dong: nang len cho thang hang
const LIFT = new Map(), RISE = { book: 0.036, medium: 0.0585, bold: 0.071 };
HS.useText(window.GetProperty(HS.TEXTPROP, 'gotham'));
/** Font(px thiet ke, kieu trong FACE) */
function F(px, face) {
    const k = px + face;
    if (!fontCache[k]) {
        const f = FACE[face]; fontCache[k] = GX.Font(f[0], S(face === 'show' || face === 'sing' ? px * HS.faceK : RISE[face] === undefined ? px : px * HS.textK), f[1]);
        if (px <= 16 && RISE[face]) LIFT.set(fontCache[k], Math.round(S(px) * RISE[face]));
    }
    return fontCache[k];
}
function FI(px) {
    const k = 'i' + px;
    if (!fontCache[k]) fontCache[k] = GX.Font(HS.iconFamily, S(px), 0);
    return fontCache[k];
}
/** Thang chu dung chung, KHONG tu dat co khac. */
const TYPE = {
    hero: () => F(42, 'show'), heroMid: () => F(30, 'show'), heroSmall: () => F(22, 'show'), title: () => F(22, 'bold'), section: () => F(16, 'bold'),
    artist: () => F(15, 'medium'), name: () => F(14.5, 'medium'), body: () => F(14, 'book'), bodyBold: () => F(14, 'bold'), side: () => F(13, 'book'), head: () => F(13, 'bold'),
    meta: () => F(14, 'data'), small: () => F(12.5, 'data'), smallBold: () => F(12.5, 'strong'), badge: () => F(11, 'strong'), spec: () => F(13, 'bold'), specSub: () => F(12, 'book')
};

const ICON = {
    play: '\uF5B0', pause: '\uF8AE', prev: '\uF8AC', next: '\uF8AD', stop: '\uE71A',
    shuffle: '\uE8B1', repeat: '\uE8EE', repeatOne: '\uE8ED',
    volume: '\uE767', volumeMid: '\uE994', volumeLow: '\uE993', mute: '\uE74F',
    search: '\uE721', clear: '\uE711', add: '\uE710', minus: '\uE738', more: '\uE712', back: '\uE72B',
    music: '\uE8D6', album: '\uE93C', playlist: '\uE142', library: '\uE8F1', settings: '\uE713',
    menu: '\uE700', winMin: '\uE921', winMax: '\uE922', winRestore: '\uE923', winClose: '\uE8BB', info: '\uE946',
    expand: '\uE740', prevPage: '\uE76B', nextPage: '\uE76C', chevronDown: '\uE70D', chevronUp: '\uE70E', queue: '\uE90B', artist: '\uE77B', trash: '\uE74D', heart: '\uEB51', heartFull: '\uEB52', locate: '\uE81D', moon: '\uE708', chart: '\uE9D2'
};

// ---------- Ve ----------
const DT = { L: 0x8824, C: 0x8825, R: 0x8826, WRAP: 0x8810 };  // 1 dong (trai/giua/phai, can giua doc, cat ...) va nhieu dong
/** Chu 1 dong, can giua doc trong hop. align: DT.L | DT.C | DT.R */
function text(gr, str, font, colour, x, y, w, h, align) {
    if (w > 0 && str) gr.GdiDrawText(String(str), font, colour, x, y - (LIFT.get(font) || 0), w, h, align === undefined ? DT.L : align);
}
/** Icon can giua trong hop. */
const SF_CENTER = 0x11005000;
function icon(gr, glyph, px, colour, x, y, w, h) {
    gr.SetTextRenderingHint(4);
    gr.DrawString(glyph, FI(px), colour, x, y, w, h, SF_CENTER);
    gr.SetTextRenderingHint(0);
}
function roundRect(gr, x, y, w, h, r, colour) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, Math.floor(w / 2) , Math.floor(h / 2));
    gr.SetSmoothingMode(4);
    if (r < 1) gr.FillSolidRect(x, y, w, h, colour); else gr.FillRoundRect(x, y, w, h, r, r, colour);
    gr.SetSmoothingMode(0);
}
function circle(gr, x, y, d, colour) {
    gr.SetSmoothingMode(4); gr.FillEllipse(x, y, d, d, colour); gr.SetSmoothingMode(0);
}
/** Cat anh vuong giua + resize + bo goc -> GdiBitmap size x size. */
HS.coverBitmap = function (img, size, radius) {
    const side = Math.min(img.Width, img.Height);
    const sq = (img.Width === img.Height) ? img : img.Clone(Math.floor((img.Width - side) / 2), Math.floor((img.Height - side) / 2), side, side);
    const out = sq.Resize(size, size, 7); radius = Math.min(radius, (size - 1) >> 1);      // cung lon hon nua canh thi FillRoundRect bao loi (anh tron co canh chan)
    if (radius > 0) {
        const mask = GX.CreateImage(size, size), g = mask.GetGraphics();
        g.FillSolidRect(0, 0, size, size, 0xffffffff);
        g.SetSmoothingMode(4);
        g.FillRoundRect(0, 0, size - 1, size - 1, radius, radius, 0xff000000);
        mask.ReleaseGraphics(g);
        out.ApplyMask(mask);
    }
    return out;
};
// ---------- Mau bia tren thanh ben va thanh phat ----------
/** Nen pha mau bia, k = 0..1 (0: T.rail). */
HS.tone = function (k) { return mix(T.rail, T.wash, k); };
/** Mau dac cho o chon / re chuot tren nen da pha mau; k = do sang them. */
HS.side = function (k) { return mix(HS.bg.on ? T.base : HS.tone(0.5), mix(RGB(255, 255, 255), T.accent, 0.5), k); };
/** Mau thanh ben o do cao v = 0..1; mep duoi (0.35) gap dung mau dau cua thanh phat. */
HS.sideTone = function (v) { return HS.tone(0.75 - 0.4 * Math.min(1, Math.max(0, v))); };
/** Danh sach cuon mo dan vao nen o mep y (up: mep tren), thay vi cat ngang chu. */
HS.fadeEdge = function (gr, x, y, w, up) {
    const n = 8, s = S(3), H = Math.max(1, window.Height);
    for (let i = 0; i < n; i++) { const yy = up ? y + i * s : y - (i + 1) * s; gr.FillSolidRect(x, yy, w, s, withAlpha(HS.sideTone(yy / H), Math.round(235 * (1 - i / n)))); }
};
/** Mot phan cua dai mau doc chay suot cua so, nen ve tung mang van lien nhau. */
HS.fillSide = function (gr, x, y, w, h) {
    const H = Math.max(1, window.Height), at = v => HS.sideTone(v / H);
    if (w > 0 && h > 0 && !HS.bg.put(gr, x, y, w, h)) gr.FillGradRect(x, y, w, h, 90, at(y), at(y + h), 1);
};
/** Chu goi y canh con tro; '' de an. */
HS.tip = function (s) {
    if (!s && !HS.tipBox) return; const t = HS.tipBox || (HS.tipBox = window.Tooltip); if (t.Text === s) return;
    t.Text = s; if (s) t.Activate(); else t.Deactivate();
};
/** Bong mem duoi bia lon. */
HS.shadow = function (gr, x, y, w, h, r) {
    for (let i = 7; i > 0; i--) { const d = S(i * 2); roundRect(gr, x - d, y - d + S(6), w + 2 * d, h + 2 * d, r + d, RGBA(0, 0, 0, 13)); }
};

// ---------- Chu tren nen doi mau ----------
const CT_INKS = new Map();
function ctInk(key, make) { let c = CT_INKS.get(key); if (c === undefined) { if (CT_INKS.size > 600) CT_INKS.clear(); CT_INKS.set(key, c = make()); } return c; }
/** Chu phu: mau chu pha ngay tu nen bg nen cung sac voi nen, luon du tuong phan. low: mo them mot bac (so thu tu, ten cot). */
function ctDim(bg, low) { if (HS.bg.on && luminance(bg) < HS.bg.topL) bg = HS.bg.top; return ctInk(bg + (low ? 'l' : 'd'), () => { let k = low ? 0.4 : 0.3, c; do c = mix(T.text, bg, k); while (contrast(c, bg) < 5.2 && (k -= 0.04) > 0); return c; }); }
/** Mau nhan dung lam chu tren nen bg: sang them toi khi doc ro. */
function ctAccentOn(bg) { return ctInk(T.accent + 'a' + bg, () => { let k = 0, c = T.accent; while (contrast(c, bg) < 4.8 && (k += 0.08) < 1) c = mix(T.accent, RGB(255, 255, 255), k); return c; }); }

// ---------- Hi-Res ----------
/** Chat luong am thanh tu chuoi TF.quality. hires: '24/96' khi file tu 24 bit tro len, con lai la ''. */
HS.quality = function (s) {
    const p = String(s || '').split('|'), bits = parseInt(p[1], 10) || 0, khz = Math.round((parseInt(p[2], 10) || 0) / 100) / 10, pair = bits && khz ? bits + '/' + khz : '';
    return { hires: bits >= 24 ? pair || String(bits) : '', label: p[0] + (pair ? ' ' + pair : parseInt(p[3], 10) ? ' ' + parseInt(p[3], 10) + ' kbps' : '') };
};
const HR = HS.sized({ FILE: (fb.ProfilePath || '') + 'hiep-streaming\\hires.png' }, () => ({ h: S(32), at: new Map() }));
HS.hiResWidth = function () { return HR.h; };
/** Co chu lon nhat de str vua be ngang w. */
HS.fitFont = function (gr, str, face, w) { let p = 16; while (p > 4 && gr.CalcTextWidth(str, F(p, face)) > w) p -= 0.25; return F(p, face); };
/** Logo Hi-Res Audio goc (hires.png, 336 px, dung tu file SVG tren Wikipedia), thu dan tung nua de net khong bi rang cua. Thieu file: null. */
HR.load = function (s) {
    try { let im = GX.Image(HR.FILE); if (!im) return null; while (im.Width >= 4 * s) im = im.Resize(im.Width >> 1, im.Height >> 1, 7); return im.Resize(s, s, 7); } catch (e) { return null; }
};
/** Ve logo Hi-Res Audio; thieu file anh thi tu ve: o vuong vang, chu den; dai den ben duoi, chu vang. Dung mot lan roi chep. Tra ve be ngang. */
HS.hiRes = function (gr, x, y, size, alpha) {
    const s = size || HR.h; let img = HR.at.get(s) || HR.load(s);
    if (!img) {
        const im = GX.CreateImage(s, s), g = im.GetGraphics(), e = Math.max(1, S(1)), r = S(4), cut = Math.round(s * 0.6), ink = RGB(12, 11, 9);
        roundRect(g, 0, 0, s, s, r, T.gold);
        roundRect(g, e, cut - r, s - 2 * e, s - e - cut + r, r - e, ink);
        g.FillSolidRect(e, cut - r, s - 2 * e, r, T.gold);
        g.SetTextRenderingHint(4);
        // Font nay de chu thap hon giua o chung 0.12 co chu: bot chieu cao hop de keo chu len dung giua moi mang mau
        const a = HS.fitFont(g, 'Hi-Res', 'black', s - S(5)), b = HS.fitFont(g, 'AUDIO', 'bold', s - S(8));
        g.DrawString('Hi-Res', a, ink, -s, 0, 3 * s - 1, cut - Math.round(a.Size * 0.24), SF_CENTER);
        g.DrawString('AUDIO', b, T.gold, -s, cut, 3 * s, s - cut - e - Math.round(b.Size * 0.24), SF_CENTER);
        g.SetTextRenderingHint(0); im.ReleaseGraphics(g); img = im;
    }
    HR.at.set(s, img); gr.DrawImage(img, x, y, s, s, 0, 0, s, s, 0, alpha === undefined ? 255 : alpha);
    return s;
};
/** Logo Hi-Res o goc phai ben duoi cua mot bia vuong canh w. part: phan be ngang bia ma logo chiem; di tung nac 4 de chi giu vai co anh khi keo khung. */
HS.hiResOn = function (gr, x, y, w, alpha, part) {
    const a = alpha === undefined ? 255 : alpha, d = w / HS.scale, s = S(Math.min(44, Math.max(16, 4 * Math.round(d * (part || 0.15) / 4)))), m = Math.max(S(5), Math.min(S(12), Math.round(w * 0.045))), e = S(1), bx = x + w - s - m, by = y + w - s - m;
    if (a <= 0) return; roundRect(gr, bx - e, by - e, s + 2 * e, s + 2 * e, S(2), RGBA(0, 0, 0, Math.round(a * 0.35))); HS.hiRes(gr, bx, by, s, a);
};
/** O thay the khi khong co bia. */
HS.drawNoCover = function (gr, x, y, size, radius) {
    const on = HS.bg.on; roundRect(gr, x, y, size - 1, size - 1, radius, on ? RGBA(255, 255, 255, 24) : mix(T.raised, T.wash, 0.55));          // pha mau dang dung, khong de o xam chet; co hinh nen: mot lop kinh
    icon(gr, ICON.music, Math.max(10, Math.round(size / HS.scale * 0.34)), on ? withAlpha(mix(T.accent, T.text, 0.3), 170) : mix(T.raised, T.accent, 0.62), x, y, size, size);
};
/** Cong tac bat / tat; d: duong kinh nut tron. Menu va nut Group by album dung chung. */
HS.drawSwitch = function (gr, x, y, w, h, d, on, hot) {
    const e = (h - d) >> 1; roundRect(gr, x, y, w, h, h >> 1, on ? (hot ? mix(T.accent, RGB(255, 255, 255), 0.16) : T.accent) : RGBA(255, 255, 255, hot ? 70 : 46)); circle(gr, on ? x + w - d - e : x + e, y + e, d, on ? T.onAccent : T.text);
};
/** Trai tim do ve rieng: emoji cua Windows nga hong cam va nhoe o co nho. on: tim dac mau do; khong thi vien mau colour. */
const HEART = new Map(), HEART_PATH = [[2, 8.5, 2, 12.28, 5.4, 15.36, 10.55, 20.03], [7.5, 3, 4.42, 3, 2, 5.42, 2, 8.5], [12, 5.09, 10.91, 3.81, 9.24, 3, 7.5, 3], [16.5, 3, 14.76, 3, 13.09, 3.81, 12, 5.09], [22, 8.5, 22, 5.42, 19.58, 3, 16.5, 3], [13.45, 20.04, 18.6, 15.36, 22, 12.28, 22, 8.5]];
HS.RED = RGB(255, 71, 94);
/** Diem cua trai tim nam gon trong o n x n, chua le e moi phia. */
function heartPoints(n, e) {
    const k = (n - 2 * e) / 20, dx = n / 2 - 12 * k, dy = n / 2 - 12.17 * k, out = [], put = (px, py) => out.push(px * k + dx, py * k + dy); put(12, 21.35);
    HEART_PATH.forEach(c => { for (let i = c === HEART_PATH[0] ? 0 : 1; i <= 12; i++) { const t = i / 12, u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, g = t * t * t; put(a * c[6] + b * c[4] + d * c[2] + g * c[0], a * c[7] + b * c[5] + d * c[3] + g * c[1]); } });
    return out;
}
function heartImage(n, on, colour) {
    const im = GX.CreateImage(n, n), g = im.GetGraphics();
    if (on) g.FillGradRect(0, -1, n, n + 2, 70, RGB(255, 116, 130), RGB(214, 20, 62), 1); else g.FillSolidRect(0, 0, n, n, colour);
    im.ReleaseGraphics(g);
    const mask = GX.CreateImage(n, n), m = mask.GetGraphics(), t = Math.max(1.4, n * 0.092); m.FillSolidRect(0, 0, n, n, 0xffffffff); m.SetSmoothingMode(4);
    if (on) m.FillPolygon(0xff000000, 0, heartPoints(n, 1)); else m.DrawPolygon(0xff000000, t, heartPoints(n, 1 + t / 2));
    mask.ReleaseGraphics(m); im.ApplyMask(mask); return im;
}
HS.heart = function (gr, on, px, colour, x, y, w, h, grow) {
    const n = S(px) + 2, k = n + (on ? '' : '|' + colour); let im = HEART.get(k);
    if (!im) { if (HEART.size > 40) HEART.clear(); try { im = heartImage(n, on, colour); } catch (e) { console.log('HS heart: ' + e); icon(gr, on ? ICON.heartFull : ICON.heart, px, on ? HS.RED : colour, x, y, w, h); return; } HEART.set(k, im); }
    const d = grow ? Math.round(n * grow) : n; gr.DrawImage(im, x + Math.round((w - d) / 2), y + Math.round((h - d) / 2), d, d, 0, 0, n, n);
};
/** Bia mac dinh cua Favorites, co n px: trai tim do nhu kinh mau, sang tu trong, tren nen do sam. */
HS.heartTile = function (n) {
    const im = GX.CreateImage(n, n); let g = im.GetGraphics(); const e = Math.round(n * 0.62), o = Math.round((n - e) / 2);
    g.FillGradRect(0, -1, n, n + 2, 65, RGB(58, 14, 32), RGB(17, 9, 14), 1); g.SetSmoothingMode(4); g.FillEllipse(o, o, e, e, RGB(142, 24, 56)); g.SetSmoothingMode(0); im.ReleaseGraphics(g);
    try { im.StackBlur(Math.max(2, Math.min(254, Math.round(n * 0.17)))); } catch (x) { console.log('HS heart: ' + x); }
    const d = Math.round(n * 0.58), at = Math.round((n - d) / 2), dy = at + Math.round(n * 0.012), h = heartImage(d, true), p = heartPoints(d, 1); g = im.GetGraphics();
    g.SetSmoothingMode(4); if (n > 80) for (let i = 3; i > 0; i--) g.FillPolygon(RGBA(10, 0, 6, 26), 0, p.map((v, k) => v + (k % 2 ? dy + Math.round(n * 0.012 * i) : at)));
    g.SetSmoothingMode(0); g.DrawImage(h, at, dy, d, d, 0, 0, d, d); g.SetSmoothingMode(4);
    // Vien sang chay quanh, ro nhat o goc tren trai
    const t = Math.max(1, n * 0.011), m = p.length / 2; if (n > 40) for (let i = 0; i < m; i++) { const a = i * 2, b = (i + 1) % m * 2, k = 1 - (p[a] + p[a + 1]) / (1.25 * d); if (k > 0.03) g.DrawLine(at + p[a], dy + p[a + 1], at + p[b], dy + p[b + 1], t, RGBA(255, 255, 255, Math.round(190 * Math.min(1, k)))); }
    g.SetSmoothingMode(0); im.ReleaseGraphics(g); return im;
};

/**
 * Cac file JSON nho cua giao dien. Doc khong ra thi lay ban .bak; khong co nua thi ca lan mo nay KHONG ghi, de khong lay danh muc rong de len du lieu that.
 * .bak chi chep tu noi dung da doc duoc, mot lan truoc lan ghi dau tien.
 */
HS.store = {
    seen: {},       // file -> { old: noi dung da doc duoc, cho chep sang .bak } | { bad: true }
    /** Tra ve null neu file co ma khong doc ra. */
    read(f) { try { const s = utils.ReadTextFile(f, 65001).replace(/^\uFEFF/, ''), o = JSON.parse(s); return o && typeof o === 'object' ? { s, o } : null; } catch (e) { return null; } },
    load(f) {
        const q = this.seen[f] = {}; if (!utils.FileExists(f)) return {};
        const m = this.read(f); if (m) { q.old = m.s; return m.o; }
        const b = utils.FileExists(f + '.bak') ? this.read(f + '.bak') : null; if (b) { console.log('HS store: ' + f + ' is damaged, using the .bak copy'); return b.o; }
        let n = 1; try { n = utils.GetFileSize(f); } catch (e) { } if (n > 0) { q.bad = true; console.log('HS store: cannot read ' + f + ', changes are not saved this time'); } return {};
    },
    /** false: chua ghi duoc. */
    save(f, o) {
        if (!this.seen[f]) this.load(f); const q = this.seen[f]; if (q.bad) return false;
        try { if (q.old) { utils.WriteTextFile(f + '.bak', q.old, false); q.old = ''; } return utils.WriteTextFile(f, JSON.stringify(o), false) !== false; } catch (e) { console.log('HS store: ' + e); return false; }
    }
};

/** Bia cua bai (id: 0 truoc, 1 sau, 2 dia, 4 nghe si) -> Promise<anh | null>. covers.js thay ham nay de dung bia nguoi dung chon. */
HS.art = function (h, id) { return utils.GetAlbumArtAsyncV2(window.ID, h, id, false).then(r => (r && r.image) || null, () => null); };
/**
 * Bia nho cat san tren dia. Bia goc thuong 1500 - 3000 px, giai nen ra 10 - 36 MB; o bia nho thi khong can toi no.
 * Ten file la dau van tay cua nguon (duong dan, co, gio sua), nen doi bia hay ghi lai tag thi tu cat ban moi.
 */
HS.thumb = {
    N: 360, DIR: (fb.ProfilePath || '') + 'hiep-streaming\\thumbs\\', ok: null,
    /** O dia hay thu muc mang khong tra loi (dung ca giao dien vai giay moi lan hoi) -> luc duoc hoi lai. */
    away: new Map(), root(p) { const m = /^(?:file:\/\/)?([a-z]:|\\\\[^\\]+\\[^\\]+)/i.exec(p || ''); return m ? m[1].toLowerCase() : ''; },
    /** File bia nguoi dung da chon cho bai, '' neu khong co. covers.js va look.js gan ham that. */
    own: () => '',
    ready() { if (this.ok === null) { try { if (!utils.FileExists(this.DIR)) utils.CreateFolder(this.DIR); this.ok = utils.FileExists(this.DIR); } catch (e) { this.ok = false; } } return this.ok; },
    hash(s) { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (Math.imul(b, 31) + c) >>> 0; } return a.toString(36) + '-' + b.toString(36); },
    /** Duong dan ban nho cua bia bai h; '' neu khong biet chac nguon (bai tren mang, trong file nen). */
    async file(h) {
        let p = this.own(h); if (!p) { const r = await utils.GetAlbumArtAsyncV2(window.ID, h, 0, false, false, true); p = (r && r.path) || h.Path; }      // anh nhung: no_load khong bao duong dan, nguon la chinh file nhac
        const r = this.root(p), t0 = HS.clock(); if (this.away.get(r) > t0) return ''; let t = 0, n = 0; try { t = p ? utils.GetLastModified(p) : 0; n = t ? utils.GetFileSize(p) : 0; } catch (e) { }
        if (r && !n && HS.clock() - t0 > 200) this.away.set(r, HS.clock() + 60000); return t && n ? this.DIR + this.hash(p.toLowerCase() + '|' + n + '|' + t) + '.jpg' : '';
    },
    /** Bia cua h de ve o co px: ban nho neu du net, khong thi bia goc. */
    async get(h, px) {
        const full = () => { const o = this.own(h); return o ? GX.LoadImageAsyncV2(window.ID, o).then(im => im || HS.art(h, 0), () => HS.art(h, 0)) : HS.art(h, 0); };      // khung khong nap covers.js cung phai thay bia da chon
        if (px > this.N || !this.ready()) return full(); let f = '';
        try { f = await this.file(h); if (f && utils.FileExists(f)) { const im = await GX.LoadImageAsyncV2(window.ID, f); if (im) return im; } } catch (e) { f = ''; }
        const img = await full(); if (!img || !f || Math.min(img.Width, img.Height) < this.N * 1.4) return img;
        const s = HS.shrink(img, this.N); try { s.SaveAs(f, 'image/jpeg'); } catch (e) { console.log('HS thumb: ' + e); } return s;
    },
    MAX: 1500, tidied: false,
    /** Chi nhan file do get o tren tao ra, nam ngay trong thu muc bia nho; ten khac thi khong bao gio dung toi (RemovePath xoa ca thu muc). */
    mine(f) { const D = this.DIR; return /^([a-z]:|\\\\).*\\hiep-streaming\\thumbs\\$/i.test(D) && f.slice(0, D.length).toLowerCase() === D.toLowerCase() && /^[0-9a-z]+-[0-9a-z]+\.jpg$/.test(f.slice(D.length)); },
    /** Kho qua MAX ban thi bo bot ban cu nhat; mot lan moi lan mo, lam tung it mot de khong khung. Bia nao con can thi lan sau tu cat lai. */
    tidy() {
        if (this.tidied) return; this.tidied = true; let l = []; try { l = utils.Glob(this.DIR + '*.jpg').map(String).filter(f => this.mine(f)); } catch (e) { console.log('HS thumb: ' + e); }
        const over = l.length - this.MAX; if (over <= 0) return; const old = []; let i = 0, n = 0;
        const look = () => { for (const to = Math.min(l.length, i + 100); i < to; i++) { let t = 0; try { t = utils.GetLastModified(l[i]); } catch (e) { } if (t > 0) old.push([t, l[i]]); } if (i < l.length) { setTimeout(look, 30); return; } old.sort((a, b) => a[0] - b[0]); old.length = Math.min(old.length, over); drop(); };
        const drop = () => { for (const to = Math.min(old.length, n + 10); n < to; n++) try { utils.RemovePath(old[n][1]); } catch (e) { } if (n < old.length) setTimeout(drop, 50); };
        look();
    }
};
/** Cac bai cung khoa dung chung mot bia: cung thu muc va cung album; bai khong co the album thi rieng tung bai. */
HS.artKey = function (h) { return TF.artKey.EvalWithMetadb(h); };

// ---------- Kho bia (LRU, tai bat dong bo) ----------
class CoverCache {
    /** size/radius tinh bang px that; onReady(key) goi khi mot bia vua tai xong. */
    constructor(size, radius, max, onReady) {
        this.size = size; this.radius = radius; this.max = max; this.onReady = onReady;
        this.map = new Map(); this.queue = []; this.busy = 0; this.prev = null; this.prevT = 0;
    }
    /** Doi co: anh cu van duoc dua ra dung tam (keo gian) toi khi anh dung co tai xong, nen khong nhay o trong. */
    resize(size, radius) {
        if (size === this.size && radius === this.radius) return; const p = this.prev || new Map(); this.map.forEach((b, k) => { if (b !== undefined) p.set(k, b); });
        this.prev = p; this.map = new Map(); this.queue = []; this.size = size; this.radius = radius; clearTimeout(this.prevT); this.prevT = setTimeout(() => { this.prev = null; }, 5000);
    }
    was(key) { return this.prev ? this.prev.get(key) : undefined; }
    /** Tra ve GdiBitmap | null (khong co bia) | undefined (dang tai). */
    get(key, handle) {
        if (this.map.has(key)) {
            const v = this.map.get(key);
            this.map.delete(key); this.map.set(key, v);
            return v === undefined ? this.was(key) : v;
        }
        this.map.set(key, undefined);
        this.queue.push([key, handle]);
        if (this.queue.length > 60) { const old = this.queue.shift(); this.map.delete(old[0]); }
        this._pump();
        return this.was(key);
    }
    /** Xin truoc bia sap can: xep cuoi hang, khong chen ngang bia dang nhin thay. */
    ahead(key, handleFn) {
        if (this.map.has(key) || this.queue.length > 30) return;
        this.map.set(key, undefined); this.queue.unshift([key, handleFn()]); this._pump();
    }
    _pump() {
        while (this.busy < 3 && this.queue.length) {
            const [key, handle] = this.queue.pop();   // moi yeu cau truoc
            this.busy++;
            const done = img => {
                this.busy--;
                let bmp = null;
                try { if (img) bmp = HS.coverBitmap(img, this.size, this.radius); } catch (e) { console.log('HS cover: ' + e); }
                this.map.set(key, bmp); if (this.prev) this.prev.delete(key); if (this.onImage) this.onImage(key, bmp && img);       // do mau tren bia goc: anh thu nho moi co mot khac

                while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
                this.onReady(key);
                this._pump();
            };
            // handle la mot bai, hoac vai bai: lay bia cua bai dau tien co bia
            const l = Array.isArray(handle) ? handle : [handle], next = i => HS.thumb.get(l[i], this.size).then(img => { if (img || i + 1 >= l.length) done(img); else next(i + 1); });
            next(0);
        }
    }
    drop(key) { this.map.delete(key); if (this.prev) this.prev.delete(key); }
    /** Bo cac bia co khoa hop voi test(key). */
    dropIf(test) { [this.map, this.prev].forEach(m => { if (m) Array.from(m.keys()).forEach(k => { if (test(k)) m.delete(k); }); }); }
    clear() { this.map.clear(); this.prev = null; this.queue = []; }
}

// ---------- Hoat hinh ----------
/**
 * Nhip ve co gioi han (60 / 90 / 120 hinh/giay, chon trong menu chinh) de khong ton CPU, GPU theo tan so quet cua man hinh.
 * Can "Use high-resolution timers" cua JSplitter (Advanced Preferences). Tat muc do thi bo dem gio chi dat ~64 nhip/giay,
 * nen quay ve cach cu: moi lan ve xong lai xin ve tiep, bo dem gio chi de du phong.
 */
HS.steady = !!utils.HighResolutionTimersEnabled;
HS.FPS = [['auto', 'Auto, follows GPU load'], [60, '60 fps, lightest'], [90, '90 fps'], [120, '120 fps, smoothest']];
/** auto: visualizer.js do tai GPU roi bao so khung hinh cho moi khung (hs_fpsnow); chua do duoc thi 90. HS.fps luon la so dang dung. */
HS.auto = String(window.GetProperty('HS.Frame rate', 'auto')) === 'auto';
HS.fps = HS.auto ? 90 : +window.GetProperty('HS.Frame rate', 'auto'); if (!HS.FPS.some(z => z[0] === HS.fps)) HS.fps = 90;
/** Doi sac do cua mau c di deg do, keo do sang ve phia trang (up > 0). Mau xam thi giu nguyen sac. */
HS.shade = function (c, deg, up) { const [r, g, b] = toRGB(c), [h, s, l] = rgbToHsl(r, g, b); return hslToColour((h + deg / 360 + 1) % 1, s, up >= 0 ? l + (1 - l) * up : l * (1 + up)); };
HS.setFps = function (v) { HS.auto = v === 'auto'; window.SetProperty('HS.Frame rate', v); HS.useFps(HS.auto ? 90 : v); };
HS.useFps = function (n) { HS.fps = n; HS.frameMs = HS.steady ? Math.round(1000 / n) : 15; HS.host.emit('fps'); };
HS.frameMs = HS.steady ? Math.round(1000 / HS.fps) : 15;
HS.anim = { list: new Map(), timer: 0, last: 0 };
/** step(dt giay) tra ve true khi con chay. */
HS.animate = function (key, step) {
    const A = HS.anim; if (!A.list.size) A.last = HS.clock();
    A.list.set(key, step);
    if (!A.timer) A.timer = HS.steady ? setInterval(() => HS.stepAnim(), HS.frameMs) : setInterval(() => { if (HS.clock() - A.last > 24 || !A.painted) HS.stepAnim(0.016); A.painted = false; }, 15);
};
HS.stopAnim = function (key) { const A = HS.anim; A.list.delete(key); if (!A.list.size && A.timer) { clearInterval(A.timer); A.timer = 0; } };
HS.stepAnim = function (dt) {
    const A = HS.anim, t = HS.clock();
    if (dt === undefined) dt = Math.min(0.05, Math.max(0, (t - A.last) / 1000));
    A.last = t;
    Array.from(A.list.keys()).forEach(k => { const f = A.list.get(k); let on = false; try { on = f && f(dt); } catch (e) { console.log('HS anim: ' + e); } if (!on && A.list.get(k) === f) HS.stopAnim(k); });
};
/** Ba do dai chung (giay): quick = nut va khung phu, list = danh sach, track = doi bai. Mot kieu di: nhanh luc dau, em luc cuoi. */
HS.PACE = { quick: 0.14, list: 0.18, track: 0.35 };
/** "Animation effects" cua Windows dang tat: moi buoc chuyen toi thang dich, chi cuon va visualizer van chay. Doc luc mo foobar; khong doc duoc thi coi nhu dang bat. */
HS.calm = (() => { try { const b = Array.from(new ActiveXObject('WScript.Shell').RegRead('HKCU\\Control Panel\\Desktop\\UserPreferencesMask')); return b.length > 4 && !(b[4] & 2); } catch (e) { return false; } })();
/** Goi fn(e) voi e di tu 0 toi 1, lan cuoi luon dung 1. fn tra ve false: bo giua chung. HS.calm: goi fn(1) ngay tai cho. */
HS.tween = function (key, sec, fn) {
    if (HS.calm) { HS.stopAnim(key); fn(1); return; } let k = 0;
    HS.animate(key, dt => { k = Math.min(1, k + dt / sec); return fn(k < 1 ? 1 - Math.pow(1 - k, 3) : 1) !== false && k < 1; });
};

// ---------- Tieu de ----------
/** Bai YouTube: %codec% va ten file cua no chi la khuc duoi cua link. */
const YT_TF = '$strstr(%path%,\'youtube.com/watch\')';
const TF = {
    title: fb.TitleFormat('%title%'),
    artist: fb.TitleFormat('[%artist%]'),
    album: fb.TitleFormat('[%album%]'),
    length: fb.TitleFormat('[%length%]'),
    folder: fb.TitleFormat('$directory_path(%path%)'),
    folderName: fb.TitleFormat('$directory(%path%)'),
    artKey: fb.TitleFormat('$directory_path(%path%)|$if(' + YT_TF + ',%path%,$if2(%album%,%filename_ext%))'),
    quality: fb.TitleFormat('$if(' + YT_TF + ',YouTube|||,%codec%|[%__bitspersample%]|[%samplerate%]|[%bitrate%])'),
    tech: fb.TitleFormat('$if(' + YT_TF + ',YouTube,%codec%)[  %bitrate% kbps][  $div(%samplerate%,1000).$div($mod(%samplerate%,1000),100) kHz]')
};

// ---------- YouTube (youtube.js lo phan tim va phat, o khung giua) ----------
HS.yt = {
    PROP: 'HS.YouTube', KEY: 'www.youtube.com|', now: null,        // now: bai dang duoc mo { key, t0, est }
    /** Co plugin foo_youtube. Khong co thi khong cho nao trong giao dien nhac toi YouTube. */
    has: (() => { try { return !!utils.CheckComponent('foo_youtube', true); } catch (e) { return false; } })(),
    get on() { return this.has && this.want; }, want: window.GetProperty('HS.YouTube', true) !== false,
    set(on) { this.want = on; window.SetProperty(this.PROP, on); HS.host.emit('ytset'); },
    is(h) { return !!h && /^(fy\+)?https?:\/\/(www\.)?youtube\.com\/watch/i.test(h.RawPath); },
    id(h) { const m = h && /[?&]v=([\w-]{11})/.exec(h.RawPath); return m ? m[1] : ''; },
    page(h) { return 'https://www.youtube.com/watch?v=' + this.id(h); },
    /** Khoa bia nay la cua bai YouTube? */
    mine(key) { return !!key && key.lastIndexOf(this.KEY, 0) === 0; },
    MARK: 15, RED: RGB(255, 0, 0),
    /** Dau nho cho bai YouTube: o bo tron co tam giac phat, cung mau voi chu ben canh. */
    mark(gr, colour, x, y, h, m, tri) {
        const w = Math.round(S(this.MARK) * (m || 1)), k = Math.round(S(11) * (m || 1)), t = y + Math.round((h - k) / 2), cx = x + w / 2, cy = t + k / 2, r = k * 0.27; roundRect(gr, x, t, w, k, Math.round(S(3) * (m || 1)), colour);
        gr.SetSmoothingMode(4); gr.FillPolygon(tri || T.rail, 0, [cx - r * 0.7, cy - r, cx - r * 0.7, cy + r, cx + r * 1.1, cy]); gr.SetSmoothingMode(0);
    },
    /** Logo YouTube mau do, cho nut tim va tieu de phan ket qua. */
    logo(gr, x, y, h, m) { this.mark(gr, this.RED, x, y, h, m, RGB(255, 255, 255)); },
    /** Da mo duoc bao nhieu phan (0-1): theo thoi gian nhung lan truoc, cham dan chu khong bao gio day truoc khi xong. */
    part() { const n = this.now; if (!n) return 0; const e = HS.clock() - n.t0; return e < n.est ? 0.9 * e / n.est : 0.9 + 0.09 * (1 - Math.exp((n.est - e) / 6000)); },
    left() { const n = this.now, s = n ? Math.ceil((n.est - (HS.clock() - n.t0)) / 1000) : 0; return s > 1 ? 'Opening, about ' + s + ' seconds' : 'Almost there'; },
    /** Vong tien do o giua hop, mau nhan theo bia. */
    ring(gr, x, y, w, h) {
        const r = S(8), cx = x + w / 2, cy = y + h / 2, n = 40, to = Math.max(1, Math.round(n * this.part())), line = (m, c) => { const p = []; for (let i = 0; i <= m; i++) { const a = i / n * 2 * Math.PI - Math.PI / 2; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); } gr.DrawLines(c, Math.max(1.5, S(2)), p); };
        gr.SetSmoothingMode(4); line(n, RGBA(255, 255, 255, 46)); line(to, T.accent); gr.SetSmoothingMode(0);
    }
};
function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
    const p = n => (n < 10 ? '0' : '') + n;
    return h ? h + ':' + p(m) + ':' + p(s) : m + ':' + p(s);
}

// ---------- Component ----------
class Component {
    constructor() { this.x = 0; this.y = 0; this.w = 0; this.h = 0; }
    setBounds(x, y, w, h) { this.x = x; this.y = y; this.w = w; this.h = h; this.layout(); }
    hit(x, y) { return x >= this.x && x < this.x + this.w && y >= this.y && y < this.y + this.h; }
    repaint() { window.RepaintRect(this.x, this.y, this.w, this.h); }
    layout() { }
    /** Ty le vua doi f lan (S() da la so moi, setBounds se goi ngay sau): bo nhung gi da do hay da ve san theo ty le cu. */
    rescale(f) { if (this.scroll instanceof Scroller) this.scroll.scale(f); }
    paint(gr) { }
    move(x, y, mask) { }
    leave() { }
    down(x, y, mask) { }
    up(x, y, mask) { }
    dbl(x, y, mask) { }
    rightUp(x, y, mask) { }
    wheel(step, x, y) { }
    /** Phan cuon duoc bang chuot giua (Scroller) hoac null. */
    panner() { return this.scroll instanceof Scroller ? this.scroll : null; }
    keyDown(vk) { }
    char(code) { }
    focus(on) { }
    dragLeave() { }
    event(name, a, b, c) { }
}
function inBox(b, x, y) { return !!b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h; }

/** Thanh cuon manh, tu an; cuon muot. Dung trong moi danh sach. */
class Scroller {
    constructor(owner) { this.owner = owner; this.pos = 0; this.target = 0; this.content = 0; this.view = 0; this.vel = 0; this.moving = false; this.dragging = false; this.hot = false; this.box = { x: 0, y: 0, w: 0, h: 0 }; }
    set(content, view, box) { this.content = content; this.view = view; this.box = box; this.to(this.target, true); }
    get max() { return Math.max(0, this.content - this.view); }
    /** Lo xo tat dan toi han: tang toc va dung deu em, doi dich giua chung khong bi khung. */
    to(v, instant) {
        this.target = Math.round(Math.min(this.max, Math.max(0, v)));
        if (instant) { this.pos = this.target; this.vel = 0; if (this.moving) { this.moving = false; HS.stopAnim(this); } return; }
        if (this.moving || this.pos === this.target) return;
        this.moving = true; this.vel = 0;
        HS.animate(this, dt => {
            const w = this.stiff || 20, was = this.offset, x = this.pos - this.target, e = Math.exp(-w * dt), n = (this.vel + w * x) * dt;
            this.pos = this.target + (x + n) * e; this.vel = (this.vel - w * n) * e;
            if (Math.abs(this.pos - this.target) < 0.5 && Math.abs(this.vel) < 30) { this.pos = this.target; this.vel = 0; this.moving = false; }
            if (this.offset !== was || !this.moving) this.owner.repaint();       // chua nhich du mot px thi hinh y nguyen; buoc cuoi luon ve: danh sach doi cuon xong moi nap bia
            return this.moving;
        });
        this.owner.repaint();
    }
    by(d) { this.to(this.target + d); }
    /** Giao dien vua to nho f lan: giu dung cho dang cuon. */
    scale(f) { this.pos *= f; this.target = Math.round(this.target * f); this.vel *= f; this.content *= f; this.view *= f; if (!this.moving) this.pos = this.target; }
    get offset() { return Math.round(this.pos); }
    thumb() {
        if (this.max <= 0) return null;
        const h = Math.max(S(36), Math.round(this.box.h * this.view / this.content));
        return { x: this.box.x, y: this.box.y + Math.round((this.box.h - h) * (this.pos / this.max)), w: this.box.w, h };
    }
    paint(gr) {
        const t = this.thumb(); if (!t) return;
        const on = this.hot || this.dragging, w = on ? S(8) : S(4);
        roundRect(gr, t.x + t.w - w - S(3), t.y + S(2), w, t.h - S(4), Math.floor(w / 2), RGBA(255, 255, 255, on ? 110 : 50));
    }
    down(x, y) {
        const t = this.thumb(); if (!t || !inBox(this.box, x, y)) return false;
        if (!inBox(t, x, y)) this.to((y - this.box.y - t.h / 2) / (this.box.h - t.h) * this.max, true);
        this.dragging = true; this.grab = y - this.thumb().y; this.owner.repaint(); return true;
    }
    move(x, y) {
        if (this.dragging) { const t = this.thumb(); if (t) this.to((y - this.grab - this.box.y) / Math.max(1, this.box.h - t.h) * this.max, true); this.owner.repaint(); return true; }
        const h = this.max > 0 && inBox(this.box, x, y); if (h !== this.hot) { this.hot = h; this.owner.repaint(); } return h;
    }
    up() { if (!this.dragging) return false; this.dragging = false; this.owner.repaint(); return true; }
}

/** Tu khoa w co mo dau mot tu nao trong hay khong ("ha" khop "Ha Anh", khong khop "Thanh"). Han, kana, Hangul viet lien khong co dau cach: khop o bat ky dau (0x1100-0x11ff la Hangul da tach); dau ngoac, dau cham tu 0x2000 cung la cho bat dau tu. */
HS.hasWord = function (hay, w) {
    for (let i = hay.indexOf(w); i >= 0; i = hay.indexOf(w, i + 1)) {
        const c = i ? hay.charCodeAt(i - 1) : 0;
        if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || (c > 0xbf && c < 0x2000 && !(c >= 0x1100 && c < 0x1200)))) return true;
    }
    return false;
};

/** Chep chuoi vao clipboard. */
HS.copyText = function (s) {
    try { utils.SetClipboardText(String(s)); return true; }
    catch (e) { console.log('HS copy: ' + e); return false; }
};

// ---------- Trang thai chung ----------
/** Bai dang phat. img: bia da thu nho theo HS.artKeep (hoac null). */
HS.now = { handle: null, title: '', artist: '', album: '', tech: '', img: null };
/** Dieu huong: view = 'playlist' | 'albums' | 'album' | 'folder' (folder = duong dan tuong doi trong thu vien, phan cach '\\') ; album = {key,name,artist,items} ; query = chuoi tim kiem ; near = tim bang phim tat: playlist dang mo truoc, roi moi toi thu vien. */
HS.nav = { view: 'playlist', album: null, query: '', folder: '' };
HS.go = function (view, extra) {
    HS.nav = Object.assign({}, HS.nav, { view }, extra || {}); if (view !== 'album' || (extra && 'album' in extra && !extra.via)) HS.nav.via = null;       // via: nghe si vua xem truoc khi mo album
    HS.host.emit('nav');
    // Thanh ben va noi dung nam o hai panel rieng: chi gui du lieu don gian.
    window.NotifyOthers('hs_nav', JSON.stringify({ view: HS.nav.view, query: HS.nav.query, folder: HS.nav.folder, near: !!HS.nav.near }));
};
/** 1 track, 1,024 tracks */
HS.tracks = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ',') + (n === 1 ? ' track' : ' tracks'); };
/** Handle nhan tu panel khac chet ngay khi panel do don rac; chep qua danh sach cua minh de co ban rieng. */
HS.ownHandle = function (h) { if (!h) return null; const l = fb.CreateHandleList(); l.Add(h); return l.Count ? l[0] : null; };
function on_notify_data(name, info) {
    if (HS.menuNotice && HS.menuNotice(name, info)) return;
    if (name === 'hs_peek') { HS.host.emit('peek', HS.ownHandle(info)); return; }
    if (name === 'hs_journal') {
        if (!HS.journal) return;
        const j = JSON.parse(info); HS.journal.past = j.past; HS.journal.next = j.next;
        if (j.toast) HS.host.emit('toast', j.toast);
        return;
    }
    if (name === 'hs_cover') { if (typeof COV !== 'undefined') COV.received(info); else { const [k, , quiet] = JSON.parse(info); if (!quiet) HS.host.emit('cover', k); } return; }
    if (name === 'hs_view') { HS.host.emit('view', HS.ownHandle(info)); return; }
    if (name === 'hs_pick') { HS.host.emit('pick', HS.ownHandle(info)); return; }
    if (name === 'hs_autocover') { if (typeof COV !== 'undefined') COV.setAuto(!!info); return; }
    if (name === 'hs_ytplay') { if (typeof YT !== 'undefined') YT.playRow(...JSON.parse(info)); return; }
    if (name === 'hs_ytstop') { if (HS.yt.now) YT.cancel(); return; }
    if (name === 'hs_yt') { HS.yt.set(!!info); return; }
    if (name === 'hs_autodr') { HS.host.emit('autodr', info); return; }
    if (name.indexOf('hs_lyr') === 0) { if (HS.lyricsNote) HS.lyricsNote(name, info); return; }
    if (name.indexOf('hs_tint') === 0) { HS.tintNote(name, info); return; }
    if (name === 'hs_back') { if (HS.hist) HS.hist.go(+info); return; }
    if (name === 'hs_out') { if (HS.out) HS.out.learn(JSON.parse(info)); return; }
    if (name === 'hs_fps') { HS.setFps(info === 'auto' ? info : +info || 90); return; }
    if (name === 'hs_toast') { HS.host.emit('toast', { text: String(info) }); return; }
    if (name === 'hs_find') { HS.host.emit('findkey', +info); return; }
    if (name === 'hs_findbox') { if (HS.findHere) HS.findHere(true); return; }
    if (name === 'hs_typekey' || name === 'hs_typechar' || name === 'hs_typeend') { if (HS.findHere) HS.host.emit(name.slice(3), +info); return; }
    if (name === 'hs_typeoff') { HS.relay.off(); return; }
    if (name === 'hs_prev') { HS.host.emit('prev'); return; }
    if (name === 'hs_autoq') { HS.autoQ = !!info; HS.host.emit('queue'); return; }
    if (name === 'hs_fav') { if (HS.fav) { HS.fav.id = info; HS.fav.at = -2; HS.fav.set = null; window.Repaint(); } return; }
    if (name === 'hs_open') { HS.host.emit('open', info); return; }
    if (name === 'hs_locate') { HS.host.emit('locate'); return; }
    if (name === 'hs_queue') { HS.host.emit('queueview'); return; }
    if (name === 'hs_queueon') { HS.host.emit('queueon', !!info); return; }
    if (name === 'hs_fpsnow') { if (HS.auto) HS.useFps(+info || 90); return; }
    if (name === 'hs_zoom') { HS.setZoom(+info); return; }
    if (name === 'hs_keys') { HS.keys.use(String(info)); window.SetProperty(HS.keys.PROP, HS.keys.text()); return; }      // khung nao cung tu nho, khoi dong lai van con
    if (name === 'hs_sleep') { HS.sleep.learn(info); return; }
    if (name === 'hs_act') { HS.host.emit('act', String(info)); return; }
    if (name === 'hs_text') { HS.setText(String(info)); return; }
    if (name === 'hs_frame') { HS.frame.set(String(info)); return; }
    if (name === 'hs_geo' || name === 'hs_geoask') { HS.frame.note(name, info); return; }
    if (name === 'hs_visfold') { HS.host.emit('visfold', info); return; }
    if (name === 'hs_scroll') { HS.host.emit('listscroll', info); return; }
    if (name === 'hs_bg') { HS.bg.use(JSON.parse(info)); return; }
    if (name === 'hs_face') { HS.setFace(String(info)); return; }
    if (name === 'hs_look') { if (HS.look) HS.look.received(info); return; }
    if (name === 'hs_scale') { HS.setUnit(+info); return; }
    if (name === 'hs_reload') { window.SetProperty(SCREENS.prop, +info); setTimeout(() => window.Reload(), 0); return; }
    if (name === 'hs_drag') { HS.dragName = String(info || ''); return; }
    if (name === 'hs_dragwhole') { HS.dragWhole = +info; return; }
    if (name === 'hs_dragon') { if (HS.dragLive && !info) HS.dragOff = Date.now(); HS.dragLive = !!info; return; }
    if (name === 'hs_dragask') { if (HS.dragItems) { window.NotifyOthers('hs_dragfrom', JSON.stringify({ pl: HS.dragFromPl, at: HS.dragAt || [] })); window.NotifyOthers('hs_dragitems', HS.dragItems); } return; }
    if (name === 'hs_dragfrom') { HS.dragFrom = JSON.parse(info); return; }
    if (name === 'hs_flick') { if (!info) { HS.flick = null; clearTimeout(HS.flickT); } else if (HS.dragSeen()) window.NotifyOthers('hs_flick', false); else HS.flick = { t: HS.clock(), src: false, up: false }; return; }
    if (name === 'hs_dragitems') { if (HS.flickPut) { const f = HS.flickPut; HS.flickPut = null; f(info); return; } HS.host.emit('dragitems', info, HS.dragFrom); return; }
    if (name === 'hs_queuefrom') { HS.host.emit('queuefrom', info, HS.dragFrom); return; }
    if (name === 'hs_queuedrop') { HS.host.emit('queuedrop'); return; }
    if (name === 'hs_dragwheel') { HS.dragWheel(+info); return; }
    if (name !== 'hs_nav') return;
    try {
        const n = JSON.parse(info);
        HS.nav = Object.assign({}, HS.nav, n);
        if (n.view !== 'album') HS.nav.album = null;
        HS.host.emit('nav');
    } catch (e) { console.log('HS nav: ' + e); }
}

/** Dong bao nho: chi khung giua co cho hien (undo.js), khung khac nho no. */
HS.say = function (s) { HS.host.emit('toast', { text: s }); window.NotifyOthers('hs_toast', s); };
/** Xep bai thu i va moi bai sau no len dau hang doi (upnext.js lam). pl: playlist chua list, -1 neu khong phai playlist. Bai i dang phat thi bat dau tu bai ke. */
HS.queueFrom = function (list, i, pl) {
    const loc = fb.IsPlaying && pl >= 0 ? plman.GetPlayingItemLocation() : null; if (loc && loc.IsValid && loc.PlaylistIndex === pl && loc.PlaylistItemIndex === i && i + 1 < list.Count) i++;
    const out = fb.CreateHandleList(), at = []; for (let k = i; k < list.Count; k++) { out.Add(list[k]); at.push(k); }
    window.NotifyOthers('hs_dragfrom', JSON.stringify({ pl, at: pl >= 0 ? at : [] })); window.NotifyOthers('hs_queuefrom', out);
};
/** Phat bai i cua playlist pl tu khung bat ky. Bai YouTube thi nho khung giua mo san roi moi phat (youtube.js), nhac dang nghe khong bi ngat. */
HS.playRow = function (pl, i) {
    const l = HS.yt.has ? plman.GetPlaylistItems(pl) : null; if (l && i < l.Count && HS.yt.is(l[i])) window.NotifyOthers('hs_ytplay', JSON.stringify([pl, i])); else plman.ExecutePlaylistDefaultAction(pl, i);
};
/** Xem bia co lon o khung giua; goi lai voi cung bia do thi dong. */
HS.viewCover = function (h) { if (!h) return; if (HS.menuHost) HS.host.emit('view', h); else window.NotifyOthers('hs_view', h); };
/** Nhay ve dung playlist va dung bai dang phat (content.js, toPlaying). */
HS.locate = function () { HS.peek(null); window.NotifyOthers('hs_locate', ''); };
/** Xem thong tin mot bai ma khong phat no (handle, hoac null de ve bai dang phat). */
HS.peek = function (h) { window.NotifyOthers('hs_peek', h); };

// ---------- Keo tha ----------
HS.dragName = '';       // ten thu muc / album dang keo, de dat ten playlist moi
HS.dragLive = false;    // dang keo bai tu mot khung nao do cua giao dien
HS.dragOff = 0;         // luc vua het keo
/** Nhac cua giao dien nay dang duoc keo, hoac vua tha: foobar bao ket thuc keo TRUOC khi khung dich nhan on_drag_drop. */
HS.dragMine = function () { return HS.dragLive || Date.now() - HS.dragOff < 1500; };
HS.dragWhole = -1;      // khung khac dang keo TRON playlist nay (chi so), -1 neu khong
HS.dragPl = -1;         // playlist nguon neu dang keo bai ngay trong panel nay
HS.dragItems = null;     // cac bai dang keo tu panel nay; khung hang doi hoi xin khi tha vao do (hs_dragask)
HS.dragAt = null;        // vi tri cua chung trong playlist HS.dragPl
/** Hinh di theo con tro. Co bai YouTube thi KHONG de foobar2000 tu lay bia: no dung ca giao dien cho plugin len mang (10 giay moi lan keo); dung bia nho dang co san. */
HS.dragLook = function (items) {
    const o = { show_text: true, use_album_art: true, use_theming: true }; if (!HS.yt.has) return o;
    const at = TF.folder.EvalWithMetadbs(items).indexOf('www.youtube.com'); if (at < 0) return o; o.use_album_art = false;
    const key = HS.artKey(items[at]); HS.host.items.forEach(c => [c.covers, c.thumbs].forEach(k => { const im = k && k.map && k.map.get(key); if (im && !o.custom_image) o.custom_image = im; })); return o;
};
/** Keo cac bai ra ngoai. Lenh nay chi tra ve khi da tha chuot. */
HS.startDrag = function (items, name, pl, at) {
    if (!items || !items.Count) return;
    HS.uncross(); HS.dragName = name || ''; HS.dragPl = pl === undefined ? -1 : pl; HS.dragFromPl = HS.dragPl; HS.dragItems = items; HS.dragAt = at || null;
    window.NotifyOthers('hs_dragwhole', HS.dragPl >= 0 && at && at.length === plman.PlaylistItemCount(HS.dragPl) ? HS.dragPl : -1);
    window.NotifyOthers('hs_drag', HS.dragName); HS.dragLive = true; window.NotifyOthers('hs_dragon', true);
    const t = HS.clock(), down = utils.IsKeyPressed(1) || utils.IsKeyPressed(2); let r = 0; HS.dragOk = false; HS.flick = HS.flickPut = null;        // 2: nguoi thuan tay trai doi nut chuot
    if (down) { HS.wheelHelp(); try { r = fb.DoDragDrop(window.ID, items, 1 | 4, HS.dragLook(items)); } catch (e) { r = 1; console.log('HS drag: ' + e); } }
    if (!down || (!r && HS.clock() - t < 700 && !HS.dragSeen() && !utils.IsKeyPressed(0x1B) && !utils.IsKeyPressed(1) && !utils.IsKeyPressed(2))) { HS.flick = { t: HS.clock(), src: true, up: !down }; if (down) window.NotifyOthers('hs_flick', true); }
    HS.host.captured = null; HS.dragLive = false; window.NotifyOthers('hs_dragon', false);
    // on_drag_drop cua chinh panel nay co the chay sau DoDragDrop
    setTimeout(() => { HS.dragName = ''; if (HS.dragItems === items) HS.dragPl = -1; window.NotifyOthers('hs_drag', ''); HS.host.dragEnd(); }, 300);
    setTimeout(() => { if (HS.dragItems === items) HS.dragItems = HS.dragAt = null; }, 2000);        // khung hang doi co the hoi xin sau khi da tha
};
/**
 * Keo that nhanh: nut chuot nha ra truoc khi co khung nao kip bao "tha duoc" thi JSplitter huy cu keo, khong goi on_drag_drop.
 * Khi do tu tha giup tai cho chuot vua nha: khung nao thay chuot truoc tien (trong 220 ms) thi nhan. up: con doi tin nha chuot cua chinh khung nay.
 */
HS.flick = null; HS.flickT = 0; HS.flickPut = null; HS.dragOk = false; HS.droppedAt = -1e9;
/** Khung nay dang (hoac vua) nhan cu keo theo cach thuong. */
HS.dragSeen = function () { return HS.dragOk || HS.clock() - HS.droppedAt < 700; };
/** Chuot vua hien ra o (x, y) cua khung nay. true: da nhan lam cho tha. */
HS.flickAt = function (x, y, up) {
    const f = HS.flick; if (!f) return false; if (HS.clock() - f.t > 220) { HS.flick = null; return false; } if (f.up && !up) return true;
    if (x < 0 || y < 0 || x >= window.Width || y >= window.Height) { if (f.up) { f.up = false; f.t = HS.clock(); window.NotifyOthers('hs_flick', true); } return true; }      // nha o khung khac
    HS.flick = null; window.NotifyOthers('hs_flick', false); clearTimeout(HS.flickT); HS.flickT = setTimeout(() => HS.flickDrop(x, y, f.src), 30); return true;        // cho mot nhip: khung khac co the bao da nhan roi
};
HS.flickDrop = function (x, y, src) {
    const H = HS.host, act = () => ({ Effect: 1, IsInternal: src, Text: '', Playlist: -1, Base: 0, ToSelect: false }), a = act(), d = act();
    H.dragAt(a, x, y); if (!a.Effect) { H.dragEnd(); HS.dragOk = false; return; } H.dragAt(d, x, y, true); if (!d.Effect || d.Playlist < 0) return;      // Effect 0: khung do da tu lam (doi cho, hang doi)
    const put = l => { if (l && l.Count) plman.InsertPlaylistItems(d.Playlist, d.Base, l, d.ToSelect); };
    if (src) put(HS.dragItems); else { HS.flickPut = put; window.NotifyOthers('hs_dragask', ''); }
};
/** Trong luc keo tha, Windows giu con lan khong bao cho foobar. wheel.ps1 chay ngam, nghe con lan roi chuyen vao khung duoi con tro; tu thoat khi nha chuot. */
HS.wheelHelp = function () {
    const dir = (fb.ProfilePath || '') + 'hiep-streaming';
    try { utils.RunCmdAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', dir + '\\wheel.ps1'], dir, 0, 100000); } catch (e) { console.log('HS wheel: ' + e); }
};
/** Ghi vao nhat ky hoan tac (undo.js), neu panel co nap. */
HS.note = function (e, text) { if (HS.did) HS.did(e, text); };
HS.noteItems = function (pl, text) { HS.note({ k: 'items', id: HS.plId ? HS.plId(pl) : '' }, text); };
HS.canAdd = function (pl) { return pl >= 0 && pl < plman.PlaylistCount && (plman.GetPlaylistLockedActions(pl) || []).indexOf('AddItems') < 0; };
/** Cho tha: chep (hoac link, vai chuong trinh chi cho link). */
HS.allowDrop = function (a, label) { a.Effect = (a.Effect & 1) || (a.Effect & 4); a.Text = label; };
/**
 * Tu cuon khi dang keo do o sat mep. Windows goi on_drag_over rat day (ke ca khi chuot dung yen) nen phai tinh theo thoi gian, khong theo so lan goi.
 * Cho mot nhip roi moi cuon, cang sat mep cang nhanh. st: doi tuong nho trang thai, dung lai giua cac lan goi.
 */
HS.edgeScroll = function (st, scroll, y, top, bottom, edge, row) {
    const up = top + edge - y, down = y - (bottom - edge), dir = up > 0 ? -1 : down > 0 ? 1 : 0, now = Date.now();
    if (!dir || (dir < 0 ? scroll.target <= 0 : scroll.target >= scroll.max)) { st.dir = 0; return; }
    if (st.dir !== dir || now - st.last > 400) { st.dir = dir; st.since = st.last = now; st.part = 0; return; }
    const dt = Math.min(0.1, (now - st.last) / 1000); st.last = now;
    if (now - st.since < 350) return;
    const deep = Math.min(1, Math.max(up, down) / edge);
    st.part += dir * row * (1.5 + 5.5 * deep * deep) * dt;
    const d = Math.trunc(st.part); if (d) { st.part -= d; scroll.by(d); }
};
/** Nhan tha: foobar tu doc file / thu muc va chen vao playlist pl tai vi tri base. */
/** fresh: playlist nay vua duoc tao rieng cho lan tha nay. */
HS.takeDrop = function (a, pl, base, select, fresh) {
    plman.UndoBackup(pl);
    if (select) plman.ClearPlaylistSelection(pl);
    const name = plman.GetPlaylistName(pl);
    HS.note(fresh ? { k: 'create', id: HS.plId ? HS.plId(pl) : '' } : { k: 'items', id: HS.plId ? HS.plId(pl) : '', was: HS.plMark ? HS.plMark(pl) : '' }, fresh ? 'Created playlist “' + name + '”' : 'Added music to “' + name + '”');
    a.Playlist = pl; a.Base = base; a.ToSelect = !!select; a.Effect = (a.Effect & 1) || (a.Effect & 4);
};

// ---------- Khung cua so ----------
HS.chrome = !!fb.Window && window.InstanceType === 1;       // tu ve thanh tieu de (chi Default UI)
HS.sized(HS, () => ({ TOP: HS.chrome ? S(44) : S(24) }));                         // cho trong tren cung danh cho nut cua so
HS.useChrome = function () {
    if (!HS.chrome) return;
    try { fb.Window.MainMenuHidden = true; fb.Window.StatusBarHidden = true; fb.Window.FrameStyle = 1; } catch (e) { console.log('HS chrome: ' + e); }
};
/** Giu panel trong khoang nay (px thiet ke) du cua so to nho hay doi man hinh. */
HS.lockSize = function (o) { HS.locked = o; try { Object.keys(o).forEach(k => { window[k] = S(o[k] + HS.frame.pad(/Width/.test(k))); }); } catch (e) { console.log('HS size: ' + e); } };

let artTicket = 0;
/** Canh ngan cua ban sao bia bai dang phat ma panel nay giu lai (px thiet ke). 0: panel khong ve bia do, chi can mau. Anh goc co the ton 25 MB moi panel nen khong giu. */
HS.artKeep = 840;
HS.shrink = function (img, side) { const f = side / Math.min(img.Width, img.Height); return f >= 1 ? img : img.Resize(Math.max(1, Math.round(img.Width * f)), Math.max(1, Math.round(img.Height * f)), 7); };
/** Vua phong to giao dien: lay lai ban bia lon hon (mau giu nguyen, khong bao la doi bai). */
HS.artAgain = function () {
    const h = HS.now.handle, id = artTicket; if (!HS.artKeep || !h || !HS.now.img) return;
    HS.art(h, 0).then(img => { if (id !== artTicket || !img) return; try { HS.now.img = HS.shrink(img, S(HS.artKeep)); } catch (e) { return; } HS.host.emit('art'); }, () => { });
};
/** Doi mau ca giao dien, troi dan sang mau moi (soft). */
HS.setTint = function (accent, wash, soft, grid) {
    const put = (a, w) => { T.accent = a; HS.wash = w; T.wash = w = HS.frame.on ? mix(w, RGB(9, 9, 11), 0.42) : w; T.base = HS.bg.base(w); T.raised = mix(RAISED, w, 0.14); T.onAccent = luminance(a) > 0.3 ? RGB(10, 10, 11) : RGB(255, 255, 255); };
    const a0 = T.accent, w0 = HS.wash || T.wash, X = HS.frame, g0 = X.grid; grid = grid || g0; HS.stopAnim('tint');
    if (!soft || !HS.seen() || (a0 === accent && w0 === wash && String(g0) === String(grid))) { put(accent, wash); X.put(grid); return; }
    HS.tween('tint', HS.PACE.track, e => {
        if (e < 1) put(mix(a0, accent, e), mix(w0, wash, e)); else put(accent, wash);
        X.put(e < 1 && g0 && grid ? grid.map((c, i) => mix(g0[i], c, e)) : grid);
        HS.host.emit('tint'); window.Repaint();
    });
};
/**
 * Mau bia chi can tinh mot lan: khung Dang phat (HS.tintOwner) giai nen bia, tinh mau roi bao cac khung chi can mau (HS.tintShared).
 * Truoc day khung nao cung tu giai nen bia goc, moi lan sang bai ton them toi vai chuc MB moi khung. Qua 1.5 giay khong co tin thi khung do tu tinh.
 */
HS.tintOwner = HS.tintShared = false; HS.tintMemo = null; HS.tintWait = 0;
HS.tintKey = function (h) { return h.RawPath + '|' + h.SubSong; };
HS.tintNote = function (name, info) {
    const m = HS.tintMemo;
    if (name === 'hs_tintask') { if (HS.tintOwner && m && m.key === info) window.NotifyOthers('hs_tint', JSON.stringify(m)); return; }
    if (HS.tintShared) { HS.tintMemo = JSON.parse(info); HS.tintTake(); }
};
/** Dung mau vua nhan neu dung bai dang phat. */
HS.tintTake = function () {
    const m = HS.tintMemo, h = HS.now.handle; if (!m || !h || m.key !== HS.tintKey(h)) return false;
    clearTimeout(HS.tintWait); HS.tintWait = 0; const ticket = ++artTicket; HS.now.img = null; HS.tintApply(m, ticket > 2); return true;
};
HS.tintApply = function (c, soft) { if (c.px) HS.bg.take(c.px, soft); HS.setTint(c.accent, c.wash, soft, c.grid); window.SetProperty('HS.Mau cuoi', c.accent + ',' + c.wash); if (c.grid && HS.frame.role) window.SetProperty('HS.Nen cuoi', JSON.stringify(c.grid)); HS.host.emit('now'); window.Repaint(); };
/** Khung vua (nap) lai: dung ngay mau dang co cua giao dien, khong nhay ve mau mac dinh trong luc cho. */
HS.tintLast = function () { const p = String(window.GetProperty('HS.Mau cuoi', '')).split(',').map(Number); return p.length === 2 && p[0] && p[1] ? p : null; };
/** Hoi mau cho toi khi co: khung Dang phat co the cung dang nap lai (doi man hinh, doi co chu) nen cau hoi hay cau tra loi dau co the mat. */
HS.tintAsk = function (h, done) {
    const key = HS.tintKey(h), at = [120, 300, 700, 1500], id = artTicket; let n = 0;      // artTicket doi: da co mau, hoac da sang bai khac
    const next = () => { HS.tintWait = setTimeout(() => {
        window.NotifyOthers('hs_tintask', key); if (artTicket !== id) return;
        if (++n < at.length) next(); else HS.art(h, 0).then(img => { if (artTicket !== id) return; if (img || n > 6) done(img); else next(); });
    }, n < at.length ? at[n] - (n ? at[n - 1] : 0) : 2000); };
    next(); if (!HS.tintTake()) window.NotifyOthers('hs_tintask', key);
};
HS.loadNow = function () {
    clearTimeout(HS.tintWait); HS.tintWait = 0;
    const h = fb.GetNowPlaying(); const ticket = ++artTicket;
    if (!h) {
        HS.now = { handle: null, title: '', artist: '', album: '', tech: '', img: null };
        // Dung phat: giu mau cua bai vua nghe, tram hon
        const p = HS.tintLast(); HS.setTint(p ? p[0] : HS.defaults.accent, mix(BASE, p ? p[1] : HS.defaults.wash, 0.6), ticket > 1);
        HS.host.emit('now'); window.Repaint(); return;
    }
    if (ticket === 1) { const p = HS.tintLast(); if (p) { HS.setTint(p[0], p[1], false); HS.host.emit('tint'); } }      // emit: visualizer giu san dai mau, khong bao thi no van mang mau mac dinh
    const old = HS.now.img;
    HS.now = { handle: h, title: TF.title.EvalWithMetadb(h), artist: TF.artist.EvalWithMetadb(h), album: TF.album.EvalWithMetadb(h), tech: TF.tech.EvalWithMetadb(h), quality: HS.quality(TF.quality.EvalWithMetadb(h)), img: old };
    HS.host.emit('track');
    const done = img => {
        if (ticket !== artTicket) return;
        const c = HS.coloursFromImage(img); const X = HS.bg, own = X.mode === 'cover'; c.px = own ? (img && X.sample(img)) || X.plain(c.wash) : ''; c.grid = HS.frame.role ? HS.frame.fromImage(own && img ? X.crop(img) : img) || HS.frame.plain(c.wash) : null;
        try { HS.now.img = img && HS.artKeep ? HS.shrink(img, S(HS.artKeep)) : null; } catch (e) { HS.now.img = null; console.log('HS art: ' + e); }
        if (HS.tintOwner) { HS.tintMemo = { key: HS.tintKey(h), accent: c.accent, wash: c.wash, grid: c.grid, px: c.px }; window.NotifyOthers('hs_tint', JSON.stringify(HS.tintMemo)); }
        HS.tintApply(c, ticket > 1);
    };
    if (HS.tintShared) { HS.tintAsk(h, done); return; }
    HS.art(h, 0).then(done);
};

// ---------- Nut Back / Forward cua chuot ----------
/** d = -1: ve man hinh truoc, 1: tien toi. Menu dang mo thi chi dong menu. */
HS.back = function (d) {
    HS.tip('');
    if (HS.menuBox && HS.menuBox.open) { HS.menuBox.close(); return; } if (HS.finder && HS.finder.h1) { HS.finder.close(); return; }
    if (HS.menuAway) { HS.menuAway = false; window.NotifyOthers('hs_closemenu', true); return; }
    if (HS.hist) HS.hist.go(d); else window.NotifyOthers('hs_back', d);
};
/** JSplitter khong bao hai nut nay cho script, nen khi con tro nam trong panel thi hoi Windows. Chi panel duoi con tro hoi, ra ngoai la thoi. */
HS.sideBtn = { timer: 0, was: 0, read: () => utils.IsKeyPressed(5) ? -1 : utils.IsKeyPressed(6) ? 1 : 0 };
HS.watchSide = function (on) {
    const M = HS.sideBtn; if (on === !!M.timer) return;
    if (!on) { clearInterval(M.timer); M.timer = 0; return; }
    M.was = M.read();
    M.timer = setInterval(() => { const b = M.read(); if (b === M.was) return; M.was = b; if (b && !HS.host.captured) HS.back(b); }, 25);
};

// ---------- Khung kinh ----------
/**
 * Moi panel la mot tam the bo goc noi tren mot nen chung cua ca cua so: bia dang phat phong to, lam nhoe con vai chuc mau (grid).
 * Moi panel tu ve phan nen lo ra o khe quanh the, nen sau panel roi nhau trong nhu mot mat kinh lien.
 * Vach chia cua foobar luon la xam 66 va khong doi duoc: moi mau nen deu co do sang 66 de vach chim vao nen.
 */
HS.FRAMES = [['glass', 'Glass'], ['off', 'Off']]; HS.FRAMEPROP = 'HS.Khung';
const FR = HS.sized({}, () => ({ gap: S(4), out: S(8), r: S(14), line: Math.max(1, S(1)) })), FRG = { w: 8, h: 6, seam: 66, max: 40 };
const FRSIDES = { side: 'lt', vis: 't', list: '', now: 'tr', lyr: 'r', bar: 'lrb' };      // canh cua so ma panel cham toi: khe rong hon
HS.frame = {
    mode: (m => HS.FRAMES.some(q => q[0] === m) ? m : 'glass')(String(window.GetProperty(HS.FRAMEPROP, 'glass'))),
    role: '', geo: {}, grid: null, card: null, art: null, sentAt: 0,
    get on() { return !!this.role && this.mode !== 'off'; },
    /** Bat khung cho panel nay; goi truoc HS.host.start. */
    use(role) {
        this.role = role; try { const g = JSON.parse(window.GetProperty('HS.Nen cuoi', '')); if (Array.isArray(g) && g.length === FRG.w * FRG.h) this.grid = g; } catch (e) { }
        setTimeout(() => window.NotifyOthers('hs_geoask', role), 600);
    },
    /** Phan danh cho noi dung trong panel w x h. */
    place(w, h) {
        if (!this.on) { if (this.role) this.tell(w, h); return this.card = { x: 0, y: 0, w, h }; } const s = FRSIDES[this.role] || '', p = c => s.indexOf(c) >= 0 ? FR.out : FR.gap, x = p('l'), y = p('t');
        this.art = null; this.tell(w, h); return this.card = { x, y, w: Math.max(1, w - x - p('r')), h: Math.max(1, h - y - p('b')) };
    },
    /** Be day hai khe theo mot chieu (px thiet ke), cong vao gioi han kich thuoc cua panel. */
    pad(wide) { if (!this.on) return 0; const s = FRSIDES[this.role] || '', p = c => s.indexOf(c) >= 0 ? 8 : 4; return wide ? p('l') + p('r') : p('t') + p('b'); },
    tell(w, h) { const g = this.geo[this.role]; if (g && g.w === w && g.h === h) return; this.geo[this.role] = { w, h }; clearTimeout(this.sentAt); this.sentAt = setTimeout(() => this.send(), 60); },
    send() { const g = this.geo[this.role]; if (g) window.NotifyOthers('hs_geo', JSON.stringify({ r: this.role, w: g.w, h: g.h })); },
    note(name, info) {
        if (name === 'hs_geoask') { this.send(); return; }
        const d = JSON.parse(info), g = this.geo[d.r]; if (g && g.w === d.w && g.h === d.h) return; this.geo[d.r] = { w: d.w, h: d.h }; this.art = null; if (this.on || HS.bg.on) window.Repaint();
    },
    set(mode) { if (mode === this.mode) return; window.SetProperty(HS.FRAMEPROP, mode); this.mode = mode; this.art = null; HS.setTint(T.accent, HS.wash || T.wash, false); if (HS.locked) HS.lockSize(HS.locked); HS.host.relay(); HS.host.emit('frame'); window.Repaint(); },
    /** Goc tren trai cua panel nay trong cua so, va co ca cua so. */
    spot(w, h) {
        const g = this.geo, r = this.role, s = g.side, W = g.bar ? g.bar.w : w, H = (s ? s.h : h) + (g.bar ? g.bar.h : 0) + 2;
        return { x: r === 'side' || r === 'bar' ? 0 : r === 'now' || r === 'lyr' ? W - w : s ? s.w + 2 : 0, y: r === 'list' && g.vis ? g.vis.h + 2 : r === 'lyr' && g.now ? g.now.h + 2 : r === 'bar' && s ? s.h + 2 : 0, W, H };
    },
    /** Mau nen tu anh bia: 8 x 6 o, deu mot do sang, chi giu sac. */
    fromImage(img) {
        if (!img) return null;
        try {
            const n = 48, px = img.Resize(n, n, 2).GetPixelData('rgb24'), W = FRG.w, H = FRG.h; if (!px || px.length < n * n * 3) return null; const a = [];
            for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
                let r = 0, g = 0, b = 0, k = 0; for (let y = j * n / H; y < (j + 1) * n / H; y++) for (let x = i * n / W; x < (i + 1) * n / W; x++) { const o = (y * n + x) * 3; r += px[o]; g += px[o + 1]; b += px[o + 2]; k++; }
                a.push([r / k, g / k, b / k]);
            }
            const out = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {      // lam nhoe voi o ben canh
                const s = [0, 0, 0]; let k = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = a[Math.min(H - 1, Math.max(0, j + v)) * W + Math.min(W - 1, Math.max(0, i + u))], q = (2 - Math.abs(u)) * (2 - Math.abs(v)); k += q; for (let t = 0; t < 3; t++) s[t] += c[t] * q; }
                out.push(this.even(s[0] / k, s[1] / k, s[2] / k));
            }
            return out;
        } catch (e) { console.log('HS frame: ' + e); return null; }
    },
    even(r, g, b) {
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, d = [r - y, g - y, b - y], m = Math.max(1, Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])), k = Math.min(0.9, FRG.max / m), f = v => Math.max(0, Math.min(255, Math.round(FRG.seam + v * k)));
        return RGB(f(d[0]), f(d[1]), f(d[2]));
    },
    /** Mau nen tai diem (u, v) = 0..1 cua ca cua so. */
    at(u, v) {
        const g = this.grid; if (!g) return this.even.apply(this, toRGB(HS.wash || T.wash));
        const ease = t => t * t * (3 - 2 * t), x = Math.min(FRG.w - 1, Math.max(0, u * (FRG.w - 1))), y = Math.min(FRG.h - 1, Math.max(0, v * (FRG.h - 1))), i = Math.min(FRG.w - 2, Math.floor(x)), j = Math.min(FRG.h - 2, Math.floor(y)), o = j * FRG.w + i, p = ease(x - i);
        return mix(mix(g[o], g[o + 1], p), mix(g[o + FRG.w], g[o + FRG.w + 1], p), ease(y - j));
    },
    plain(c) { const k = this.even.apply(this, toRGB(c)); return Array.from({ length: FRG.w * FRG.h }, () => k); },
    put(grid) { this.raw = grid; this.grid = HS.bg.grid || grid; this.art = null; },      // raw: mau theo bia, dung lai khi tat anh rieng
    build(w, h) {
        const c = this.card, q = this.spot(w, h), N = 16, at = (x, y) => this.at((q.x + x) / q.W, (q.y + y) / q.H), row = y => { const l = []; for (let i = 0; i <= N; i++) l.push(i / N, at(w * i / N, y)); return l; }, col = x => { const l = []; for (let i = 0; i <= N; i++) l.push(i / N, at(x, c.y + c.h * i / N)); return l; };
        const r = Math.min(FR.r, c.w >> 1, c.h >> 1), x2 = c.x + c.w, y2 = c.y + c.h;
        const corner = (cx, cy, sx, sy) => { const p = [cx - sx, cy - sy, cx + sx * r, cy - sy]; for (let i = 0; i <= 10; i++) { const t = Math.PI / 2 * i / 10; p.push(cx + sx * (r - r * Math.sin(t)), cy + sy * (r - r * Math.cos(t))); } p.push(cx - sx, cy + sy * r); return { c: at(cx, cy), p }; };
        this.art = { w, h, t: row(c.y / 2), b: row((y2 + h) / 2), l: col(c.x / 2), r: col((x2 + w) / 2), k: [corner(c.x, c.y, 1, 1), corner(x2, c.y, -1, 1), corner(c.x, y2, 1, -1), corner(x2, y2, -1, -1)] };
    },
    /** Ve de len noi dung: khe quanh the, bon goc bo tron, vien sang. */
    paint(gr) {
        const w = window.Width, h = window.Height, c = this.card; if (!this.on || !c || !(w > 0 && h > 0)) return; if (!this.art || this.art.w !== w || this.art.h !== h) this.build(w, h);
        const a = this.art; if (a.bits) { a.bits.forEach(b => gr.DrawImage(b.im, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h)); return; }
        this.edge(gr, w, h); if (!a.late && !this.soon) { a.late = true; this.soon = setTimeout(() => { this.soon = 0; if (this.art === a) this.bake(); else if (this.art) this.art.late = false; }, 400); }
    },
    /** Khung da dung yen: ve san thanh bon dai anh, moi luot ve chi con chep anh (tao co chuyen mau moi luot rat ton CPU). */
    bake() {
        const a = this.art, c = this.card, w = a.w, h = a.h, m = Math.min(FR.r + 2, c.h >> 1), n = FR.line + 1, y1 = c.y + m, y2 = c.y + c.h - m, x2 = c.x + c.w - n, l = [];
        try {
            [[0, 0, w, y1], [0, y2, w, h - y2], [0, y1, c.x + n, y2 - y1], [x2, y1, w - x2, y2 - y1]].forEach(b => {
                if (!(b[2] > 0 && b[3] > 0)) return; const im = GX.CreateImage(b[2], b[3]), g = im.GetGraphics(); try { this.edge(g, w, h, b[0], b[1]); } finally { im.ReleaseGraphics(g); } l.push({ im, x: b[0], y: b[1], w: b[2], h: b[3] });
            });
            a.bits = l;
        } catch (e) { console.log('HS frame: ' + e); }
    },
    /** Ve khung; ox, oy: goc cua manh dang ve. */
    edge(gr, w, h, ox, oy) {
        ox = ox || 0; oy = oy || 0; const a = this.art, k = this.card, c = { x: k.x - ox, y: k.y - oy, w: k.w, h: k.h }, x2 = c.x + c.w, y2 = c.y + c.h, move = p => ox || oy ? p.map((v, i) => v - (i & 1 ? oy : ox)) : p;
        gr.FillGradRectV2(-ox, -oy, w, k.y, 0, a.t); if (h > y2 + oy) gr.FillGradRectV2(-ox, y2, w, h - oy - y2, 0, a.b);
        gr.FillGradRectV2(-ox, c.y, k.x, c.h, 90, a.l); if (w > x2 + ox) gr.FillGradRectV2(x2, c.y, w - ox - x2, c.h, 90, a.r);
        gr.SetSmoothingMode(4); a.k.forEach(q => gr.FillPolygon(q.c, 0, move(q.p))); gr.SetSmoothingMode(0);
        HS.rim(gr, c.x, c.y, c.w, c.h, FR.r);
    },
    /** Bam vao khe thi tinh nhu bam vao mep the. */
    pull(x, y) { const c = this.card; if (!this.on || !c) return [x, y]; const f = (v, a, n, W) => v >= 0 && v < a ? a : v >= a + n && v < W ? a + n - 1 : v; return [f(x, c.x, c.w, window.Width), f(y, c.y, c.h, window.Height)]; }
};
/** Vien kinh: sang nhat o goc tren trai, mo dan hai ben, hoi sang lai o goc duoi phai. k: do dam. */
HS.rim = function (gr, x, y, w, h, r, k) {
    k = k || 1; const n = FR.line, a = v => RGBA(255, 255, 255, Math.round(v * k)); r = Math.min(r, w >> 1, h >> 1); if (r < 1) return;
    gr.FillGradRectV2(x + r, y, w - 2 * r, n, 0, [0, a(62), 0.35, a(34), 1, a(22)]); gr.FillGradRectV2(x + r, y + h - n, w - 2 * r, n, 0, [0, a(10), 0.7, a(14), 1, a(26)]);
    gr.FillGradRectV2(x, y + r, n, h - 2 * r, 90, [0, a(46), 0.4, a(16), 1, a(10)]); gr.FillGradRectV2(x + w - n, y + r, n, h - 2 * r, 90, [0, a(20), 0.6, a(12), 1, a(24)]);
    const arc = (cx, cy, from, v) => { const p = []; for (let i = 0; i <= 8; i++) { const t = (from + i / 8) * Math.PI / 2; p.push(cx + (r - n / 2) * Math.cos(t), cy + (r - n / 2) * Math.sin(t)); } gr.DrawLines(a(v), n, p); };
    gr.SetSmoothingMode(4); arc(x + r, y + r, 2, 58); arc(x + w - r, y + r, 3, 22); arc(x + w - r, y + h - r, 0, 28); arc(x + r, y + h - r, 1, 11); gr.SetSmoothingMode(0);
};
/**
 * Kinh mo that cho menu va o noi: chup panel mot lan luc mo, thu nho roi lam nhoe. Chi giu ban thu nho.
 * take() truoc khi hien; card() tra ve anh w x h bo goc da pha mau, dat tai (x, y); null neu khong chup duoc (khi do ve nen dac nhu cu).
 */
HS.frost = {
    k: 6, take() { const im = HS.snap(); if (!im) return null; try { const s = im.Resize(Math.max(2, Math.round(im.Width / this.k)), Math.max(2, Math.round(im.Height / this.k)), 2); s.StackBlur(5); return { im: s, w: im.Width, h: im.Height }; } catch (e) { console.log('HS frost: ' + e); return null; } },
    card(shot, x, y, w, h, r, tint, alpha) {
        if (!shot || !(w > 0 && h > 0)) return null;
        try {
            const im = GX.CreateImage(w, h), g = im.GetGraphics();
            g.FillSolidRect(0, 0, w, h, T.base); g.DrawImage(shot.im, -x, -y, shot.w, shot.h, 0, 0, shot.im.Width, shot.im.Height); g.FillSolidRect(0, 0, w, h, withAlpha(tint, alpha)); g.FillGradRect(0, 0, w, Math.max(2, h >> 1), 90, RGBA(255, 255, 255, 16), RGBA(255, 255, 255, 0), 1); im.ReleaseGraphics(g);
            const m = GX.CreateImage(w, h), q = m.GetGraphics(); q.FillSolidRect(0, 0, w, h, 0xffffffff); q.SetSmoothingMode(4); q.FillRoundRect(0, 0, w, h, r, r, 0xff000000); m.ReleaseGraphics(q); im.ApplyMask(m); return im;
        } catch (e) { console.log('HS frost: ' + e); return null; }
    }
};

// ---------- Hinh nen ----------
/**
 * Mot anh trai lien sau moi khung: bia dang phat lam nhoe (cover) hoac anh nguoi dung chon (file). Moi khung cat san dung phan cua minh, da lam toi, nen luc ve chi con chep anh.
 * Bia chi truyen giua cac khung duoi dang luoi 32 x 32 mau (px), khung khac khong phai giai nen bia. Tat thi khong giu anh nao.
 * Cho nao von to nen dac (T.base, HS.tone) thi goi put(): tra ve false khi khong co hinh nen de cho do to nhu cu.
 */
HS.BGPROP = 'HS.Hinh nen';
const BGD = { ink: RGB(9, 9, 11), n: 32, pad: 2, up: 6, dims: [108, 84, 62, 45, 31], turn: ['now', 'list', 'side', 'lyr', 'vis', 'bar'] };      // dims: do sang cho phep o cho sang nhat cua anh
HS.bg = {
    /** m: off | cover | file; d: muc trong dims; b: lam nhoe anh rieng; f: ten file trong backgrounds; t: lap lai anh nho (true / false), khong co thi tu xem anh; r: [ten file, rong, cao] nhip hoa van, do mot lan roi nho. */
    opt: (s => { try { const o = JSON.parse(window.GetProperty(HS.BGPROP, '')); if (o && typeof o === 'object') Object.assign(s, o); } catch (e) { } return s; })({ m: 'off', d: 2, b: true, f: '' }),
    DIR: (fb.ProfilePath || '') + 'hiep-streaming\\backgrounds\\', src: null, px: '', cur: null, old: null, k: 1, grid: null, stat: null, veil: 1, ink: BGD.ink, pic: null, low: BASE, top: BASE, topL: 0, seen: '', job: 0, wait: 0, dust: null,
    get mode() { return this.opt.m; }, get on() { return !!this.cur; },
    small(f) { return f.replace(/\.jpg$/, '-s.jpg'); },
    start() { if (this.mode === 'cover') this.take(this.last(), false); else if (this.mode === 'file') this.load(false); },
    /** Vua mo, chua co bia: dung tam tu dai mau 8 x 6 cua khung da nho san (HS.Nen cuoi); '' neu chua co. Khong luu rieng anh nen: foobar chep moi thuoc tinh cua khung toi vai chuc lan trong theme. */
    last() {
        const g = HS.frame.raw || HS.frame.grid, n = BGD.n; if (!g || g.length !== FRG.w * FRG.h) return ''; const l = [];
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) l.push.apply(l, toRGB(g[Math.min(FRG.h - 1, Math.max(0, Math.floor(((y + 0.5) / n - 0.2) / 0.6 * FRG.h))) * FRG.w + Math.floor(x * FRG.w / n)])); return this.hex(l);
    },
    /** Nhan lua chon (menu o khung nay, hoac khung khac bao sang). */
    use(o) {
        const was = this.opt, n = Object.assign({}, was, o); if (['m', 'd', 'b', 'f', 't'].every(k => n[k] === was[k])) return; this.opt = n; window.SetProperty(HS.BGPROP, JSON.stringify(n));
        if (n.m === 'off') { this.job++; clearTimeout(this.wait); HS.stopAnim('bg'); this.cur = this.old = this.src = this.grid = this.dust = this.pic = null; this.px = ''; }
        else if (n.m !== was.m || (n.m === 'file' && n.f !== was.f)) {
            clearTimeout(this.wait); this.grid = null; this.px = ''; if (n.m === 'file') this.load(true); else if (!HS.now.handle) this.take(this.last() || this.plain(HS.wash || T.wash), true); else if (!HS.tintShared) HS.loadNow();
        } else { this.level(); this.next(true, 0); }
        this.settle(); window.Repaint();
    },
    send(o) { window.NotifyOthers('hs_bg', JSON.stringify(o)); this.use(o); },
    settle() { T.base = this.base(HS.wash || T.wash); T.sub = this.sub(); HS.frame.put(HS.frame.raw || HS.frame.grid); },
    /** Chu phu: sang them vua du khi nen that co cho qua sang; tat nen hay nen toi thi giu mau goc. */
    sub() { let c = SUB, k = 0; if (this.cur) while (contrast(c, this.top) < 4.6 && (k += 0.1) < 1.05) c = mix(SUB, T.text, k); return c; },
    /** T.base theo mau bia w; dang co hinh nen thi la mau trung binh cua nen that, de chu mo va mau pha tinh dung. */
    base(w) { return this.cur ? this.low : mix(BASE, w, 0.12); },
    hex(l) { let s = ''; for (let i = 0; i < l.length; i++) s += (l[i] < 16 ? '0' : '') + l[i].toString(16); return s; },
    plain(c) { return this.hex(toRGB(c).map(Math.round)).repeat(BGD.n * BGD.n); },
    /** Luoi mau cua anh; '' neu khong doc duoc. Bo hang ngoai cung vi thu nho hay lam mo mep. */
    sample(img, whole) {
        try {
            const q = Math.min(img.Width, img.Height), sq = whole || img.Width === img.Height ? img : img.Clone((img.Width - q) >> 1, (img.Height - q) >> 1, q, q), n = BGD.n, m = n + 2, p = sq.Resize(m, m, 2).GetPixelData('rgb24'); if (!p || p.length < m * m * 3) return '';
            let s = ''; for (let y = 1; y <= n; y++) s += this.hex(p.slice((y * m + 1) * 3, (y * m + 1 + n) * 3)); return s;
        } catch (e) { console.log('HS background: ' + e); return ''; }
    },
    /** Phan anh se thay trong cua so, de mau khe quanh cac the khop voi anh. */
    crop(img) { const q = HS.frame.spot(Math.max(1, window.Width), Math.max(1, window.Height)), k = Math.min(img.Width / q.W, img.Height / q.H), w = Math.max(1, Math.floor(q.W * k)), h = Math.max(1, Math.floor(q.H * k)); return img.Clone((img.Width - w) >> 1, (img.Height - h) >> 1, w, h); },
    /** Mau bia dam hon va deu sang hon, cho trang xam thi ha toi de nhuong cho mau: phu toi len roi van trong, khong duc va khong loang lo. */
    rich(px) {
        const l = [], n = px.length / 6; let m = 0; for (let i = 0; i < n; i++) { const v = parseInt(px.substr(i * 6, 6), 16), r = v >> 16, g = v >> 8 & 255, b = v & 255, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, d = y * (0.32 + 0.68 * Math.min(1, (Math.max(r, g, b) - Math.min(r, g, b)) / 90)); m += d / n; l.push([r - y, g - y, b - y, d]); }
        return l.map(c => { const y = c[3] + (m - c[3]) * 0.4, hi = Math.max(c[0], c[1], c[2]), lo = Math.min(c[0], c[1], c[2]), k = Math.min(1.65 - 0.65 * Math.min(1, (hi - lo) / 160), hi > 0 ? (255 - y) / hi : 9, lo < 0 ? y / -lo : 9); return this.hex([0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(y + c[i] * k))))); }).join('');
    },
    /** Bia moi cua bai dang phat. */
    take(px, soft) {
        if (this.mode !== 'cover' || !px || px.length !== BGD.n * BGD.n * 6 || (px === this.px && this.src)) return; this.px = px; px = this.rich(px);
        try {
            const n = BGD.n, p = BGD.pad, u = BGD.up, N = n + 2 * p, im = GX.CreateImage(N, N), g = im.GetGraphics(), at = v => Math.min(n - 1, Math.max(0, v - p));
            for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (at(y) * n + at(x)) * 6; g.FillSolidRect(x, y, 1, 1, (0xff000000 | parseInt(px.substr(o, 6), 16)) >>> 0); }
            im.ReleaseGraphics(g); const s = im.Resize(N * u, N * u, 7); s.StackBlur(20); this.src = { im: s, x: p * u, y: p * u, w: n * u, h: n * u };
        } catch (e) { console.log('HS background: ' + e); return; }
        this.weigh(px); this.next(soft, 25 * Math.max(0, BGD.turn.indexOf(HS.frame.role)));      // cac khung lam lan luot, khong don vao mot luc
    },
    /** Anh rieng: chi giu ban nho; ban lon chi mo luc cat, khi khong lam nhoe. */
    load(soft) {
        const id = ++this.job, f = this.opt.f; if (!f) return;
        GX.LoadImageAsyncV2(window.ID, this.DIR + this.small(f)).then(im => {
            if (id !== this.job || !im) return; this.weigh(this.sample(im, true));
            const s = im.Resize(im.Width, im.Height, 2); s.StackBlur(Math.max(2, Math.round(im.Width * 0.012))); this.src = { im: s, x: 2, y: 2, w: im.Width - 4, h: im.Height - 4 }; this.next(soft, 0);
        }).catch(e => console.log('HS background: ' + e));
    },
    /** Do cho sang nhat va mau trung binh cua anh. */
    weigh(px) {
        const l = [], a = [0, 0, 0], n = px.length / 6; for (let i = 0; i < n; i++) { const v = parseInt(px.substr(i * 6, 6), 16), r = v >> 16, g = v >> 8 & 255, b = v & 255; a[0] += r; a[1] += g; a[2] += b; l.push(Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 0.62 * Math.max(r, g, b))); }      // do, lam ruc co do sang thap nhung van choi: tinh theo ca kenh manh nhat
        l.sort((x, y) => x - y); this.stat = n ? { hi: l[Math.floor(n * 0.96)], peak: l[Math.floor(n * 0.99)], c: a.map(v => v / n) } : { hi: 255, peak: 255, c: [90, 90, 90] }; this.level();
    },
    /** Man toi phu len anh: vua du de cho sang nhat khong qua muc da chon, anh toi san thi phu it. */
    level() {
        const s = this.stat; if (!s) return; const ink = this.ink = this.deep(s.c), y = toRGB(ink).reduce((p, v, i) => p + v * [0.2126, 0.7152, 0.0722][i], 0), to = BGD.dims[this.opt.d] || BGD.dims[2], h = Math.round(this.mode === 'file' && !this.opt.b ? s.peak : s.hi), lim = luminance(RGB(to, to, to)) + 0.001; let v = h <= y ? 0.2 : Math.min(0.96, Math.max(0.2, (h - to) / (h - y))); while (v < 0.96 && luminance(mix(RGB(h, h, h), ink, v)) > lim) v += 0.01; this.veil = v;      // anh net: tinh theo dom sang nhat, vi no khong bi lam nhoe di
        this.low = mix(RGB.apply(null, s.c.map(Math.round)), ink, v); this.top = mix(RGB(h, h, h), ink, v); this.topL = luminance(this.top);
    },
    /** Mau cua man phu: sac cua chinh tam anh, that sam. Phu den thi anh nhat mau thanh xam duc; anh xam thi man van gan den. */
    deep(c) {
        const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], d = c.map(v => v - y), hi = Math.max(...d), lo = Math.min(...d), s = Math.min(1, (hi - lo) / 24), y0 = 9 + 10 * s; if (hi - lo < 3) return BGD.ink;
        const g = s * Math.min((y0 - 5) / -lo, 46 / hi); return RGB.apply(null, d.map(v => Math.round(y0 + v * g)));
    },
    next(soft, ms) { clearTimeout(this.wait); this.wait = setTimeout(() => { this.wait = 0; this.make(soft); }, ms); },
    make(soft) {
        const w = window.Width, h = window.Height, s = this.src; if (!s || this.mode === 'off' || !(w > 0 && h > 0)) return; const id = ++this.job, end = q => { if (id === this.job) { try { this.show(this.cut(q), soft); } catch (e) { console.log('HS background: ' + e); } } };
        if (this.mode !== 'file' || this.opt.b) { end(s); return; }
        GX.LoadImageAsyncV2(window.ID, this.DIR + this.opt.f).then(im => end(im ? { im, x: 0, y: 0, w: im.Width, h: im.Height, sharp: true, tile: this.tiled(im) } : s), () => end(s));
    },
    /** Anh nho hon cua so thi keo len se mo. Hoa van lien mep thi lat gach o co goc cho net. pic: cho menu biet co nen hien nut lap lai. */
    tiled(im) {
        const q = HS.frame.spot(Math.max(1, window.Width), Math.max(1, window.Height)), f = this.opt.f, small = Math.max(q.W / im.Width, q.H / im.Height) > 1.25; if (!this.pic || this.pic.f !== f) { let r = this.opt.r; if (small && !(Array.isArray(r) && r[0] === f)) { r = this.opt.r = [f].concat(this.loops(im) || []); window.SetProperty(HS.BGPROP, JSON.stringify(this.opt)); } this.pic = { f, loop: small && r.length > 2 ? [r[1], r[2]] : null }; } this.pic.small = small;
        return small && (this.opt.t === undefined || this.opt.t === null ? !!this.pic.loop : this.opt.t) ? this.pic.loop || [im.Width, im.Height] : null;
    },
    /**
     * Nhip lap cua hoa van: [rong, cao] cua o gach, null neu khong phai hoa van. Anh tai ve hay bi cat lech nhip nen khong the lat ca tam.
     * Lay it hang va cot pixel, truot tung hang tren chinh no: cho khop la nhip. Phan chong nhau phai co net ve, khong thi vien tron cua anh thuong cung tinh la khop.
     */
    loops(im) {
        const W = im.Width, H = im.Height, N = 16; if (W < 48 || H < 48) return null;
        const line = (x, y, w, h) => { const a = im.Clone(x, y, w, h).GetPixelData('rgb24'), l = []; for (let i = 1; i < a.length; i += 3) l.push(a[i]); return l; };
        const beat = l => {
            const n = l[0].length, step = Math.max(2, n >> 8), D = [], rough = (a, b) => { let s = 0; l.forEach(v => { for (let i = a + 1; i < b; i++) s += Math.abs(v[i] - v[i - 1]); }); return s / (b - a); }, all = rough(0, n); if (all < 0.25 * N) return 0;
            const diff = p => { let s = 0, k = 0; for (let j = 0; j < N; j++) { const v = l[j]; for (let i = j % step; i + p < n; i += step) { s += Math.abs(v[i] - v[i + p]); k++; } } return s / k; }, top = n - Math.max(16, Math.round(n * 0.08));
            for (let p = Math.max(16, n >> 3); p <= top; p++) D[p] = diff(p); const sort = D.filter(d => d !== undefined).sort((a, b) => a - b), mid = sort[sort.length >> 1], min = sort[0]; if (!(min < 0.4 * mid && min < all / N + 1)) return 0;        // khop that thi chi con lech co mot pixel o vien net ve
            for (let p = top; D[p] !== undefined; p--) if (D[p] <= 1.5 * min + 0.3 && D[p] < 0.4 * mid && !(D[p + 1] < D[p]) && !(D[p - 1] < D[p]) && rough(0, n - p) > 0.5 * all) return p; return 0;
        };
        try {
            const at = (n, k) => Math.floor((k + 0.5) * n / N), row = [], col = []; for (let k = 0; k < N; k++) { row.push(line(0, at(H, k), W, 1)); col.push(line(at(W, k), 0, 1, H)); }
            const w = beat(row), h = beat(col); return w && h ? [w, h] : null;
        } catch (e) { console.log('HS background: ' + e); return null; }
    },
    where(w, h) { const q = HS.frame.spot(w, h); return [w, h, q.x, q.y, q.W, q.H].join(); },
    /** Cat phan anh nam sau khung nay, phu toi, rac hat rat min cho dai mau khong thay bac. */
    cut(s) {
        const w = window.Width, h = window.Height, q = HS.frame.spot(w, h), k = Math.max(q.W / s.w, q.H / s.h), im = GX.CreateImage(w, h), g = im.GetGraphics();
        try {
            g.FillSolidRect(0, 0, w, h, this.ink); g.SetInterpolationMode(s.sharp ? 7 : 6);
            if (s.tile) {       // hoa van nho lap day cua so de tranh voi chu: diu net ve ve phia mau nen cua no, van net
                g.FillSolidRect(0, 0, w, h, RGB.apply(null, this.stat.c.map(Math.round))); const z = Math.max(1, Math.floor(HS.unit + 0.25)), [u, v] = s.tile, tw = u * z, th = v * z; for (let y = -(q.y % th); y < h; y += th) for (let x = -(q.x % tw); x < w; x += tw) g.DrawImage(s.im, x, y, tw, th, 0, 0, u, v, 0, 140);
            }
            else g.DrawImage(s.im, 0, 0, w, h, s.x + (s.w - q.W / k) / 2 + q.x / k, s.y + (s.h - q.H / k) / 2 + q.y / k, w / k, h / k);
            g.FillSolidRect(0, 0, w, h, withAlpha(this.ink, Math.round(255 * this.veil)));
            if (!s.sharp) { const d = this.grain(), n = d.Width; for (let y = 0; y < h; y += n) for (let x = 0; x < w; x += n) g.DrawImage(d, x, y, n, n, 0, 0, n, n); }
        } finally { im.ReleaseGraphics(g); }
        return { im, w, h, key: this.where(w, h) };
    },
    grain() {
        if (this.dust) return this.dust; const n = 96, im = GX.CreateImage(n, n), g = im.GetGraphics();
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.floor(Math.random() * 4); if (a) g.FillSolidRect(x, y, 1, 1, RGBA(255, 255, 255, a)); } im.ReleaseGraphics(g); return this.dust = im;
    },
    show(c, soft) {
        const was = this.old && this.k < 0.5 ? this.old : this.cur; HS.stopAnim('bg'); this.old = null; this.k = 1; this.cur = c; this.seen = c.key; if (this.mode === 'file' && this.src) this.grid = HS.frame.fromImage(this.crop(this.src.im)); this.settle();
        if (soft && was && HS.seen()) { this.old = was; this.k = 0; HS.tween('bg', HS.PACE.track, e => { this.k = e; if (e === 1) this.old = null; window.Repaint(); }); }
        window.Repaint();
    },
    /** Khung doi co hoac doi cho trong cua so: dung tam anh cu, yen mot chut thi cat lai. */
    check() { if (!this.cur) return; const w = window.Width, h = window.Height, k = w > 0 && h > 0 ? this.where(w, h) : this.seen; if (k !== this.seen) { this.seen = k; this.next(false, 140); } },
    /** Ve phan nen o cho (x, y, w, h) cua khung; a: do dam. false: dang khong co hinh nen. */
    put(gr, x, y, w, h, a) {
        const c = this.cur; if (!c) return false; if (!(w > 0 && h > 0)) return true; if (a === undefined) a = 255; const W = window.Width, H = window.Height, R = Math.round;
        const one = (q, v) => { const s = q.w === W && q.h === H; if (v > 0) gr.DrawImage(q.im, x, y, w, h, s ? x : R(x * q.w / W), s ? y : R(y * q.h / H), s ? w : Math.max(1, R(w * q.w / W)), s ? h : Math.max(1, R(h * q.h / H)), 0, v); };
        if (this.old) { one(this.old, a); one(c, Math.round(a * this.k)); } else one(c, a); return true;
    },
    /** Dai mo dan vao nen; up: dac o mep tren. */
    fade(gr, x, y, w, h, up) {
        if (!this.cur) return false; const n = Math.max(1, Math.min(8, Math.floor(h))); for (let i = 0; i < n; i++) { const a = Math.round(h * i / n), b = Math.round(h * (i + 1) / n), v = (i + 0.5) / n; this.put(gr, x, y + a, w, b - a, Math.round(255 * (up ? 1 - v : v))); } return true;
    },
    /** Phim tat: cover, file, off, hoac next (xoay vong; chua co anh rieng thi bo qua no). */
    key(m) {
        const has = !!this.opt.f, l = has ? ['cover', 'file', 'off'] : ['cover', 'off']; if (m === 'next') m = l[(l.indexOf(this.mode) + 1) % l.length];
        if (m === 'file' && !has) { HS.say('No picture yet. Choose one in the main menu, under Background.'); return; }
        this.send({ m }); HS.say('Background: ' + (m === 'cover' ? 'album cover' : m === 'file' ? 'my picture' : 'off'));
    },
    /** Bo anh rieng: dang dung thi tat nen. Hai ban chep trong backgrounds vao thung rac, anh goc cua nguoi dung khong bi dung toi. */
    drop() {
        const f = this.opt.f; if (!f) return; this.send(this.mode === 'file' ? { m: 'off', f: '' } : { f: '' }); HS.say('Background picture deleted. Your original file is untouched.');
        if (/^bg-[a-z0-9]+\.jpg$/.test(f)) setTimeout(() => [f, this.small(f)].forEach(q => { try { if (utils.FileExists(this.DIR + q)) utils.RecyclePath(this.DIR + q); } catch (e) { console.log('HS background: ' + e); } }), 1500);      // cac khung khac kip dong anh
    },
    label() { return this.mode === 'off' ? 'Off' : this.mode === 'cover' ? 'Album cover' : 'Picture'; },
    /** Muc Background trong menu chinh. */
    items() {
        const o = this.opt, n = BGD.dims.length, pc = d => Math.round(100 * (n - d) / n) + '%', pick = !!HS.look && !!HS.look.pickBack;
        return [
            { t: 'Off', on: o.m === 'off', hint: HS.keys.label('bgoff'), f: () => this.send({ m: 'off' }) }, { t: 'Playing album cover', on: o.m === 'cover', hint: HS.keys.label('bgcover'), f: () => this.send({ m: 'cover' }) },
            o.f ? { t: 'My picture', on: o.m === 'file', hint: HS.keys.label('bgfile'), f: () => this.send({ m: 'file' }) } : null, pick ? { t: o.f ? 'Choose another picture…' : 'Choose a picture…', f: () => HS.look.pickBack() } : null, o.f ? { t: 'Delete my picture', danger: true, f: () => this.drop() } : null,
            o.m === 'off' ? null : { t: 'Brightness', step: { v: pc(o.d), wide: ['100%'], less: o.d < n - 1 && (() => this.send({ d: o.d + 1 })), more: o.d > 0 && (() => this.send({ d: o.d - 1 })) } },
            o.m === 'file' ? { t: 'Blur the picture', sw: o.b, f: () => this.send({ b: !this.opt.b }) } : null,
            o.m === 'file' && !o.b && this.pic && this.pic.small ? { t: 'Repeat small picture', sw: o.t === undefined || o.t === null ? !!this.pic.loop : o.t, f: () => this.send({ t: !(o.t === undefined || o.t === null ? this.pic.loop : o.t) }) } : null
        ].filter(Boolean);
    }
};
/** Nen cua dong dang re chuot hay dang chon: dac nhu HS.side, co hinh nen thi trong de anh van lien. */
HS.lit = function (k) { return HS.bg.on ? withAlpha(mix(RGB(255, 255, 255), T.accent, 0.5), Math.round(255 * k)) : HS.side(k); };

// ---------- Host: noi callback toan cuc -> component ----------
HS.host = {
    items: [], hot: null, captured: null, focused: null, mx: 0, my: 0, layoutFn: null, bg: T.base,
    /** start([components], (w,h)=>{ dat setBounds }) */
    start(items, layoutFn, bg) {
        // Bia cua bai dang phat vua duoc doi: nap lai anh va mau
        const w = new Component(); w.event = (n, k) => { if (n === 'cover' && HS.now.handle && HS.artKey(HS.now.handle) === k) HS.loadNow(); }; items.push(w);
        this.items = items; this.layoutFn = layoutFn; if (bg !== undefined) this.bg = bg;
        this.relay();
        HS.bg.start(); HS.loadNow();
    },
    /** Xep lai bo cuc trong long the. layoutFn(w, h, x, y). */
    relay() { const w = window.Width, h = window.Height; if (!(w > 0 && h > 0) || !this.layoutFn) return; const c = HS.frame.place(w, h); this.layoutFn(c.w, c.h, c.x, c.y); },
    /** Thanh phan tren cung (ve sau cung) tai diem nay. */
    at(x, y) { for (let i = this.items.length - 1; i >= 0; i--) { const c = this.items[i]; if (c.w > 0 && c.hit(x, y)) return c; } return null; },
    dragOn: null, dx: 0, dy: 0,
    /** Dang keo do ngang qua (drop = da tha). */
    dragAt(a, x, y, drop) {
        [x, y] = HS.frame.pull(x, y);
        const c = this.at(x, y); if (this.dragOn && this.dragOn !== c) this.dragOn.dragLeave();
        this.dragOn = c; this.dx = x; this.dy = y;
        if (c && c.dragOver) { try { c.dragOver(a, x, y, !!drop); } catch (e) { a.Effect = 0; console.log('HS drop: ' + e); } } else a.Effect = 0;
        HS.dragOk = !drop && !!a.Effect; if (drop) { HS.droppedAt = HS.clock(); this.dragEnd(); }
    },
    dragEnd() { const c = this.dragOn; this.dragOn = null; if (c) c.dragLeave(); },
    /** Vung trong tren cung: keo de di chuyen cua so. */
    grab(x, y) { const c = this.at(x, y); return HS.chrome && !!c && !!c.grab && (y - (HS.frame.card ? HS.frame.card.y : 0) < S(48) || c.dragAll || y < (c.dragH || 0)) && c.grab(x, y); },
    emit(name, a, b, c) {
        if (HS.fav && HS.fav.event(name, a)) window.Repaint();
        this.items.forEach(i => { try { i.event(name, a, b, c); } catch (e) { console.log('HS event ' + name + ': ' + e + '\n' + (e.stack || '')); } });
    }
};
function on_size(w, h) {
    const M = HS.menuBox, own = HS.clock() - HS.scaledAt < 600;       // own: doi co do chinh minh vua doi ty le
    HS.sizedAt = HS.clock(); HS.uncross(); if (w > 0 && h > 0) HS.host.relay(); if (M) M.refit();            // menu chinh o lai (vua doi co chu, khung, toan man hinh); menu chuot phai thi dong
    if (own) window.Repaint(true);
}
function on_paint(gr) {
    if (!HS.steady && HS.anim.list.size) { HS.stepAnim(); HS.anim.painted = true; }
    HS.draw(gr); const F = HS.fade; if (F) { const w = F.im.Width, h = F.im.Height; gr.DrawImage(F.im, Math.round((window.Width - w) * HS.fadeAt[0]), Math.round((window.Height - h) * HS.fadeAt[1]), w, h, 0, 0, w, h, 0, Math.round(255 * F.a)); }
}
HS.draw = function (gr) {
    HS.bg.check(); if (!HS.bg.put(gr, 0, 0, window.Width, window.Height)) gr.FillSolidRect(0, 0, window.Width, window.Height, HS.host.bg === BASE ? T.base : HS.host.bg);
    HS.host.items.forEach(c => { if (c !== HS.menuBox && c.w > 0 && c.h > 0) c.paint(gr); });
    HS.frame.paint(gr); const m = HS.menuBox; if (m && m.w > 0 && m.h > 0) m.paint(gr);
    HS.pan.paint(gr);
};
function on_mouse_move(x, y, mask) {
    if (HS.flick && HS.flickAt(x, y)) return;
    [x, y] = HS.frame.pull(x, y);
    const H = HS.host; if (x === H.mx && y === H.my) return; H.mx = x; H.my = y; HS.watchSide(true);
    if (HS.pan.on) { HS.pan.move(y); return; }
    const c = H.captured || H.at(x, y);
    if (H.hot && H.hot !== c) H.hot.leave();
    H.hot = c; if (c) c.move(x, y, mask);
}
function on_mouse_leave() { const H = HS.host; HS.watchSide(false); if (HS.pan.on) { if (!HS.pan.held) HS.pan.stop(); H.mx = H.my = -1; return; } if (H.hot) H.hot.leave(); H.hot = null; H.mx = H.my = -1; }
function setFocusTo(c) { const H = HS.host; if (H.focused !== c) { if (H.focused) H.focused.focus(false); H.focused = c; if (c) c.focus(true); } }
function on_mouse_lbtn_down(x, y, mask) {
    [x, y] = HS.frame.pull(x, y); const H = HS.host;
    // Menu dang mo (hoac vua dong vi cu bam nay) o khung khac: cu bam chi de dong menu
    if (HS.menuAway || HS.clock() - (HS.menuGone || -1e9) < 80) { HS.menuAway = false; HS.menuGone = 0; window.NotifyOthers('hs_closemenu', true); H.captured = new Component(); return; }
    if (HS.pan.on) { HS.pan.stop(); H.captured = new Component(); return; }
    if (H.grab(x, y)) { setFocusTo(null); fb.Window.MoveStart(); return; }
    H.captured = H.at(x, y); setFocusTo(H.captured); if (H.captured) H.captured.down(x, y, mask); }
function on_mouse_lbtn_up(x0, y0, mask) {
    if (HS.flick && HS.flickAt(x0, y0, true)) return; const [x, y] = HS.frame.pull(x0, y0), H = HS.host, k = H.captured;
    if (k && Math.abs(x - H.mx) + Math.abs(y - H.my) > S(6)) { k.move(x, y, mask | 1); if (HS.flick) { HS.flickAt(x0, y0, true); return; } }      // chuot di xa roi nha ma chua kip co tin di chuyen nao
    const c = H.captured || H.at(x, y); H.captured = null; if (c) c.up(x, y, mask); }
function on_mouse_lbtn_dblclk(x, y, mask) {
    [x, y] = HS.frame.pull(x, y); const H = HS.host;
    if (HS.menuShut && HS.clock() - HS.menuShut < 500) { H.captured = new Component(); return; }   // cu bam dau vua dong menu
    if (H.grab(x, y)) { if (fb.Window.IsMaximized) fb.Window.Restore(); else fb.Window.Maximize(); return; }
    const c = H.at(x, y); H.captured = c; if (c) c.dbl(x, y, mask); }
function on_mouse_rbtn_up(x, y, mask) { if (mask & 4) return false; [x, y] = HS.frame.pull(x, y); if (HS.pan.on) { HS.pan.stop(); return true; } const c = HS.host.at(x, y); if (c) { if (c !== HS.menuBox) setFocusTo(c); c.rightUp(x, y, mask); } return true; }  // Shift + chuot phai = menu cua plugin
// ---------- Cuon nhanh bang chuot giua ----------
/**
 * Nhu trinh duyet: giu chuot giua roi keo len / xuong, cang xa diem bam cang nhanh, nha ra thi dung.
 * Bam roi nha ngay tai cho: cuon theo con tro cho toi khi bam lan nua.
 */
HS.pan = {
    on: false, held: false, c: null, sc: null, x: 0, y: 0, my: 0, part: 0, far: false, since: 0,
    start(c, x, y) {
        const sc = c.panner(x, y); if (!sc || sc.max <= 0) return;
        const H = HS.host; if (H.hot) H.hot.leave(); H.hot = null; HS.tip('');
        Object.assign(this, { on: true, held: true, c, sc, x, y, my: y, part: 0, far: false, since: HS.clock() }); window.SetCursor(32645); c.repaint();
        HS.animate('pan', dt => {
            if (!this.on) return false; if (this.sc.max <= 0 || c.w <= 0) { this.stop(); return false; }
            if (this.held && !utils.IsKeyPressed(4)) { this.up(); if (!this.on) return false; }      // nha chuot ngoai khung thi khong co tin bao
            const d = this.my - this.y, e = Math.max(0, Math.abs(d) - S(8)) / HS.scale; if (!e) return true;
            this.part += Math.sign(d) * Math.min(24000, 6 * e + 0.16 * e * e) * HS.scale * dt;
            const n = Math.trunc(this.part), was = this.sc.target; if (n) { this.part -= n; if (c.panned) c.panned(); this.sc.to(was + n, true); if (this.sc.target !== was) c.repaint(); }
            return true;
        });
    },
    move(y) { this.my = y; if (Math.abs(y - this.y) > S(8)) this.far = true; window.SetCursor(32645); },
    /** Nha chuot giua: da keo hoac giu lau thi dung, bam nhanh tai cho thi cuon tiep theo con tro. */
    up() { if (this.on && this.held) { this.held = false; if (this.far || HS.clock() - this.since > 400) this.stop(); } },
    stop() { if (!this.on) return; const c = this.c; this.on = this.held = false; this.c = this.sc = null; HS.stopAnim('pan'); window.SetCursor(32512); HS.host.mx = HS.host.my = -1; c.repaint(); },
    paint(gr) {
        if (!this.on) return; const d = S(36), x = this.x - (d >> 1), y = this.y - (d >> 1), v = this.my - this.y, a = S(18), top = this.sc.target <= 0, end = this.sc.target >= this.sc.max;
        circle(gr, x - S(1), y - S(1), d + S(2), RGBA(255, 255, 255, 60)); circle(gr, x, y, d, T.active); circle(gr, this.x - S(2), this.y - S(2), S(4), T.accent);
        icon(gr, ICON.chevronUp, 10, top ? T.active : v < -S(8) ? T.accent : T.sub, this.x - (a >> 1), y + S(1), a, S(13)); icon(gr, ICON.chevronDown, 10, end ? T.active : v > S(8) ? T.accent : T.sub, this.x - (a >> 1), y + d - S(14), a, S(13));
    }
};
function on_mouse_mbtn_down(x, y) {
    if (HS.pan.on) { HS.pan.stop(); return; } if (HS.menuAway || (HS.menuBox && HS.menuBox.open) || HS.dragLive || HS.host.captured) return;
    [x, y] = HS.frame.pull(x, y); const c = HS.host.at(x, y); if (c) HS.pan.start(c, x, y);
}
function on_mouse_mbtn_up() { HS.pan.up(); }
function on_mouse_mbtn_dblclk(x, y) { on_mouse_mbtn_down(x, y); }
function on_drag_enter(a, x, y) { HS.host.dragAt(a, x, y); }
function on_drag_over(a, x, y) { HS.host.dragAt(a, x, y); }
function on_drag_leave() { HS.dragOk = false; HS.host.dragEnd(); }
function on_drag_drop(a, x, y) { HS.host.dragAt(a, x, y, true); }
/** Lan chuot khi dang keo do ngang khung nay: cuon phan duoi con tro. Cho tha tu tinh lai o lan on_drag_over ke tiep (Windows goi lien tuc). */
HS.dragWheel = function (step) { const H = HS.host, c = H.dragOn; if (!c) return false; c.wheel(step, H.dx, H.dy); return true; };
function on_mouse_wheel(step) {
    // Dang keo thi con lan co the bao ve khung khac voi khung duoi con tro: chuyen cho dung khung
    HS.pan.stop(); if (HS.dragWheel(step)) return; if (HS.dragLive) { window.NotifyOthers('hs_dragwheel', step); return; }
    const H = HS.host, c = H.captured || H.at(H.mx, H.my); if (c) c.wheel(step, H.mx, H.my);
}
/** Doi co chu mot nac cho moi khung; 0: ve co mac dinh. */
HS.stepZoom = function (d, quiet) {
    const l = ZOOM.steps, z = !d ? l.find(q => q[0] === ZOOM.base) : d > 0 ? l.find(q => q[0] > HS.zoom) : l.slice().reverse().find(q => q[0] < HS.zoom);
    if (z && z[0] !== HS.zoom) { window.NotifyOthers('hs_zoom', z[0]); HS.setZoom(z[0]); } if (!quiet) HS.say('Text size: ' + (z || (d > 0 ? l[l.length - 1] : l[0]))[1]);
};
/** Bat / tat toan man hinh (phim tat va menu chinh). */
HS.fullScreen = function () { try { if (fb.Window) fb.Window.Fullscreen = !fb.Window.Fullscreen; } catch (e) { console.log('HS full screen: ' + e); } };
/**
 * Phim tat, moi nguoi tu doi trong menu chinh > Keyboard shortcuts. Mot phim la mot so: ma phim + 256 neu kem Ctrl + 512 neu kem Shift; 0 la khong dat.
 * Viec nao khong lam duoc ngay tai khung dang giu ban phim thi thanh phat lam ho (hs_act). ACTS: [ma, ten, phim mac dinh, giu phim thi lap lai].
 */
HS.keys = {
    CTRL: 256, SHIFT: 512, PROP: 'HS.Phim tat', wait: '', msg: '', held: 0, own: {}, skip: 10,      // skip: moi lan bam tua bao nhieu giay, 1 den 600
    ACTS: [['play', 'Play or pause', 0x20], ['next', 'Next track', 0x127], ['prev', 'Previous track', 0x125], ['fwd', 'Skip ahead 10 s', 0x227, true], ['back', 'Skip back 10 s', 0x225, true], ['up', 'Volume up', 0x126, true], ['down', 'Volume down', 0x128, true], ['mute', 'Mute', 0x14D],
        ['shuffle', 'Shuffle', 0], ['repeat', 'Repeat', 0], ['find', 'Find a track', 0x146], ['fav', 'Add to Favorites', 0], ['queue', 'Show the queue', 0], ['full', 'Full screen', 0x7A], ['bigger', 'Larger text', 0x1BB], ['smaller', 'Smaller text', 0x1BD], ['normal', 'Default text size', 0x130],
        ['bgnext', 'Next background', 0x142], ['bgcover', 'Background: album cover', 0x131], ['bgfile', 'Background: my picture', 0x132], ['bgoff', 'Background: off', 0x133]],
    NAMES: { 0x13: 'Pause', 0x20: 'Space', 0x21: 'Page Up', 0x22: 'Page Down', 0x23: 'End', 0x24: 'Home', 0x25: 'Left', 0x26: 'Up', 0x27: 'Right', 0x28: 'Down', 0x2D: 'Insert', 0xBA: ';', 0xBB: '+', 0xBC: ',', 0xBD: '-', 0xBE: '.', 0xBF: '/', 0xC0: '`', 0xDB: '[', 0xDC: '\\', 0xDD: ']', 0xDE: '\'' },
    /** Ten viec, dung voi so giay tua dang chon. */
    title(a) { return a[1].replace('10 s', this.skip + ' s'); },
    /** Phim dang dung cho mot viec. */
    of(id) { return this.own[id] !== undefined ? this.own[id] : this.ACTS.find(a => a[0] === id)[2]; },
    /** So cua phim vua bam. Phim + - o ban phim so tinh nhu phim + - thuong. */
    code(vk) { return (vk === 0x6B ? 0xBB : vk === 0x6D ? 0xBD : vk) + (utils.IsKeyPressed(0x11) ? this.CTRL : 0) + (utils.IsKeyPressed(0x10) ? this.SHIFT : 0); },
    label(id) { return this.name(this.of(id)); },
    name(k) { const v = k & 255, s = v >= 0x70 && v <= 0x87 ? 'F' + (v - 0x6F) : (v >= 0x30 && v <= 0x39) || (v >= 0x41 && v <= 0x5A) ? String.fromCharCode(v) : v >= 0x60 && v <= 0x69 ? 'Num ' + (v - 0x60) : this.NAMES[v] || ''; return s && (k & this.CTRL ? 'Ctrl+' : '') + (k & this.SHIFT ? 'Shift+' : '') + s; },
    /** Vi sao khong dat duoc phim nay; rong la dat duoc. Chu tran danh cho go tim nhanh. Mui ten tran thi duoc: dat roi thi no la phim tat, thoi di trong danh sach. */
    bar(k) {
        const v = k & 255; if (!this.name(k)) return 'That key can’t be used'; if ((v >= 0x70 && v <= 0x87) || (v >= 0x25 && v <= 0x28)) return '';
        if (k & this.CTRL) return [0x41, 0x59, 0x5A].indexOf(v) >= 0 ? this.name(k) + ' is used for editing' : '';
        if (k & this.SHIFT ? v === 0x20 || v === 0x2D : v === 0x20 || v === 0x2D || v === 0x13) return ''; return 'Hold Ctrl with that key';
    },
    use(json) { let o = {}; try { o = JSON.parse(json) || {}; } catch (e) { } this.own = {}; this.skip = Number.isInteger(o.skip) && o.skip >= 1 && o.skip <= 600 ? o.skip : 10; this.ACTS.forEach(a => { const v = o[a[0]]; if (Number.isInteger(v) && (v === 0 || (v > 0 && !this.bar(v)))) this.own[a[0]] = v; }); },
    text() { return JSON.stringify(this.skip !== 10 ? Object.assign({ skip: this.skip }, this.own) : this.own); },
    save() { const s = this.text(); window.SetProperty(this.PROP, s); window.NotifyOthers('hs_keys', s); },
    set(id, k) { const def = this.ACTS.find(a => a[0] === id)[2]; if (k === def) delete this.own[id]; else this.own[id] = k; },
    setSkip(n) { this.skip = Math.max(1, Math.min(600, Math.round(n))); this.save(); },
    /** Go so giay tuy y. */
    askSkip() {
        let s = ''; try { s = utils.InputBox(window.ID, 'Seconds to skip, 1 to 600', 'Skip length', String(this.skip), true); } catch (e) { return; }
        const n = parseFloat(String(s).replace(',', '.')); if (!(n >= 0.5 && n <= 600)) { if (String(s).trim()) HS.say('Type a number from 1 to 600'); return; }
        this.setSkip(n); HS.say('Skip length: ' + this.skip + ' s');
    },
    reset() { this.own = {}; this.skip = 10; this.msg = 'Back to the default keys'; this.stop(); this.save(); },
    // ---------- Doi phim ----------
    filter(on) { this.apply(on, !on && this.softOn, !on); },
    apply(full, on, typing) { try { if (window.SetShortcutFilter) window.SetShortcutFilter(full || on, !!typing); } catch (e) { } },
    /** Dang go chu: phim chu khong chay phim tat cua foobar2000. */
    soft(on) { this.softOn = !!on; if (!this.lock && !this.wait) this.apply(false, this.softOn, true); },
    softOn: false, lock: 0,
    /** Phim Ctrl mac dinh cua foobar2000: trong luc giu Ctrl thi ta nhan phim truoc, nen chay ho cac lenh nay. */
    CORE: { 0x14E: 'File/New playlist', 0x14F: 'File/Open...', 0x150: 'File/Preferences', 0x153: 'File/Save playlist...', 0x155: 'File/Add location...', 0x157: 'File/Remove playlist' },
    /**
     * foobar2000 nhan phim tat cua no truoc moi khung, nen Ctrl+F se mo cua so tim goc. Vua nhan Ctrl la gianh phim, tha Ctrl la tra lai.
     * Tra ve true neu phim la lenh goc da chay ho. Phim la: tra lai ngay de lan bam ke tiep toi foobar2000.
     */
    guard(vk) {
        if (vk === 0x11) { if (!this.lock && !this.wait && this.of('find') & this.CTRL) { this.lock = setInterval(() => { if (!utils.IsKeyPressed(0x11)) this.free(); }, 40); this.apply(true); } return false; }
        if (!this.lock || vk === 0x10) return false; const k = this.code(vk); if (vk === 0x12) { this.free(); return false; }
        if (this.ACTS.some(a => this.of(a[0]) === k) || !(k & this.CTRL)) return false;
        if (this.CORE[k]) { this.free(); try { fb.RunMainMenuCommand(this.CORE[k]); } catch (e) { console.log('HS keys: ' + e); } return true; }
        if ([0x41, 0x43, 0x56, 0x58, 0x59, 0x5A].indexOf(vk) < 0 && this.name(k)) this.free(); return false;
    },
    free() { if (!this.lock) return; clearInterval(this.lock); this.lock = 0; this.apply(!!this.wait, this.softOn, !this.wait); },
    grab(id) { this.wait = this.wait === id ? '' : id; this.msg = ''; this.filter(!!this.wait); },
    stop() { if (this.wait) { this.wait = ''; this.filter(false); } },
    /** Phim vua bam khi dang cho. Chi bam Ctrl / Shift / Alt thi cho tiep. */
    take(vk) {
        if ([0x10, 0x11, 0x12, 0x14, 0x5B, 0x5C, 0x90, 0xE5, 0xE7].indexOf(vk) >= 0) return; const id = this.wait, k = this.code(vk);
        if (vk === 0x1B) { this.stop(); return; } if (vk === 0x08 || vk === 0x2E) { this.set(id, 0); this.stop(); this.save(); return; }
        this.msg = this.bar(k); if (this.msg) return;
        const twin = this.ACTS.find(a => a[0] !== id && this.of(a[0]) === k); if (twin) { this.set(twin[0], 0); this.msg = 'Taken from “' + this.title(twin) + '”'; }
        this.set(id, k); this.stop(); this.save(); this.hold(vk);
    },
    items() {
        const w = this.wait; return this.ACTS.map(a => ({ t: this.title(a), hint: w === a[0] ? 'Press a key' : this.label(a[0]) || 'Not set', keep: true, f: () => this.grab(a[0]) }))
            .concat([{ t: 'Skip length', step: { v: this.skip + ' s', wide: ['600 s'], less: this.skip > 1 && (() => this.setSkip(this.skip - 1)), more: this.skip < 600 && (() => this.setSkip(this.skip + 1)), ask: () => this.askSkip() } }, { t: this.msg || (w ? 'Esc cancels, Delete clears' : 'Click one to change its key'), note: true }, { t: 'Reset to defaults', off: !Object.keys(this.own).length && this.skip === 10, keep: true, f: () => this.reset() }]);
    },
    // ---------- Bam phim ----------
    hold(vk) { if (this.held) clearInterval(this.held); this.heldKey = vk; this.held = setInterval(() => { if (!utils.IsKeyPressed(vk)) { clearInterval(this.held); this.held = this.heldKey = 0; } }, 40); },
    /** Tra ve true neu phim nay la phim tat. Nhuong khi dang go chu (tru F1-F24), dang go tim nhanh ten co dau cach, hoac dang mo menu. */
    press(vk, f) {
        const k = this.code(vk), hit = c => this.ACTS.find(q => this.of(q[0]) === c), a = hit(k) || (k === 0x3BB ? hit(0x1BB) : undefined);      // Ctrl+Shift+= cung la Ctrl +
        if (!a || (HS.menuBox && HS.menuBox.open) || utils.IsKeyPressed(0x12)) return false; if (f && f.typing && !(vk >= 0x70 && vk <= 0x87) && !(a[0] === 'find' && k & this.CTRL)) return false; if (vk === 0x20 && k === vk && f && f.ahead && f.ahead.text) return false;
        if (vk >= 0x25 && vk <= 0x28 && k === vk && f && f.h1) return false;      // cua so tim loi, tim bia dang mo: mui ten chon ket qua o do
        if (!a[3]) { if (this.held && this.heldKey === vk) return true; this.hold(vk); }
        if (a[0] === 'play') fb.PlayOrPause(); else if (a[0] === 'find') HS.startFind(); else if (a[0].slice(0, 2) === 'bg') HS.bg.key(a[0].slice(2)); else if (a[0] === 'full') HS.fullScreen(); else if (a[0] === 'bigger' || a[0] === 'smaller' || a[0] === 'normal') HS.stepZoom(a[0] === 'bigger' ? 1 : a[0] === 'smaller' ? -1 : 0); else if (a[0] === 'queue') { HS.host.emit('queueview'); window.NotifyOthers('hs_queue', ''); } else { HS.host.emit('act', a[0]); window.NotifyOthers('hs_act', a[0]); }
        return true;
    }
};
HS.keys.use(window.GetProperty(HS.keys.PROP, '{}'));
/**
 * Tim bai: dua con tro vao o tim cua cot trai. Script khong chuyen duoc ban phim sang khung khac, nen khung dang giu ban phim
 * nhan phim roi chuyen tiep (relay) cho toi khi o tim dong hoac nguoi dung bam cho khac. HS.findHere: ham mo o tim, chi cot trai co.
 */
HS.findHere = null;
HS.relay = {
    typing: true, prev: null,
    keyDown(vk) { window.NotifyOthers('hs_typekey', vk); },
    char(code) { window.NotifyOthers('hs_typechar', code); },
    focus(on) { HS.keys.soft(on); if (!on) window.NotifyOthers('hs_typeend', ''); },
    off() { const H = HS.host; if (H.focused === this) setFocusTo(this.prev && this.prev.w > 0 ? this.prev : H.items[0]); this.prev = null; }
};
HS.startFind = function () {
    if (HS.findHere) { HS.findHere(false); return; }
    const H = HS.host; if (H.focused !== HS.relay) { HS.relay.prev = H.focused; setFocusTo(HS.relay); } window.NotifyOthers('hs_findbox', '');
};

/**
 * Hen gio tat nhac. at: luc tat (Date.now), 0 la khong hen; pick: so phut da chon. "After this track" dung thang co san cua foobar2000 (fb.StopAfterCurrent).
 * Moi khung deu biet gio hen de hien; chi thanh phat (owner) dem gio va tat. Khoi dong lai foobar2000 thi het hen.
 */
HS.sleep = {
    MINS: [15, 30, 45, 60, 90], at: 0, pick: 0, owner: false, timer: 0,
    get on() { return !!this.at || !!fb.StopAfterCurrent; },
    get left() { return Math.max(1, Math.ceil((this.at - Date.now()) / 60000)); },
    label() { return this.at ? this.left + ' min left' : fb.StopAfterCurrent ? 'After this track' : 'Off'; },
    tip() { return this.at ? 'Music stops in ' + this.left + ' min' : 'Music stops after this track'; },
    tell() { window.NotifyOthers('hs_sleep', JSON.stringify([this.at, this.pick])); this.arm(); HS.host.emit('sleep'); },
    /** Tin tu khung khac; rong: khung vua mo hoi gio hen. */
    learn(s) { if (!s) { if (this.owner && this.at) this.tell(); return; } const a = JSON.parse(s); this.at = a[0]; this.pick = a[1]; this.arm(); HS.host.emit('sleep'); },
    /** min: so phut, 0 thoi hen, -1 het bai dang phat. */
    set(min) {
        this.at = min > 0 ? Date.now() + min * 60000 : 0; this.pick = min > 0 ? min : 0; const last = min < 0; if (!!fb.StopAfterCurrent !== last) fb.StopAfterCurrent = last;
        this.tell(); HS.say(min ? this.tip() : 'Sleep timer off');
    },
    arm() { clearTimeout(this.timer); this.timer = 0; if (this.owner && this.at) this.timer = setTimeout(() => this.check(), Math.max(0, Math.min(30000, this.at - Date.now()))); },
    check() {
        this.timer = 0; if (Date.now() < this.at) { this.arm(); return; }
        this.at = this.pick = 0; this.tell(); if (HS.yt.has) window.NotifyOthers('hs_ytstop', ''); if (fb.IsPlaying && !fb.IsPaused) fb.Stop();      // dang tam dung thi de yen, giu cho dang nghe
    },
    items() {
        const m = this.at ? this.pick : fb.StopAfterCurrent ? -1 : 0;
        return [{ t: 'Off', on: !m, f: () => this.set(0) }].concat(this.MINS.map(n => ({ t: n + ' minutes', on: m === n, f: () => this.set(n) })), [{ t: 'After this track', on: m === -1, off: !fb.IsPlaying, f: () => this.set(-1) }]);
    }
};
function on_playlist_stop_after_current_changed() { HS.host.emit('sleep'); }
function on_key_down(vk) {
    if (HS.pan.on) { HS.pan.stop(); if (vk === 0x1B) return; }
    if (vk === 0xA6 || vk === 0xA7) { HS.back(vk === 0xA6 ? -1 : 1); return; }      // phim Back / Forward
    if (HS.menuAway) { window.NotifyOthers('hs_menukey', vk); return; }     // menu ve o khung khac
    const f = HS.host.focused;
    if ((vk === 0x5A || vk === 0x59) && HS.undoStep && !(f && f.typing) && utils.IsKeyPressed(0x11)) { HS.undoStep(vk === 0x59 || utils.IsKeyPressed(0x10)); return; }
    if (HS.keys.guard(vk) || HS.keys.press(vk, f)) return;
    if (vk === 0x1B && !HS.menuHost && !(f && f.typing)) window.NotifyOthers('hs_view', null);      // dong anh bia dang xem o khung giua
    if (HS.host.focused) HS.host.focused.keyDown(vk); }
function on_char(code) { if (HS.host.focused) HS.host.focused.char(code); }
function on_focus(f) { if (!f) HS.pan.stop(); if (!f) setFocusTo(null); }
function on_playback_new_track(h) { HS.loadNow(); }
function on_playback_stop(reason) { if (reason !== 2) HS.loadNow(); HS.host.emit('state', reason); }
function on_playback_pause() { HS.host.emit('state'); }
function on_playback_starting() { HS.host.emit('state'); }
function on_playback_seek(t) { HS.host.emit('time', t); }
function on_playback_time(t) { HS.host.emit('time', t); }
function on_playback_edited() { HS.loadNow(); }
function on_playback_order_changed() { HS.host.emit('order'); }
function on_playback_queue_changed() { HS.host.emit('queue'); }
function on_output_device_changed() { if (HS.out) HS.out.read(); HS.host.emit('output'); }
function on_volume_change() { HS.host.emit('volume'); }
function on_playlist_switch() { HS.host.emit('playlist_switch'); }
function on_playlists_changed() { HS.host.emit('playlists'); }
function on_playlist_items_added(p) { HS.host.emit('playlist_items', p); }
function on_playlist_items_removed(p) { HS.host.emit('playlist_items', p); }
function on_playlist_items_reordered(p) { HS.host.emit('playlist_items', p); }
function on_playlist_items_selection_change() { HS.host.emit('selection'); }
function on_item_focus_change(p, a, b) { HS.host.emit('focus_item', p, b); }
function on_metadb_changed(list) { HS.host.emit('metadb', list); }
function on_library_items_added() { HS.host.emit('library'); }
function on_library_items_removed() { HS.host.emit('library'); }
function on_library_items_changed() { HS.host.emit('library'); }
