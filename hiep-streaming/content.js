'use strict';
// Hiep Streaming - vùng nội dung: danh sách bài (playlist / thư mục / album) và lưới album.
// Tên toàn cục trong file này đều bắt đầu bằng CT / ct / Ct để không đụng file khác.

const CT = HS.sized({
    CHUNK: 2000,                 // số bài xử lý mỗi nhịp khi dựng danh mục album
    LEADS: 6,                    // số album thử lần lượt để tìm bìa cho một nghệ sĩ
    PL_NAME: 'Now playing album',
    NO_LIB: ['Your library is empty', 'Choose your music folder in library settings. foobar2000 scans it and your music shows up here.', 'Open library settings'],
    ARTIST_SORTS: [['name', 'Name'], ['tracks', 'Most tracks'], ['added', 'Recently added']],
    SORTS: [['added', 'Recently added'], ['name', 'Name'], ['artist', 'Artist'], ['year', 'Year'], ['random', 'Random']]
}, () => ({ M: S(24), INSET: S(16), ROW: S(56), SLIM: S(36), GROUP: S(64), GAP: S(18), HEAD: S(36), BAR: S(48), THUMB: S(44), SCROLL: S(14) }));
const CT_TF = {
    file: fb.TitleFormat('%filename%'),
    order: fb.TitleFormat('$if(%discnumber%,$num(%discnumber%,3),001)|$if(%tracknumber%,$num(%tracknumber%,5),99999)|%path%'),
    tree: fb.TitleFormat('$directory_path(%path%)|[%album%]|$if(%discnumber%,$num(%discnumber%,3),001)|$if(%tracknumber%,$num(%tracknumber%,5),99999)|%path%'),
    year: fb.TitleFormat('$if(%date%,$year(%date%))'),
    num: fb.TitleFormat('[%tracknumber%]'),
    added: fb.TitleFormat('$if2(%added%,%last_modified%)')
};
const CT_HAND = 32649, CT_ARROW = 32512;

// ---------- Tiện ích ----------
const CT_FOLD = (function () {
    const m = {};
    [['a', 'àáạảãâầấậẩẫăằắặẳẵäåāą'], ['e', 'èéẹẻẽêềếệểễëēęě'], ['i', 'ìíịỉĩîïī'], ['o', 'òóọỏõôồốộổỗơờớợởỡöøō'],
        ['u', 'ùúụủũưừứựửữûüūů'], ['y', 'ỳýỵỷỹÿ'], ['d', 'đď'], ['c', 'çćč'], ['n', 'ñńň'], ['s', 'śšş'], ['z', 'źżž'], ['ss', 'ß']]
        .forEach(p => { for (const ch of p[1]) m[ch] = p[0]; });
    return m;
})();
/** Chữ thường, bỏ dấu (cả dạng dựng sẵn lẫn dấu tổ hợp), đ -> d. */
function ctFold(s) {
    s = String(s || '').toLowerCase();
    if (!/[^\x00-\x7f]/.test(s)) return s;
    return s.replace(/[^\x00-\x7f]/g, ch => {
        const r = CT_FOLD[ch]; if (r !== undefined) return r;
        const k = ch.charCodeAt(0); return k >= 0x300 && k <= 0x36f ? '' : ch;
    });
}
function ctWords(q) { return ctFold(q).split(/\s+/).filter(w => w); }
function ctMatch(hay, words) { for (let i = 0; i < words.length; i++) if (!HS.hasWord(hay, words[i])) return false; return true; }
function ctNum(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); }
function ctDuration(sec) {
    sec = Math.round(sec || 0);
    if (sec < 60) return sec + ' sec';
    const total = Math.round(sec / 60), h = Math.floor(total / 60), m = total % 60;
    return h ? h + ' hr' + (m ? ' ' + m + ' min' : '') : m + ' min';
}
/** Số track trong thẻ, bỏ số 0 đầu và phần tổng ("03/12" -> "3"). */
function ctTrackNo(h) { return CT_TF.num.EvalWithMetadb(h).replace(/\s*\/.*$/, '').replace(/^0+(?=\d)/, ''); }
/** Mức Hi-Res chung của các bài: '' nếu có bài không đạt; cùng mức thì '24/96', lẫn nhiều mức thì '24'. */
function ctHiRes(hr, from, to) {
    let v = hr[from] || '';
    for (let i = from; i < to; i++) { if (!hr[i]) return ''; if (hr[i] !== v) v = '24'; }
    return v;
}
function ctLighter(c) { return mix(c, RGB(255, 255, 255), 0.16); }
let ctMeasureGr = null;
/** Đo chữ ngoài on_paint. */
function ctTextWidth(str, font) {
    if (!ctMeasureGr) ctMeasureGr = GX.CreateImage(1, 1).GetGraphics();
    return Math.ceil(ctMeasureGr.CalcTextWidth(str, font)) || 0;
}
function ctRepaint(x, y, w, h) { if (w > 0 && h > 0) window.RepaintRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function ctSlice(list, from, to) {
    const c = list.Clone(), n = c.Count;
    if (to < n) c.RemoveRange(to, n - to);
    if (from > 0) c.RemoveRange(0, from);
    return c;
}
function ctBump(map, k) { if (k) map.set(k, (map.get(k) || 0) + 1); }
function ctTop(map) {
    let name = '', count = 0;
    map.forEach((c, k) => { if (c > count) { count = c; name = k; } });
    return { name, count };
}
function ctFolderName(path) {
    const parts = String(path).split(/[\\/]/).filter(p => p);
    let name = parts.length ? parts[parts.length - 1] : 'Unknown folder';
    // Thư mục con kiểu "CD 1" không nói lên gì: ghép tên thư mục cha.
    if (parts.length > 1 && /^(cd|dis[ck]|đĩa)\s*[\d.]+$/i.test(name)) name = parts[parts.length - 2] + ' (' + name + ')';
    return name;
}
/** Nhãn album từ số lần xuất hiện của từng tag. Tag phải phủ ít nhất 1/3 số bài, nếu không thì dùng tên thư mục. */
function ctDescribe(key, count, albums, artists) {
    const al = ctTop(albums), ar = ctTop(artists), folder = ctFolderName(key);
    return {
        key, count, folder,
        name: al.count * 3 >= count && al.name ? al.name : folder,
        artist: !ar.count ? '' : (ar.count * 10 >= count * 6 ? ar.name : 'Various artists'),
        items: null
    };
}
/** Album chứa một bài bất kỳ (cùng thư mục), không cần chờ dựng xong danh mục. */
function ctAlbumOf(handle, fallback) {
    const key = TF.folder.EvalWithMetadb(handle), web = HS.yt.is(handle), own = web ? TF.album.EvalWithMetadb(handle) : '';      // bai YouTube deu chung mot "thu muc": gom theo ten album
    const pick = list => {
        const out = fb.CreateHandleList(), f = TF.folder.EvalWithMetadbs(list), al = web ? TF.album.EvalWithMetadbs(list) : f;
        for (let i = 0; i < f.length; i++) if (f[i] === key && (!web || (own ? al[i] === own : list[i].Compare(handle)))) out.Add(list[i]);
        return out;
    };
    let items = pick(fb.GetLibraryItems());
    if (!items.Count) items = pick(fallback);
    const al = new Map(), ar = new Map();
    TF.album.EvalWithMetadbs(items).forEach(v => ctBump(al, v));
    TF.artist.EvalWithMetadbs(items).forEach(v => ctBump(ar, v));
    const a = ctDescribe(key, items.Count, al, ar);
    items.OrderByFormat(CT_TF.order, 1);
    a.items = items;
    return a;
}

// ---------- Nghệ sĩ ----------
const CT_CREDIT = /\s*[;,]\s*|\s+(?:&|-|\/|x|vs\.?|feat\.?|ft\.?|featuring|with)\s+/i;
/** Tên ghi trên bài -> từng người: [{ key, name }]. */
function ctParts(raw) { const seen = new Set(); return String(raw).split(CT_CREDIT).map(n => ({ key: ctFold(n).trim(), name: n.trim() })).filter(p => p.key && !seen.has(p.key) && seen.add(p.key)); }
function ctCredits(raw) { return raw.split(CT_CREDIT).map(s => ctFold(s).trim()).filter(s => s); }
/** Tên ghép "A & B": parts là từng người, trang nghệ sĩ gộp bài của tất cả; pick: khoá của người đang lọc riêng ('' = tất cả). */
function ctArtist(name) { const p = ctParts(name); return { key: ctFold(name).trim(), name, items: null, own: 0, parts: p.length > 1 ? p.map(q => ({ key: q.key, name: q.name, items: null, parts: [] })) : [], pick: '' }; }
/** Các bài có nghệ sĩ này (kể cả hát chung; tên ghép thì của mọi người trong đó), album mới trước, trong album theo số bài. */
function ctArtistItems(a, fallback) {
    if (a.items) return a.items;
    const pick = list => {
        const raw = TF.artist.EvalWithMetadbs(list), seen = new Map(), hits = fb.CreateHandleList(), keys = new Set([a.key].concat(a.parts.map(p => p.key))); a.own = 0;
        for (let i = 0; i < raw.length; i++) { const r = raw[i]; if (!r) continue; let ok = seen.get(r); if (ok === undefined) { const k = ctFold(r).trim(); seen.set(r, ok = k === a.key ? 2 : keys.has(k) || ctCredits(r).some(c => keys.has(c)) ? 1 : 0); } if (ok) hits.Add(list[i]); if (ok === 2) a.own++; }
        return hits;
    };
    let hits = pick(fb.GetLibraryItems()); if (!hits.Count && fallback) hits = pick(fallback);
    const year = CT_TF.year.EvalWithMetadbs(hits), al = TF.album.EvalWithMetadbs(hits), dir = TF.folder.EvalWithMetadbs(hits), od = CT_TF.order.EvalWithMetadbs(hits), best = new Map(), s = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
    const key = al.map((v, i) => (v ? ctFold(v) : '\uffff') + '|' + dir[i]); key.forEach((k, i) => { if (!(best.get(k) >= year[i])) best.set(k, year[i]); });
    const out = fb.CreateHandleList(); key.map((k, i) => i).sort((p, q) => s(best.get(key[q]), best.get(key[p])) || s(key[p], key[q]) || s(od[p], od[q])).forEach(i => out.Add(hits[i]));
    a.items = out; return out;
}

/** Đưa cả danh sách vào playlist tạm rồi phát từ bài thứ idx. */
/** Phat ca danh sach, bat dau tu bai idx. Bai YouTube thi mo san truoc (now: da mo xong). */
function ctPlayItems(items, idx, now) {
    if (!items || !items.Count) return;
    if (!now && HS.yt.has && typeof YT !== 'undefined') { const h = items[Math.min(Math.max(idx, 0), items.Count - 1)]; if (HS.yt.is(h)) { YT.open(h, () => ctPlayItems(items, idx, true)); return; } YT.stop(); }
    const pl = plman.FindOrCreatePlaylist(CT.PL_NAME, true);
    plman.UndoBackup(pl);
    plman.ClearPlaylist(pl);
    plman.InsertPlaylistItems(pl, 0, items, false);
    plman.ExecutePlaylistDefaultAction(pl, Math.min(Math.max(idx, 0), items.Count - 1));
}
function ctAllows(pl, action) { return pl >= 0 && plman.GetPlaylistLockedActions(pl).indexOf(action) < 0; }

/**
 * Menu chuột phải: mục riêng ở trên, lệnh của foobar2000 cho items ở dưới.
 * own: [[nhãn, hàm, bật?, phím tắt?], ...] hoặc mục viết sẵn kiểu menu.js; init(manager) nạp ngữ cảnh cho menu gốc.
 */
function ctMenu(x, y, own, items, init) {
    HS.popup(x, y, own.map(o => Array.isArray(o) ? { t: o[0], f: o[1], off: o[2] === false, hint: o[3] } : o).concat(['-'], HS.trackMenu(x, y, items, init)));
}
function ctQueueAndAppend(items, from) {
    const ap = plman.ActivePlaylist, own = [['Add to queue', () => {
        if (HS.yt.now) YT.queued(items);
        for (let i = 0; i < items.Count; i++) plman.AddItemToPlaybackQueue(items[i]);
    }]].concat(from ? [from] : []);
    if (ap >= 0 && plman.GetPlaylistName(ap) !== CT.PL_NAME) own.push(['Add to “' + plman.GetPlaylistName(ap) + '”', () => {
        plman.UndoBackup(ap); plman.InsertPlaylistItems(ap, plman.PlaylistItemCount(ap), items, false);
        HS.noteItems(ap, 'Added ' + HS.tracks(items.Count) + ' to “' + plman.GetPlaylistName(ap) + '”');
    }, ctAllows(ap, 'AddItems')]);
    return own;
}
// ---------- Thêm / chuyển bài sang playlist khác ----------
const CT_SENT = [];      // GUID các playlist vừa nhận bài, mới nhất trước; chỉ nhớ trong phiên này
function ctAuto(pl) { try { return !!plman.IsAutoPlaylist(pl); } catch (e) { return false; } }
/** Playlist này nhận bài được: không khoá, không tự động, không phải playlist tạm của giao diện. */
function ctTakes(pl) { const n = plman.GetPlaylistName(pl); return n !== CT.PL_NAME && n !== 'Now playing library' && HS.canAdd(pl) && !ctAuto(pl); }
/** Mục menu cho items. src: playlist nguồn (-1: không có); cut: { ok(), run(tên đích) } gỡ bài khỏi nguồn, không có thì chỉ thêm. */
function ctSendMenu(items, src, cut) {
    const all = []; for (let p = 0; p < plman.PlaylistCount; p++) if (p !== src && ctTakes(p)) all.push({ id: HS.plId(p), t: plman.GetPlaylistName(p) });
    const last = CT_SENT.map(id => all.find(q => q.id === id)).filter(Boolean), list = last.concat(['-'], all.filter(q => last.indexOf(q) < 0), ['-', { id: '', t: 'New playlist' }]);
    const sub = c => list.map(q => q === '-' ? q : { t: q.t, f: () => ctSend(items, q.id, c) });
    return [{ t: 'Add to playlist', sub: sub(null) }].concat(cut ? [{ t: 'Move to playlist', sub: sub(cut) }] : []);
}
function ctMoved(n, from, to) { return 'Removed ' + HS.tracks(n) + ' from “' + from + '”, now in “' + to + '”'; }
/** Chèn vào đích trước, đếm lại thấy đủ rồi mới gỡ khỏi nguồn. Mỗi playlist một bước nhật ký: Ctrl+Z lần đầu trả bài về nguồn, lần hai mới bỏ ở đích, nên không lúc nào mất bài. */
function ctSend(items, id, cut) {
    if (cut && !cut.ok()) { HS.say('The playlist changed, so nothing was done'); return; }
    const fresh = !id; let p = -1;
    if (fresh) {
        let s = ''; try { s = utils.InputBox(window.ID, 'Playlist name', 'New playlist', 'New playlist', true).trim(); } catch (e) { return; }
        if (!s) return; p = plman.CreatePlaylist(plman.PlaylistCount, s); id = HS.plId(p);
    } else { p = plman.FindByGUID(id); if (p < 0 || !ctTakes(p)) { HS.say('That playlist is locked or no longer exists'); return; } plman.UndoBackup(p); }
    const n = plman.PlaylistItemCount(p), name = plman.GetPlaylistName(p); plman.InsertPlaylistItems(p, n, items, false);
    const got = plman.PlaylistItemCount(p) - n; if (fresh) HS.note({ k: 'create', id }, 'Created playlist “' + name + '” with ' + HS.tracks(got)); else if (got > 0) HS.noteItems(p, 'Added ' + HS.tracks(got) + ' to “' + name + '”');
    if (got < items.Count) { HS.say('Not every track could be added to “' + name + '”'); return; }
    const k = CT_SENT.indexOf(id); if (k >= 0) CT_SENT.splice(k, 1); CT_SENT.unshift(id); CT_SENT.length = Math.min(CT_SENT.length, 5);
    if (cut) { if (cut.ok()) cut.run(name); else HS.say('Added to “' + name + '”, but nothing was removed: the playlist changed'); }
}

function ctLibrarySettings() { if (!fb.RunMainMenuCommand('Library/Configure')) fb.ShowPreferences(); }

/** Ảnh trong kho; khi đang cuộn nhanh thì chỉ xem, không xin tải thêm. */
function ctCover(cache, key, handleFn, mayLoad) {
    if (cache.map.has(key)) return cache.get(key, null);
    return mayLoad ? cache.get(key, handleFn()) : undefined;
}
function ctDrawCover(gr, img, x, y, size, radius) {
    if (img) gr.DrawImage(img, x, y, size, size, 0, 0, img.Width, img.Height, 0, 255);
    else if (img === null) HS.drawNoCover(gr, x, y, size, radius);
    else roundRect(gr, x, y, size - 1, size - 1, radius, HS.bg.on ? RGBA(255, 255, 255, 16) : T.raised);   // bia da bo goc cung hut 1 px; đang tải: ô trơn, chưa vội hiện nốt nhạc
}
/** Bài đầu, bài thứ hai và bài giữa của album: thử lần lượt cho tới khi có bìa. Nghệ sĩ (có from): hết album tiêu biểu thì tới các album khác. */
function ctLeads(a) { if (a.from) return [].concat(...a.from.map(ctLeads)); const x = a.idx, n = x.length; return Array.from(new Set([0, 1, n >> 1])).filter(i => i < n).map(i => a.src[x[i]]); }
/** Cỡ chữ lớn nhất mà tên còn vừa một dòng: [font, chiều cao dòng]. */
function ctHeroFont(name, w, from) {
    const o = [[TYPE.hero, S(60)], [TYPE.heroMid, S(44)], [TYPE.heroSmall, S(32)]];
    return o.slice(from || 0).find(q => ctTextWidth(name, q[0]()) <= w) || o[2];
}
/** Ánh màu bìa ở đầu trang, nối tiếp dải visualizer phía trên. */
function ctGlow(gr, x, y, w, h) { if (h > 2 && !HS.bg.on) { gr.FillGradRect(x, y - 1, w, h, 90, mix(T.base, T.wash, 0.6), T.base, 1); gr.FillSolidRect(x, y + h - 2, w, 2, T.base); } }
/** Trạng thái trống ở giữa vùng nội dung. Trả về hộp nút (toạ độ panel) hoặc null. */
function ctEmpty(gr, box, glyph, title, body, button, hot) {
    const w = Math.min(S(420), box.w - 2 * CT.M), x = box.x + Math.round((box.w - w) / 2);
    const lines = Math.min(3, Math.max(1, (gr.EstimateLineWrap(body, TYPE.body(), Math.max(1, w)) || []).length >> 1)), bh = lines < 3 ? S(4) + lines * S(20) : S(60), rest = S(40) + bh + (button ? S(20) + S(40) : 0), pic = box.h >= rest + S(64) + S(32), total = rest + (pic ? S(64) : 0);      // khung thấp thì bỏ hình, chữ và nút vẫn nằm gọn trong thẻ
    let y = box.y + Math.max(S(12), Math.round((box.h - total) * 0.42));
    if (w <= 0) return null;
    if (pic) { if (glyph === ICON.heart) HS.heart(gr, true, 44, 0, x, y, w, S(48)); else icon(gr, glyph, 40, ctDim(T.base, true), x, y, w, S(48)); y += S(64); }
    text(gr, title, ctTextWidth(title, TYPE.title()) <= w ? TYPE.title() : TYPE.section(), T.text, x, y, w, S(32), DT.C); y += S(40);
    text(gr, body, TYPE.body(), ctDim(T.base), x, y, w, S(60), DT.WRAP | 1); y += bh + S(20);
    if (!button) return null;
    const bw = ctTextWidth(button, TYPE.bodyBold()) + S(40);
    const b = { x: box.x + Math.round((box.w - bw) / 2), y, w: bw, h: S(40) };
    roundRect(gr, b.x, b.y, b.w, b.h, Math.floor(b.h / 2), hot ? RGB(255, 255, 255) : T.text);
    text(gr, button, TYPE.bodyBold(), T.rail, b.x, b.y, b.w, b.h, DT.C);
    return b;
}

// ---------- Cuộn và thu gọn dải sóng nhạc ----------
/** Scroller biết cú cuộn nào do người dùng, và dời theo được khi panel cao thấp đổi giữa lúc đang cuộn. */
class CtScroller extends Scroller {
    constructor(owner) { super(owner); this.byHand = false; this.carry = 0; }
    /** Xếp lại bố cục: giữ nguyên cú cuộn đang chạy (chỉ kẹp lại), không nhảy thẳng tới đích. */
    set(content, view, box) {
        const c = this.carry, k = v => Math.min(this.max, Math.max(0, v)); this.carry = 0; this.content = content; this.view = view; this.box = box;
        if (c) this.shift(c); this.target = Math.round(k(this.target)); if (this.moving) this.pos = k(this.pos); else { this.pos = this.target; this.vel = 0; }
    }
    /** Dời cả chỗ đang đứng lẫn đích; đích là đầu trang thì vẫn là đầu trang. */
    shift(d) { if (this.target > 0) this.target += d; this.pos += d; }
    to(v, instant) {
        const was = this.target; super.to(v, instant); const H = this.owner.host, F = H.fold, d = this.target - was; if (H.cur !== this.owner) return;
        if (this.byHand || this.dragging || (HS.pan.on && HS.pan.sc === this)) { if (d) F.user(Math.sign(d)); } else if (d) F.program(); F.check();
    }
    /** Chạy fn như một thao tác cuộn của người dùng; dir: chiều muốn đi; đang ở đầu trang mà vẫn cuộn lên thì cũng tính là một lần cuộn. */
    hand(fn, dir) { const was = this.target; this.byHand = true; try { return fn(); } finally { this.byHand = false; if (dir < 0 && this.target === was && this.owner.host.cur === this.owner) this.owner.host.fold.user(dir); } }
    down(x, y) { return this.hand(() => super.down(x, y)); }
}
/**
 * Giao ước với panel visualizer: người dùng cuộn xuống quá S(300) thì gửi 'hs_scroll' = 'down', về tới đầu trang (S(4)) thì gửi 'top', mỗi chiều một lần.
 * Visualizer báo 'hs_visfold' ngay trước khi đổi chiều cao; trong 1 giây sau đó, khung này cao thêm bao nhiêu thì vị trí cuộn lùi bấy nhiêu nên các hàng đứng yên trên màn hình.
 * Không dao động: 'down' chỉ gửi khi tay đang cuộn xuống; đầu trang do việc thu gọn đẩy tới (held) thì không tính là về đầu trang cho tới khi tay cuộn lên.
 */
class CtFold {
    constructor(host) { this.host = host; this.sent = 'top'; this.dir = 0; this.held = false; this.until = -1e9; this.timer = 0; }
    user(dir) { this.dir = dir; if (dir < 0) this.held = false; this.check(); }
    program() { this.dir = 0; this.held = false; }
    /** Vừa sang màn khác: chờ một nhịp rồi mới xem có ở đầu trang không (nút Back còn đưa về chỗ cũ ngay sau đó). */
    soon() { this.program(); if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; this.check(); }, 30); }
    check() {
        const v = this.host.cur; if (!v || this.timer) return; const p = v.scroll.offset, t = v.scroll.target;
        if (this.sent === 'top') { if (this.dir > 0 && p > S(300) && t > S(300)) this.send('down'); } else if (!this.held && p <= S(4) && t <= S(4)) this.send('top');
    }
    send(k) { this.sent = k; window.NotifyOthers('hs_scroll', k); }
    get open() { return HS.clock() < this.until; }
    /** Khung vừa cao thêm dh (âm: thấp đi). run: xếp lại bố cục theo chiều cao mới. */
    carry(v, dh, run) {
        const s = v.scroll, H = HS.host, P = HS.pan, top = s.target <= 0 && s.offset <= S(4); s.carry = top ? 0 : -dh; run(); s.carry = 0; this.dir = 0; if (!top && s.offset <= S(4)) this.held = true;
        // Khung lớn lên phía trên nên con trỏ đứng yên cũng đổi toạ độ trong khung
        if (this.host.inside && H.my >= 0) H.my += dh; if (P.on && P.sc === s) { P.y += dh; P.my += dh; } if (v.held) v.held.y += dh; if (v.press && v.press.y) v.press.y += dh;
        if (s.dragging) { const t = s.thumb(); if (t) s.grab = H.my - t.y; } v.seenPos = s.pos; v.rehover(true); v.repaint();
    }
}

// ---------- Phần chung của các màn hình ----------
/** Một màn hình cuộn được trong Content. Lớp con có zoneAt(x, y) và setZone(zone, quiet). */
class CtView extends Component {
    constructor(host) {
        super();
        this.host = host; this.scroll = new CtScroller(this); this.seenPos = 0;
        this.query = ''; this.words = []; this.zone = null; this.press = null; this.emptyBtn = null;
    }
    get shown() { return this.host.cur === this; }
    repaint() {
        if (!this.shown) return; if (this.host.cur === this) this.host.fold.check();
        // Cuộn làm nội dung trôi dưới con trỏ đứng yên: tính lại ô đang trỏ.
        if (this.scroll.pos !== this.seenPos) { this.seenPos = this.scroll.pos; this.rehover(true); }
        ctRepaint(this.x, this.y, this.w, this.h);
    }
    rehover(quiet) {
        const H = HS.host; if (!this.shown || !this.host.inside || H.captured) return;
        this.setZone(this.zoneAt(H.mx, H.my), quiet);
    }
    setScroll(content) { this.scroll.set(content, this.h, { x: this.x + this.w - CT.SCROLL, y: this.y + S(8), w: CT.SCROLL, h: Math.max(1, this.h - S(16)) }); }      // chừa hai góc bo của thẻ
    leave() { this.setZone(null); if (this.scroll.hot) { this.scroll.hot = false; this.repaint(); } }
}

// ---------- Danh sách bài ----------
/**
 * kind = 'playlist' (playlist đang mở), 'folder' (HS.nav.folder) hoặc 'album' (HS.nav.album).
 * Ba kiểu dòng: đầu nhóm album (GROUP), bài trong nhóm (SLIM, không ảnh) và bài lẻ (ROW, có ảnh + cột Album).
 */
class CtTrackList extends CtView {
    constructor(host, kind) {
        super(host);
        this.kind = kind; this.d = this.blank(); this.rows = null; this.scrollBefore = 0; this.spots = new Map();      // spots: GUID playlist -> cho dang cuon, chi nho trong phien nay
        this.glow = 0; this.glowOn = -1;
        this.playing = -1; this.follow = -1;                 // follow: bài phát gần nhất, để biết có nên cuộn theo
        this.sel = new Set(); this.focusI = -1; this.anchor = -1; this.ownFocus = -1;
        this.dirty = true; this.timer = 0; this.heroCache = null; this.heroImg = undefined;
        this.box = {}; this.heroH = 0; this.barH = 0;
        this.held = null; this.dropAt = -1; this.dropStay = false;                  // held: dòng vừa nhấn, có thể thành kéo; dropAt: vị trí sẽ chèn khi thả; dropStay: thả ở đó thì bài không đổi chỗ, không vẽ vạch
        this.tops = []; this.gi = []; this.groups = []; this.listH = 0; this.grouped = false; this.loose = true;
        this.face = null; this.faces = new Map();            // face: bìa riêng của playlist (look.js); null thì dùng bìa bài đang phát như thư mục / album
    }
    /** Chọn bìa cho playlist đang mở. Vài playlist gần đây được giữ lại để mở lại là có ngay. */
    dress() {
        this.face = null; const d = this.d; if (!this.isPl || !HS.look || d.pl < 0 || !d.n) return;
        const id = HS.plId(d.pl), mode = HS.look.mode(id, d.pl); if (mode === 'play') return;
        const src = mode === 'heart' ? { heart: true } : mode === 'file' ? { file: HS.look.DIR + HS.look.get(id).f } : { leads: this.leads() }, sig = [id, mode, src.file || ''].concat((src.leads || []).map(l => l[0])).join('\n');
        let f = this.faces.get(sig); if (f) this.faces.delete(sig);
        else { f = new PlaylistFace(sig, d.name, () => { if (this.face === f && this.shown) this.repaint(); }); f.build(src); }
        f.name = d.name; this.faces.set(sig, f); this.face = f; while (this.faces.size > 5) this.faces.delete(this.faces.keys().next().value);
    }
    /** Các album có nhiều bài nhất trong playlist, mỗi album một bài: [[khoá bìa, bài]]. Lấy dư vì có bài thiếu bìa. */
    leads() {
        const d = this.d, keys = TF.artKey.EvalWithMetadbs(d.list), m = new Map(); keys.forEach((k, i) => { const q = m.get(k); if (q) q.n++; else m.set(k, { i, n: 1 }); });
        return Array.from(m).sort((a, b) => b[1].n - a[1].n || a[1].i - b[1].i).slice(0, 12).map(q => [q[0], this.handle(q[1].i)]);
    }
    blank() { return { pl: -1, album: null, who: null, people: [], folder: null, list: null, n: 0, name: '', artist: '', meta: '', title: [], art: [], alb: [], len: [], hay: null, key: [], h: [], no: [], hr: [], allHr: '' }; }
    get isPl() { return this.kind === 'playlist'; }
    get isAl() { return this.kind === 'album'; }
    get isAr() { return this.kind === 'artist'; }
    /** Lưới album của nghệ sĩ mượn phần đầu trang này, nên khi lưới đang hiện thì phần này vẫn phải sống. */
    get shown() { const c = this.host.cur; return c === this || (this.isAr && !!c && c === this.host.artistGrid); }
    /** Trang mở ra từ một lưới, có nút quay lại. */
    get isSub() { return this.isAl || this.isAr; }
    /** Tên nghệ sĩ ở đầu trang album bấm được. */
    get linkArtist() { return this.isAl && !!this.d.artist && this.d.artist !== 'Various artists'; }
    get backText() { return this.isAr ? 'All artists' : HS.nav.via ? 'Back to artist' : 'All albums'; }
    goUp() { const v = HS.nav.via; if (this.isAr) HS.go('artists', { artist: null }); else if (v) HS.go('artist', { artist: v, album: null }); else HS.go('albums', { album: null }); }
    get count() { return this.rows ? this.rows.length : this.d.n; }
    get headY() { return Math.max(this.y + this.heroH - this.scroll.offset, this.y + this.barH); }
    get barOn() { return this.barH > 0 && this.scroll.offset >= this.heroH - this.barH; }
    idxAt(row) { return this.rows ? this.rows[row] : row; }
    rowOf(idx) { return idx < 0 ? -1 : this.rows ? this.rows.indexOf(idx) : (idx < this.d.n ? idx : -1); }
    rowY(row) { return this.y + this.heroH + CT.HEAD + this.tops[row] - this.scroll.offset; }
    rowH(row) { return this.gi[row] >= 0 ? CT.SLIM : CT.ROW; }
    /** Dòng cuối cùng có mép trên <= y (toạ độ trong danh sách), -1 nếu không có. */
    rowAt(y) {
        let lo = 0, hi = this.count - 1, out = -1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (this.tops[m] <= y) { out = m; lo = m + 1; } else hi = m - 1; }
        return out;
    }
    /** Nhóm có tiêu đề nằm ngay trên dòng này (hoặc null). */
    headOf(row) { const g = this.groups[this.gi[row]]; return g && g.from === row && !g.bare ? g : null; }
    handle(i) { return this.d.h[i] || (this.d.h[i] = this.d.list[i]); }
    /** Số track ghi trong thẻ của bài (không phải thứ tự trong playlist); không có thì để trống. */
    trackNo(i) { const n = this.d.no; return n[i] === undefined ? (n[i] = ctTrackNo(this.handle(i))) : n[i]; }
    /** Bìa lớn đầu trang. Trang nghệ sĩ: bài i không có bìa thì lấy bìa của album khác, nên khoá gắn thêm tên người đó. */
    heroKey(i) { return this.isAr ? this.coverKey(i) + '\n' + this.d.who.key : this.coverKey(i); }
    heroLeads(i) { if (!this.isAr) return this.handle(i); const al = this.d.alb, seen = new Set([al[i]]), l = [this.handle(i)]; for (let j = 0; j < al.length && l.length < CT.LEADS; j++) if (!seen.has(al[j])) { seen.add(al[j]); l.push(this.handle(j)); } return l; }
    coverKey(i) { return this.d.key[i] || (this.d.key[i] = HS.artKey(this.handle(i))); }

    // --- dữ liệu ---
    read() {
        const d = this.blank();
        if (this.isPl) {
            d.pl = plman.ActivePlaylist;
            if (d.pl < 0 || d.pl >= plman.PlaylistCount) { d.pl = -1; return d; }
            d.list = plman.GetPlaylistItems(d.pl); d.name = plman.GetPlaylistName(d.pl); d.id = HS.plId(d.pl);
        } else if (this.kind === 'folder') {
            d.folder = HS.nav.folder || '';
            d.list = this.host.tree.under(d.folder); d.name = d.folder ? ctFolderName(d.folder) : 'All music';
        } else if (this.isAr) {
            const w = d.who = HS.nav.artist || this.d.who; if (!w) return d;
            const open = plman.ActivePlaylist >= 0 ? plman.GetPlaylistItems(plman.ActivePlaylist) : null, all = ctArtistItems(w, open), one = w.parts.find(p => p.key === w.pick);
            // Tên ghép mà trong đó có người còn bài khác: thêm hàng nút lọc từng người
            if (w.parts.length && all.Count > w.own) d.people = [{ key: '', name: 'All' }].concat(w.parts);
            d.list = one ? ctArtistItems(one, open) : all; d.name = one ? one.name : w.name;
        } else {
            d.album = HS.nav.album || this.d.album;
            if (!d.album) return d;
            d.list = this.host.index.itemsOf(d.album);
            d.name = d.album.name || 'Album'; d.artist = d.album.artist || '';
        }
        d.n = d.list.Count;
        if (d.n) {
            d.title = TF.title.EvalWithMetadbs(d.list); d.art = TF.artist.EvalWithMetadbs(d.list);
            d.alb = TF.album.EvalWithMetadbs(d.list); d.len = TF.length.EvalWithMetadbs(d.list);
            d.hr = TF.quality.EvalWithMetadbs(d.list).map(q => HS.quality(q).hires); d.allHr = this.isAl ? ctHiRes(d.hr, 0, d.n) : '';     // logo chi danh cho album
            const albums = this.isAr ? new Set(d.alb.filter(a => a)).size : 0;
            d.meta = (albums ? ctNum(albums) + (albums === 1 ? ' album, ' : ' albums, ') : '') + HS.tracks(d.n) + ', ' + ctDuration(d.list.CalcTotalDuration());
        }
        return d;
    }
    /** fresh: sang danh sách khác, về đầu trang. */
    reload(fresh) {
        if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
        this.dirty = false;
        const had = this.d.n, old = this.d; this.d = this.read(); let spot = 0;
        if (this.isPl && old.id !== this.d.id) { fresh = true; this.keepSpot(old); spot = this.spots.get(this.d.id) || 0; }     // xoa playlist phia tren: chi so doi, GUID thi khong
        if (!this.isPl && had !== this.d.n) this.sel.clear();
        if (fresh) {
            if (this.host.cur === this) this.host.fold.soon(); this.scroll.to(0, true); this.scrollBefore = spot; this.heroImg = undefined;
            this.sel.clear(); this.anchor = this.focusI = this.follow = -1;
        }
        if (this.anchor >= this.d.n) this.anchor = -1;
        this.playing = this.locate(); this.follow = this.playing;
        this.zone = this.press = null;
        this.dress(); this.filter(); this.layout();
        if (spot && !this.query) this.scroll.to(spot, true);
        if (this.isAr && this.host.cur === this.host.artistGrid) { this.host.artistGrid.load(); return; }
        this.rehover(true); this.repaint();
    }
    /** Nho cho dang cuon cua playlist vua roi di. "Now playing album" thay ruot moi lan mo nen khong nho. */
    keepSpot(d) {
        const M = this.spots, y = this.query ? this.scrollBefore : this.scroll.target; if (!d.id) return;
        M.delete(d.id); if (y > 0 && d.n && d.name !== CT.PL_NAME) M.set(d.id, y); if (M.size > 60) M.delete(M.keys().next().value);
    }
    later(ms) {
        this.dirty = true;
        if (!this.shown) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => { this.timer = 0; if (this.shown) this.reload(false); }, ms);
    }
    /** Trước mọi thao tác: không bao giờ dùng chỉ số đã cũ. */
    flush() { if (this.dirty) this.reload(false); }
    /** Tag đổi (cả khi foobar2000 ghi thống kê phát): chỉ nạp lại nếu chữ đang hiện thật sự khác. */
    tagsChanged(list) {
        const d = this.d; if (!d.n || this.dirty) return false;
        if (!list || list.Count > 50) return true;
        for (let k = 0; k < list.Count; k++) {
            const h = list[k], i = d.list.Find(h);
            if (i >= 0 && (TF.title.EvalWithMetadb(h) !== d.title[i] || TF.artist.EvalWithMetadb(h) !== d.art[i] || TF.album.EvalWithMetadb(h) !== d.alb[i] || TF.length.EvalWithMetadb(h) !== d.len[i] || (d.no[i] !== undefined && ctTrackNo(h) !== d.no[i]))) return true;
        }
        return false;
    }
    filter() { this.findRows(); this.arrange(); }
    findRows() {
        if (!this.words.length) { this.rows = null; return; }
        const d = this.d;
        if (!d.hay) {
            const f = d.n ? CT_TF.file.EvalWithMetadbs(d.list) : [];
            d.hay = f.map((v, i) => ctFold(d.title[i] + '\n' + d.art[i] + '\n' + d.alb[i] + '\n' + v));
        }
        this.rows = [];
        for (let i = 0; i < d.n; i++) if (ctMatch(d.hay[i], this.words)) this.rows.push(i);
    }
    /** Xếp dòng: tính sẵn vị trí mọi dòng và đầu nhóm, chỉ chạy khi dữ liệu / từ khoá / nút gom nhóm đổi. */
    arrange() {
        const d = this.d, n = this.count, tops = [], gi = [], groups = [];
        this.grouped = !this.isAl && (this.host.grouped || this.isAr) && !this.query;   // kết quả tìm kiếm nằm rải rác nên để phẳng
        let y = 0;
        const run = (from, to, g) => {
            const h = g < 0 ? CT.ROW : CT.SLIM;
            for (let r = from; r < to; r++) { tops.push(y); gi.push(g); y += h; }
        };
        if (this.isAl) { groups.push({ from: 0, to: n, top: 0, bare: true, artist: d.artist }); run(0, n, 0); this.loose = false; }
        else if (!this.grouped) { run(0, n, -1); this.loose = true; }
        else {
            this.loose = false;
            const folders = d.alb.some(a => !a) ? TF.folder.EvalWithMetadbs(d.list) : [];
            const key = i => d.alb[i] || '\0' + folders[i] + (folders[i] === 'www.youtube.com' ? i : '');        // video YouTube khong co album: moi bai rieng mot dong
            for (let from = 0, to; from < n; from = to) {
                const k = key(from), ar = new Map();
                for (to = from; to < n && key(to) === k; to++) ctBump(ar, d.art[to]);
                // Bài lẻ (album chỉ có một bài liền nhau): tự nó có ảnh, không cần thêm một dòng tiêu đề.
                if (to - from === 1 && !this.isAr) { y += from && gi[from - 1] >= 0 ? CT.GAP : 0; run(from, to, -1); this.loose = true; continue; }
                y += from ? CT.GAP : S(6);
                const top = ctTop(ar), g = { from, to, top: y, bare: false, year: null, hr: ctHiRes(d.hr, from, to), name: d.alb[from] || ctFolderName(folders[from]), artist: !top.count ? '' : top.count * 10 >= (to - from) * 6 ? top.name : 'Various artists' };
                y += CT.GROUP; groups.push(g); run(from, to, groups.length - 1);
            }
        }
        this.tops = tops; this.gi = gi; this.groups = groups; this.listH = y;
    }
    /** Bật / tắt gom nhóm mà không làm trôi dòng đang xem. */
    /** Giu nguyen dong dang nam sat tren cung. */
    rescale(f) {
        const top = this.scroll.offset + this.barH - this.heroH, r = this.barH && top > 0 ? this.rowAt(top) : -1, part = r >= 0 ? top - this.tops[r] : 0;
        super.rescale(f); this.scrollBefore *= f; this.spots.forEach((y, k) => this.spots.set(k, Math.round(y * f))); this.arrange(); this.zone = this.press = this.held = null; if (this.w <= 0) return;
        this.layout(); if (r >= 0) this.scroll.to(this.heroH - this.barH + this.tops[r] + Math.round(part * f), true);
    }
    regroup() {
        const off = this.scroll.offset, pinned = off > this.heroH - this.barH, r = pinned ? this.rowAt(off + this.barH - this.heroH) : -1;
        const was = r >= 0 ? this.tops[r] : 0;
        this.arrange(); this.zone = this.press = null; this.spots.clear(); this.layout();
        this.scroll.to(r >= 0 ? off + this.tops[r] - was : off, true);
        this.rehover(true); this.repaint();
    }
    setQuery(q) {
        q = String(q || '').trim(); if (q === this.query) return;
        if (!this.query) this.scrollBefore = this.scroll.target;
        this.query = q; this.words = ctWords(q); this.zone = this.press = null;
        this.filter(); this.layout();
        this.scroll.to(q ? 0 : this.scrollBefore, true);
    }
    /** Màn hình vừa chuyển sang danh sách này (hoặc từ khoá đổi). */
    show(nav) {
        const d = this.d, other = this.isPl ? plman.ActivePlaylist !== d.pl : this.isAl ? nav.album !== d.album : this.isAr ? !d.who || nav.artist !== d.who : (nav.folder || '') !== d.folder;
        if (other || this.dirty) this.reload(other);
        this.setQuery(nav.query);
    }

    // --- bài đang phát ---
    locate() {
        if (!this.d.n || !fb.IsPlaying) return -1;
        if (this.isPl) {
            const p = plman.GetPlayingItemLocation();
            return p.IsValid && p.PlaylistIndex === this.d.pl && p.PlaylistItemIndex < this.d.n ? p.PlaylistItemIndex : -1;
        }
        return HS.now.handle ? this.d.list.Find(HS.now.handle) : -1;
    }
    /** Danh sách này là nguồn đang phát? */
    get isSource() {
        if (!fb.IsPlaying) return false;
        return this.isPl ? plman.PlayingPlaylist === this.d.pl : this.playing >= 0 && this.host.now.album;
    }
    inView(row) { const y = this.rowY(row); return row >= 0 && y + this.rowH(row) > this.headY + CT.HEAD && y < this.y + this.h; }
    updatePlaying(newTrack) {
        const p = this.dirty ? this.playing : this.locate();
        if (newTrack && this.shown && p >= 0 && p !== this.follow && this.inView(this.rowOf(this.follow))) this.ensure(this.rowOf(p));
        if (newTrack && p >= 0) this.follow = p;             // sự kiện state tới trước track, không được đổi follow sớm
        this.playing = p; this.repaint();
    }

    // --- bố cục ---
    layout() {
        const n = this.count, pin = this.barH && this.scroll.target > this.heroH - this.barH ? this.heroH - this.barH : -1;
        this.barH = 0; this.heroH = 0;
        // Đang xem thư mục / album: nút quay về playlist, ở góc phải phần đầu và trên thanh ghim.
        this.ret = null;
        if (!this.isPl && n) {
            const full = 'Return to playlist', f = TYPE.smallBold(), short = this.w < S(520), label = short ? 'Playlist' : full, w = ctTextWidth(label, f) + S(48);
            this.ret = { label, w, h: S(32), x: this.w - CT.M - w, y: this.query ? S(24) : this.h >= S(560) ? S(16) : S(6) };
        }
        if (this.query) this.heroH = S(100);
        else if (this.d.n) {
            this.barH = CT.BAR;
            this.box = this.h >= S(560) ? this.tallHero() : this.flatHero();
            if (this.isAr) this.extras(this.box, this.h >= S(560));
            const b = this.box, cov = b.cov; this.heroH = b.h;
            if (this.heroCache) this.heroCache.resize(cov, S(8));
            else {
                const c = this.heroCache = new CoverCache(cov, S(8), 3, () => { if (this.heroCache === c && this.shown) this.host.cur.repaint(); }); c.onImage = this.host.tint;
            }
        }
        const barX = this.isSub ? CT.M + S(36) + S(8) : CT.M;
        this.bar = { play: { x: barX, y: S(8), w: S(32), h: S(32) }, back: { x: CT.M - S(4), y: S(6), w: S(36), h: S(36) }, name: barX + S(32) + S(14) };
        this.bar.nameW = (this.ret ? this.ret.x - S(12) : this.w - CT.M) - this.bar.name; this.bar.font = ctTextWidth(this.d.name, TYPE.title()) <= this.bar.nameW ? TYPE.title : TYPE.section;
        const slim = this.w < S(440), idx = slim ? CT.INSET + S(4) : CT.M + S(8), idxW = slim ? S(26) : S(30), cover = idx + idxW + S(8), title = this.isAl ? cover + S(4) : cover + CT.THUMB + S(slim ? 10 : 14);
        const right = this.w - (slim ? CT.INSET + S(10) : CT.M + S(12)), len = S(slim ? 44 : 76), fav = S(slim ? 28 : 32), avail = right - len - fav - title;
        const albW = this.loose && !this.grouped && this.w >= S(680) ? Math.round(avail * 0.4) : 0;
        // Số bài, loa, nút phát và dấu # cùng canh giữa một trục, giữa mép dải màu và bìa
        const two = ctTextWidth('00', TYPE.meta());      // số một và hai chữ số: thẳng cột hàng đơn vị mà vẫn nằm giữa trục
        this.col = { time: slim ? 'Time' : 'Duration', idx, idxW, no: idx + Math.round((idxW - two) / 2) - S(2), noW: two + S(2), cover, title, titleW: avail - albW - S(16), slimW: avail - S(16), alb: title + avail - albW, albW: albW - S(16), len: right - len, lenW: len, fav: right - len - fav + (slim ? 0 : S(8)), favW: fav };
        this.toggle = null;
        if (!this.isSub && !this.query) {
            // Nút gom nhóm đứng ngay trước cột thời lượng; chật thì dùng nhãn ngắn.
            const room = (this.grouped || !albW ? avail : albW) - S(76), f = TYPE.small();
            let label = 'Group by album', w = ctTextWidth(label, f) + S(54);
            if (w > room) { label = 'Group'; w = ctTextWidth(label, f) + S(54); }
            this.toggle = { label, x: right - len - S(16) - w, y: S(4), w, h: CT.HEAD - S(8) };
        }
        if (pin >= 0 && this.barH) this.scroll.shift(this.heroH - this.barH - pin);      // phan dau doi chieu cao (doi co cua so): dong dang xem van dung yen
        this.setScroll(n ? this.heroH + CT.HEAD + this.listH + S(24) : 0);
    }
    /** Trang nghệ sĩ: nút lọc từng người (tên ghép) và nút chọn xem theo bài / theo lưới album. */
    extras(b, tall) {
        const f = TYPE.smallBold(), pad = S(28), H = S(32), right = this.w - CT.M, people = this.d.people, modes = [['list', 'Tracks'], ['grid', 'Albums']].map(m => ({ key: m[0], name: m[1], w: ctTextWidth(m[1], f) + pad, h: H })), mw = modes[0].w + modes[1].w;
        const inline = tall && !people.length && b.shuffle.x + b.shuffle.w + S(20) + mw <= right, y = inline ? b.play.y + Math.round((b.play.h - H) / 2) : b.h - S(6);
        let x = right - mw; modes.forEach(m => { m.x = x; m.y = y; x += m.w; }); b.modes = modes; b.who = []; if (inline) return b;
        let px = CT.M, py = y, lim = right - mw - S(16);
        people.forEach(p => { const w = Math.min(ctTextWidth(p.name, f) + pad, right - CT.M); if (px + w > lim && (px > CT.M || lim < right)) { px = CT.M; py += H + S(8); lim = right; } b.who.push({ key: p.key, name: p.name, x: px, y: py, w, h: H }); px += w + S(8); });
        b.h = py + H + S(16); return b;
    }
    paintExtras(gr, top) {
        const b = this.box, f = TYPE.smallBold(), z = this.zone, x = this.x, pick = this.d.who.pick, mode = this.host.artistMode, m0 = b.modes[0], m1 = b.modes[1];
        b.who.forEach((p, i) => { const on = p.key === pick, hot = !!z && z.t === 'person' && z.i === i; roundRect(gr, x + p.x, top + p.y, p.w, p.h, p.h >> 1, on ? T.text : RGBA(255, 255, 255, hot ? 52 : 26)); text(gr, p.name, f, on ? T.rail : T.text, x + p.x + S(12), top + p.y, p.w - S(24), p.h, DT.C); });
        roundRect(gr, x + m0.x, top + m0.y, m0.w + m1.w, m0.h, m0.h >> 1, RGBA(255, 255, 255, 26));
        b.modes.forEach((m, i) => { const on = m.key === mode, hot = !!z && z.t === 'mode' && z.i === i; if (on) roundRect(gr, x + m.x, top + m.y, m.w, m.h, m.h >> 1, T.text); text(gr, m.name, f, on ? T.rail : hot ? T.text : T.sub, x + m.x, top + m.y, m.w, m.h, DT.C); });
    }
    /** Panel cao: bìa lớn, tên lớn, nút phát dưới tên. */
    tallHero() {
        const small = this.w < S(560), tiny = this.w < S(400), cov = S(tiny ? 104 : small ? 144 : 176), top = this.isSub ? S(64) : small && this.ret ? S(56) : S(32), x = CT.M + cov + S(24), tw = this.w - x - CT.M;
        const play = top + cov - S(52), meta = play - S(36), artist = this.d.artist ? meta - S(24) : meta;
        const [font, nameH] = ctHeroFont(this.d.name, tw, tiny ? 2 : small ? 1 : 0);
        return {
            h: top + cov + S(24), cov, cx: CT.M, cy: top, tx: x, tw, font, name: artist - S(6) - nameH, nameH, artist, meta, metaText: this.d.meta,
            play: { x, y: play, w: S(52), h: S(52) }, shuffle: { x: x + S(tiny ? 60 : 68), y: play + S(6), w: S(40), h: S(40) },
            back: { x: CT.M - S(8), y: S(14), w: S(36) + ctTextWidth(this.backText, TYPE.bodyBold()) + S(12), h: S(36), label: true }
        };
    }
    /** Panel thấp: một dải gọn S(132), nút phát ở mép phải. */
    flatHero() {
        const cov = S(this.w < S(440) ? 64 : 96), cy = S(18), cx = this.isSub ? CT.M + S(40) : CT.M, x = cx + cov + S(cov < S(96) ? 12 : 20), play = this.w - CT.M - S(44), tw = Math.max(S(24), Math.min(play - S(cov < S(96) ? 56 : 72) - x, this.ret ? Math.max(S(60), this.ret.x - x - S(12)) : 1e6));
        const [font, nameH] = ctHeroFont(this.d.name, tw, 0), name = cy + Math.round((cov - nameH - S(26)) / 2);
        return {
            h: S(132), cov, cx, cy, tx: x, tw, font, name, nameH, artist: -1, meta: name + nameH + S(4), metaText: (this.d.artist ? this.d.artist + ', ' : '') + this.d.meta,
            play: { x: play, y: S(44), w: S(44), h: S(44) }, shuffle: { x: play - S(52), y: S(46), w: S(40), h: S(40) },
            back: { x: CT.M - S(8), y: S(48), w: S(36), h: S(36), label: false }
        };
    }
    repaintRow(row) { if (row >= 0 && row < this.count) ctRepaint(this.x, this.rowY(row), this.w, this.rowH(row)); }
    ensure(row) {
        if (row < 0) return;
        const base = this.heroH + CT.HEAD, g = this.headOf(row), t = this.scroll.target, hidden = this.barH + CT.HEAD;
        const top = base + (g ? g.top : this.tops[row]), bottom = base + this.tops[row] + this.rowH(row);
        if (top - t < hidden) this.scroll.to(row === 0 ? 0 : top - hidden);
        else if (bottom - t > this.h) this.scroll.to(bottom - this.h + S(8));
    }

    /** Đưa dòng này ra giữa màn hình và nháy sáng để mắt bắt được ngay. */
    centre(row) {
        if (row < 0) return;
        const y = this.heroH + CT.HEAD + this.tops[row], hidden = this.barH + CT.HEAD;
        this.scroll.to(y - hidden - Math.round((this.h - hidden - this.rowH(row)) / 2));
        this.glow = 1; this.glowOn = this.idxAt(row);
        HS.animate('glow', dt => { if (!this.shown) this.glow = 0; else if (!this.scroll.moving) this.glow = Math.max(0, this.glow - dt / 0.9); this.repaintRow(this.rowOf(this.glowOn)); return this.glow > 0; });
        this.repaint();
    }

    // --- vẽ ---
    paint(gr) {
        if (!this.count) { this.paintEmpty(gr); return; }
        const off = this.scroll.offset, top = this.y - off, d = this.d;
        if (off < this.heroH + CT.HEAD) { if (this.query) this.paintResultHead(gr, top); else this.paintHero(gr, top); }
        const from = off - this.heroH - CT.HEAD, to = from + this.h, first = Math.max(0, this.rowAt(from + this.barH));
        const mayLoad = !this.scroll.dragging && Math.abs(this.scroll.target - this.scroll.pos) < this.h;
        // Giữa lúc playlist vừa đổi và lúc nạp lại, chỉ số cũ có thể vượt số bài thật.
        const live = this.isPl && d.pl < plman.PlaylistCount ? plman.PlaylistItemCount(d.pl) : 0;
        const on = this.rowOf(this.playing), picked = i => this.isPl ? i < live && plman.IsPlaylistItemSelected(d.pl, i) : this.sel.has(i);
        // Dong ben canh cung duoc chon va dung sat: ve lien thanh mot khoi
        const joins = (r, k) => k >= 0 && k < this.count && Math.abs(this.tops[k] - this.tops[r]) === this.rowH(Math.min(r, k)) && picked(this.idxAt(k));
        this.litGi = on >= 0 ? this.gi[on] : -2; let band = -1, bg = T.base;
        for (let r = first, n = this.count; r < n; r++) {
            const i = this.idxAt(r), g = this.headOf(r);
            const gi = this.gi[r];
            if (gi !== band && (g ? g.top : this.tops[r]) < to) { band = gi; const b = this.groups[gi]; bg = T.base; if (b && !b.bare) bg = this.paintBand(gr, b.top, this.tops[b.to - 1] + CT.SLIM + S(8), this.coverKey(b.from), on >= 0 && this.gi[on] === gi); }
            if (gi < 0 && this.grouped && this.tops[r] < to) bg = this.paintBand(gr, this.tops[r] + 1, this.tops[r] + CT.ROW - 1, this.coverKey(i), i === this.playing);
            if (g && g.top < to) this.paintGroup(gr, g, mayLoad, bg);
            if (this.tops[r] >= to) break;
            const sel = picked(i); this.paintRow(gr, r, i, mayLoad, sel, sel && joins(r, r - 1), sel && joins(r, r + 1), bg);
        }
        if (this.dropAt >= 0 && !this.dropStay) {
            const ly = this.y + this.heroH + CT.HEAD + this.lineOf(this.dropAt) - this.scroll.offset, k = S(8);
            circle(gr, this.x + CT.INSET - Math.floor(k / 2), ly - Math.floor(k / 2), k, T.accent);
            gr.FillSolidRect(this.x + CT.INSET, ly - S(1), this.w - 2 * CT.INSET, S(2), T.accent);
        }
        this.paintColumns(gr);
        if (this.barH) this.paintBar(gr, off);
        this.scroll.paint(gr);
    }
    /** Dải màu lấy từ bìa, chạy hết cụm bài của album; đậm bên trái, nhạt dần sang phải. lit: album đang phát, sáng hơn hẳn. Trả về màu bên trái (chỗ có chữ). */
    paintBand(gr, from, to, key, lit) {
        const c = this.host.tints.get(key), base = this.y + this.heroH + CT.HEAD - this.scroll.offset, x = this.x + CT.INSET, w = this.w - 2 * CT.INSET, r = S(12);
        const y = Math.max(base + from, this.y - 2 * r), h = Math.min(base + to, this.y + this.h + 2 * r) - y;
        const a = c ? mix(T.base, c.wash, lit ? 0.95 : 0.55) : T.raised, b = c ? mix(T.base, c.wash, lit ? 0.38 : 0.16) : mix(T.base, T.raised, 0.5); if (h <= 0 || w < 4 * r) return a;
        if (HS.bg.on) { roundRect(gr, x, y, w, h, r, withAlpha(c ? c.wash : T.raised, lit ? 150 : 92)); return mix(T.base, c ? c.wash : T.raised, lit ? 0.6 : 0.36); }      // co hinh nen: mot lop trong, anh van lien
        roundRect(gr, x, y, 2 * r, h, r, a); roundRect(gr, x + w - 2 * r, y, 2 * r, h, r, b);
        gr.FillGradRect(x + r, y, w - 2 * r, h, 0, a, b, 1); return a;
    }
    paintRow(gr, r, i, mayLoad, sel, up, dn, bg) {
        const d = this.d, c = this.col, x = this.x, y = this.rowY(r), h = this.rowH(r), hover = !!this.zone && this.zone.row === r, cur = i === this.playing;
        const tf = cur ? F(14.5, 'bold') : TYPE.name(), tc = cur ? ctAccentOn(mix(bg, T.accent, 0.16)) : T.text, dim = ctDim(sel ? mix(bg, RGB(255, 255, 255), 0.12) : cur ? mix(bg, T.accent, 0.16) : bg);
        // Hàng bo 8; nằm trong dải màu của album (bo 12) thì lùi vào 4 cho hai góc đồng tâm
        const e0 = CT.INSET + (this.grouped ? S(4) : 0), hx = x + e0, hw = this.w - 2 * e0, R = S(8);
        if (cur) roundRect(gr, hx, y + 1, hw, h - 2, R, withAlpha(T.accent, (sel ? 58 : hover ? 48 : 36) + (i === this.glowOn ? Math.round(110 * this.glow) : 0)));
        else if (sel) {
            const a = up ? 0 : 1, b = dn ? 0 : 1, e = S(12);
            if (up || dn) gr.PushClip(hx, y + a, hw, h - a - b);
            roundRect(gr, hx, y + a - (up ? e : 0), hw, h - a - b + (up ? e : 0) + (dn ? e : 0), R, RGBA(255, 255, 255, 30));
            if (up || dn) gr.PopClip();
        } else if (hover) roundRect(gr, hx, y + 1, hw, h - 2, R, RGBA(255, 255, 255, 15));
        if (hover) icon(gr, cur && !fb.IsPaused ? ICON.pause : ICON.play, 14, T.text, x + c.idx, y, c.idxW, h);
        else if (cur) icon(gr, ICON.volume, 14, tc, x + c.idx, y, c.idxW, h);
        else { const no = this.trackNo(i), nc = sel ? T.text : ctDim(bg, true); if (no.length < 3) text(gr, no, TYPE.meta(), nc, x + c.no, y, c.noW, h, DT.R); else text(gr, no, TYPE.small(), nc, x + c.idx, y, c.idxW, h, DT.C); }
        const yt = HS.yt.has && HS.yt.mine(this.coverKey(i)), opening = yt && HS.yt.now && HS.yt.now.key === this.coverKey(i), ym = yt ? S(HS.yt.MARK + 7) : 0;
        if (opening) HS.yt.ring(gr, x + c.len + c.lenW - S(20), y, S(20), h); else text(gr, d.len[i], TYPE.meta(), dim, x + c.len, y, c.lenW, h, DT.R);
        const loved = HS.fav.has(d.list[i]);
        if (loved || hover) HS.heart(gr, loved, 15, this.zone && this.zone.t === 'fav' ? HS.RED : dim, x + c.fav, y, c.favW, h, loved && HS.fav.grow(d.list[i]));
        if (this.gi[r] >= 0) {
            // Bài trong nhóm: chỉ ghi nghệ sĩ khi khác với nghệ sĩ của cả nhóm.
            const other = d.art[i] && d.art[i] !== this.groups[this.gi[r]].artist ? d.art[i] : '';
            if (yt) HS.yt.mark(gr, dim, x + c.title, y, h);
            if (!other) { text(gr, d.title[i], tf, tc, x + c.title + ym, y, c.slimW - ym, h); return; }
            const w = Math.min(Math.ceil(gr.CalcTextWidth(d.title[i], tf)) + S(2), Math.round(c.slimW * 0.7));
            text(gr, d.title[i], tf, tc, x + c.title + ym, y, w, h);
            text(gr, other, TYPE.small(), dim, x + c.title + ym + w + S(12), y + 1, c.slimW - ym - w - S(12), h);
            return;
        }
        const img = ctCover(this.host.thumbs, this.coverKey(i), () => this.handle(i), mayLoad);
        ctDrawCover(gr, img, x + c.cover, y + Math.round((CT.ROW - CT.THUMB) / 2), CT.THUMB, S(4));
        // Gom theo album thi khong co cot Album: ten album (neu khac ten bai, ten nghe si) noi sau nghe si, bai duoc ca be ngang
        const al = this.grouped && d.alb[i] !== d.title[i] && d.alb[i] !== d.art[i] ? d.alb[i] : '', by = d.art[i] && al ? d.art[i] + ', ' + al : d.art[i] || al, tw = d.alb[i] ? c.titleW : c.slimW;
        if (by) {
            text(gr, d.title[i], tf, tc, x + c.title, y + S(7), tw, S(22));
            if (yt) HS.yt.mark(gr, dim, x + c.title, y + S(30), S(18)); text(gr, by, TYPE.small(), dim, x + c.title + ym, y + S(30), tw - ym, S(18));
        } else text(gr, d.title[i], tf, tc, x + c.title, y, tw, CT.ROW);
        if (c.albW > 0) text(gr, d.alb[i], TYPE.small(), dim, x + c.alb, y, c.albW, CT.ROW);
    }
    paintGroup(gr, g, mayLoad, bg) {
        const c = this.col, x = this.x, y = this.y + this.heroH + CT.HEAD + g.top - this.scroll.offset, s = CT.THUMB, i = g.from;
        if (g.year === null) g.year = CT_TF.year.EvalWithMetadb(this.handle(i));
        const sub = g.artist && g.year ? g.artist + ', ' + g.year : g.artist || g.year || HS.tracks(g.to - g.from);
        ctDrawCover(gr, ctCover(this.host.thumbs, this.coverKey(i), () => this.handle(i), mayLoad), x + c.cover, y + S(10), s, S(5));
        const full = c.slimW + c.favW + c.lenW;
        let nameW = full, subW = full;
        if (g.hr) {
            // Cả album Hi-Res: thông số hai dòng rồi tới logo, dóng thẳng mép phải cột thời lượng, đối xứng với bìa bên trái.
            // Chỉ logo mang màu vàng, chữ theo đúng hai bậc của tên album và nghệ sĩ.
            const [bits, khz] = g.hr.split('/'), one = bits + '-bit', two = khz ? khz + ' kHz' : '', lw = Math.ceil(Math.max(gr.CalcTextWidth(one, TYPE.spec()), gr.CalcTextWidth(two || ' ', TYPE.specSub()))) + S(4);
            const q = S(28), rx = x + c.len + c.lenW - q, span = c.len + c.lenW - q - c.title, spec = span - lw - S(26) >= S(150), room = Math.max(0, span - S(16) - (spec ? lw + S(10) : 0)), ly = y + S(10) + Math.round((s - q) / 2);
            nameW = subW = room; HS.hiRes(gr, rx, ly, q);
            if (spec) { const tx = rx - S(10) - lw; text(gr, one, TYPE.spec(), T.text, tx, two ? ly - S(4) : ly, lw, two ? S(17) : q, DT.R); if (two) text(gr, two, TYPE.specSub(), ctDim(bg), tx, ly + q - S(14), lw, S(17), DT.R); }
        }
        text(gr, g.name, TYPE.section(), this.isAr && this.zone && this.zone.g === g ? ctAccentOn(bg) : T.text, x + c.title, y + S(9), nameW, S(24));
        text(gr, sub, TYPE.small(), ctDim(bg), x + c.title, y + S(34), subW, S(18));
    }
    paintColumns(gr) {
        const y = this.headY, c = this.col, x = this.x, f = TYPE.small(), dim = ctDim(T.base, true), t = this.toggle;
        if (y > this.y + this.h) return;
        if (y > this.y + this.heroH - this.scroll.offset) HS.bg.put(gr, x, y, this.w, CT.HEAD) || gr.FillSolidRect(x, y, this.w, CT.HEAD, T.base);
        text(gr, '#', f, dim, x + c.idx, y, c.idxW, CT.HEAD, DT.C);
        if (!t || t.x > c.title + S(36)) text(gr, 'Title', f, dim, x + c.title, y, c.titleW, CT.HEAD);
        if (c.albW > 0 && !this.grouped) text(gr, 'Album', f, dim, x + c.alb, y, c.albW, CT.HEAD);
        text(gr, c.time, f, dim, x + c.len, y, c.lenW, CT.HEAD, DT.R);
        if (t) {
            const on = this.host.grouped, hot = !!this.zone && this.zone.t === 'toggle', w = S(26), h = S(14), k = S(10), sx = x + t.x + t.w - w - S(8), sy = y + Math.round((CT.HEAD - h) / 2);
            text(gr, t.label, f, hot ? T.text : dim, x + t.x + S(8), y, t.w - w - S(26), CT.HEAD, DT.R);
            HS.drawSwitch(gr, sx, sy, w, h, k, on, hot);
        }
        gr.FillSolidRect(x + CT.M, y + CT.HEAD - 1, Math.max(1, this.w - 2 * CT.M), 1, T.line);
    }
    paintHero(gr, top) {
        const b = this.box, d = this.d, x = this.x, H = this.heroH + CT.HEAD, hot = this.zone ? this.zone.t : '';
        // Vẽ dư 1px mỗi đầu rồi che lại: FillGradRect của GDI+ hay lặp màu ở mép.
        const face = this.face, own = this.isPl && HS.look ? HS.look.pair(HS.plId(d.pl)) : null, tint = own || (face ? face.tint : this.host.tints.get(this.heroKey(this.playing >= 0 ? this.playing : 0))), wash = tint ? tint.wash : T.wash;
        // Thẻ rời: màu của danh sách này từ mép trên rồi tắt dần. Không có khung: bắt đầu bằng đúng màu cuối của dải visualizer cho liền mạch
        const h1 = HS.frame.on ? 0 : Math.round(H * 0.4), m = mix(T.base, wash, own ? 0.8 : face ? 0.62 : 0.48), dim = ctDim(m);
        if (HS.bg.on) gr.FillGradRect(x, top - 1, this.w, H + 2, 90, withAlpha(wash, own ? 190 : face ? 150 : 110), withAlpha(wash, 0), 1);
        else {
        if (h1) gr.FillGradRect(x, top - 1, this.w, h1 + 2, 90, mix(T.base, T.wash, 0.6), m, 1);
        gr.FillGradRect(x, top + h1 - (h1 ? 0 : 1), this.w, H - h1 + (h1 ? 1 : 2), 90, m, T.base, 1);
        gr.FillSolidRect(x, top + H - 1, this.w, 2, T.base);
        }
        const i = this.playing >= 0 ? this.playing : 0;
        const img = face ? face.at(b.cov, S(8)) : ctCover(this.heroCache, this.heroKey(i), () => this.heroLeads(i), true);
        if (img !== undefined) this.heroImg = img;           // giữ bìa cũ tới khi bìa mới sẵn sàng
        HS.shadow(gr, x + b.cx, top + b.cy, b.cov, b.cov, S(8));
        ctDrawCover(gr, this.heroImg, x + b.cx, top + b.cy, b.cov, S(8)); if (d.allHr && this.heroImg !== undefined) HS.hiResOn(gr, x + b.cx, top + b.cy, b.cov, 255, 0.18);
        if (this.isSub) {
            const k = b.back, c = hot === 'back' ? T.text : dim;
            if (hot === 'back') roundRect(gr, x + k.x, top + k.y, k.w, k.h, Math.floor(k.h / 2), RGBA(255, 255, 255, 24));
            icon(gr, ICON.back, 14, c, x + k.x, top + k.y, S(36), k.h);
            if (k.label) text(gr, this.backText, TYPE.bodyBold(), c, x + k.x + S(36), top + k.y, k.w - S(36), k.h);
        }
        text(gr, d.name, b.font(), T.text, x + b.tx, top + b.name, b.tw, b.nameH);
        if (b.artist >= 0 && d.artist) text(gr, d.artist, TYPE.artist(), hot === 'artist' ? ctAccentOn(m) : T.text, x + b.tx, top + b.artist, b.tw, S(22));
        const mx = b.tx;
        text(gr, b.metaText + (d.allHr.length > 2 ? ', ' + d.allHr.replace('/', '-bit / ') + ' kHz' : ''), TYPE.meta(), dim, x + mx, top + b.meta, b.tw - (mx - b.tx), S(22));
        this.paintPlay(gr, b.play, top, 20, hot === 'play', this.isDown('play'));
        this.paintReturn(gr, top + (this.ret ? this.ret.y : 0));
        const s = b.shuffle;
        circle(gr, x + s.x, top + s.y, s.w, RGBA(255, 255, 255, this.isDown('shuffle') ? 16 : hot === 'shuffle' ? 52 : 26));
        icon(gr, ICON.shuffle, 16, T.text, x + s.x, top + s.y, s.w, s.h);
        if (b.modes) this.paintExtras(gr, top);
    }
    paintReturn(gr, y) {
        const b = this.ret; if (!b) return;
        const hot = !!this.zone && this.zone.t === 'return', x = this.x + b.x;
        roundRect(gr, x, y, b.w, b.h, Math.floor(b.h / 2), RGBA(255, 255, 255, this.isDown('return') ? 20 : hot ? 56 : 30));
        icon(gr, ICON.playlist, 12, T.text, x + S(8), y, S(24), b.h);
        text(gr, b.label, TYPE.smallBold(), T.text, x + S(34), y, b.w - S(42), b.h);
    }
    /** Về playlist đang nghe (không nghe gì thì playlist đang mở) và cuộn tới bài đang phát. */
    goBack() {
        const p = fb.IsPlaying ? plman.PlayingPlaylist : -1, L = this.host.playlist;
        if (p >= 0 && p < plman.PlaylistCount && plman.GetPlaylistName(p) !== CT.PL_NAME && p !== plman.ActivePlaylist) plman.ActivePlaylist = p;
        HS.go('playlist', { album: null, query: '', folder: '' });
        setTimeout(() => { if (!L.shown) return; L.flush(); const r = L.rowOf(L.locate()); if (r >= 0 && !L.inView(r)) L.ensure(r); }, 150);
    }
    /** Nút này đang bị nhấn giữ? */
    isDown(t) { return !!this.press && this.press.t === t && !!this.zone && this.zone.t === t; }
    paintPlay(gr, b, top, px, hot, down) {
        circle(gr, this.x + b.x, top + b.y, b.w, down ? mix(T.accent, T.rail, 0.16) : hot ? ctLighter(T.accent) : T.accent);
        icon(gr, this.isSource && !fb.IsPaused ? ICON.pause : ICON.play, px, T.onAccent, this.x + b.x, top + b.y, b.w, b.h);
    }
    paintBar(gr, off) {
        const start = this.heroH - this.barH, k = Math.min(1, (off - start + S(32)) / S(32));
        if (k <= 0) return;
        const bg = mix(T.base, T.wash, 0.55);
        gr.FillSolidRect(this.x, this.y, this.w, this.barH, k < 1 ? withAlpha(bg, Math.round(k * 255)) : bg);
        if (k < 1) return;
        const b = this.bar, hot = this.zone ? this.zone.t : '';
        if (this.isSub) {
            if (hot === 'back') circle(gr, this.x + b.back.x, this.y + b.back.y, b.back.w, RGBA(255, 255, 255, 24));
            icon(gr, ICON.back, 14, hot === 'back' ? T.text : T.sub, this.x + b.back.x, this.y + b.back.y, b.back.w, b.back.h);
        }
        this.paintPlay(gr, b.play, this.y, 13, hot === 'play', this.isDown('play'));
        text(gr, this.d.name, b.font(), T.text, this.x + b.name, this.y, b.nameW, this.barH);
        this.paintReturn(gr, this.y + S(8));
    }
    paintResultHead(gr, top) {
        ctGlow(gr, this.x, top, this.w, this.heroH + CT.HEAD);
        text(gr, 'Results for “' + this.query + '”', TYPE.title(), T.text, this.x + CT.M, top + S(24), (this.ret ? this.ret.x - S(12) : this.w - CT.M) - CT.M, S(32));
        this.paintReturn(gr, top + S(24));
        text(gr, HS.tracks(this.count) + ' in ' + this.d.name, TYPE.meta(), ctDim(mix(T.base, T.wash, 0.5)), this.x + CT.M, top + S(58), this.w - 2 * CT.M, S(22));
    }
    paintEmpty(gr) {
        ctGlow(gr, this.x, this.y, this.w, Math.min(this.h, S(200)));
        const d = this.d, miss = !!this.query && d.n > 0;
        let btn = null, title, body, head = '', glyph = null;
        if (miss) {
            title = 'Nothing found for “' + this.query + '”';
            body = 'Try a shorter search, or clear the box to see all of ' + d.name + '. Accents are optional.';
            if (this.isPl) btn = 'Search the whole library';
        } else if (this.kind === 'folder') {
            if (d.folder) { title = 'No tracks in this folder'; body = 'Pick another folder in the sidebar, or add music to this folder on your computer.'; }
            else { title = CT.NO_LIB[0]; body = CT.NO_LIB[1]; btn = CT.NO_LIB[2]; }
        } else if (this.isAr) {
            title = 'No tracks by this artist'; body = 'Their files may have been moved or removed from the library.';
        } else if (this.isAl) {
            title = 'This album is empty'; body = 'Its files may have been moved or removed from the library.';
        } else if (d.pl < 0) {
            title = 'No playlists yet'; body = 'Create one in the sidebar to get started.';
        } else if (HS.fav && HS.fav.pl === d.pl) {
            head = d.name; glyph = ICON.heart; title = 'No favorites yet'; body = 'Click the heart next to any track and it shows up here.';
        } else {
            head = d.name; title = 'This playlist is empty';
            body = 'Drag a folder here from the sidebar or File Explorer.';
            if (ctAllows(d.pl, 'AddItems')) btn = 'Add music folder';
        }
        const top = head ? S(96) : 0;
        if (head) { const w = this.w - 2 * CT.M, q = ctHeroFont(head, w); text(gr, head, q[0](), T.text, this.x + CT.M, this.y + S(28), w, S(60)); }
        this.emptyBtn = ctEmpty(gr, { x: this.x, y: this.y + top, w: this.w, h: this.h - top }, glyph || (miss ? ICON.search : ICON.music), title, body, btn, !!this.zone && this.zone.t === 'add');
    }

    // --- vùng bấm ---
    zoneAt(x, y) {
        if (!this.hit(x, y)) return null;
        if (!this.count) return inBox(this.emptyBtn, x, y) ? { t: 'add', row: -1 } : null;
        const px = x - this.x, off = this.scroll.offset, py = y - this.y + off, z = t => ({ t, row: -1 });
        if (this.barOn && y < this.y + this.barH) {
            if (inBox(this.bar.play, px, y - this.y)) return z('play');
            if (this.ret && px >= this.ret.x && px < this.ret.x + this.ret.w) return z('return');
            return this.isSub && inBox(this.bar.back, px, y - this.y) ? z('back') : null;
        }
        if (y < this.headY + CT.HEAD) {
            if (y >= this.headY) return inBox(this.toggle, px, y - this.headY) ? z('toggle') : null;
            if (inBox(this.ret, px, py)) return z('return');
            if (this.query) return null;
            return this.heroZone(px, py);
        }
        if (px < CT.INSET || px >= this.w - CT.INSET) return null;
        const ly = py - this.heroH - CT.HEAD, row = this.rowAt(ly);
        if (row < 0 || ly >= this.tops[row] + this.rowH(row)) {
            const g = row + 1 < this.count ? this.headOf(row + 1) : null;
            return g && ly >= g.top ? { t: 'group', row: -1, g } : null;
        }
        const c = this.col; return { t: px < c.cover - S(6) ? 'idx' : px >= c.fav && px < c.fav + c.favW ? 'fav' : 'row', row };
    }
    /** Các nút ở phần đầu trang (toạ độ tính từ góc trên của trang). */
    heroZone(px, py) {
        const b = this.box, z = (t, i) => ({ t, row: -1, i });
        if (inBox(b.play, px, py)) return z('play');
        if (inBox(b.shuffle, px, py)) return z('shuffle');
        if (b.modes) { let k = b.modes.findIndex(m => inBox(m, px, py)); if (k >= 0) return z('mode', k); k = b.who.findIndex(m => inBox(m, px, py)); if (k >= 0) return z('person', k); }
        if (this.isSub && inBox(b.back, px, py)) return z('back');
        if (this.linkArtist && b.artist >= 0 && inBox({ x: b.tx, y: b.artist, w: Math.min(b.tw, ctTextWidth(this.d.artist, TYPE.artist())), h: S(22) }, px, py)) return z('artist');
        return this.heroImg && inBox({ x: b.cx, y: b.cy, w: b.cov, h: b.cov }, px, py) ? z('cover') : null;
    }
    setZone(z, quiet) {
        const o = this.zone; this.zone = z;
        if (quiet || (o ? o.t + o.row + (o.g ? o.g.from : '') + (o.i || 0) : '') === (z ? z.t + z.row + (z.g ? z.g.from : '') + (z.i || 0) : '')) return;
        const or = o ? o.row : -1, zr = z ? z.row : -1;
        if (or !== zr || (o && z)) { this.repaintRow(or); this.repaintRow(zr); }
        if (this.isAr && ((o && o.g) || (z && z.g))) { this.repaint(); return; }
        if ((o && o.row < 0) || (z && z.row < 0)) {
            ctRepaint(this.x, this.y, this.w, this.count ? Math.min(this.h, this.headY + CT.HEAD - this.y) : this.h);
        }
    }
    move(x, y, mask) {
        const hd = this.held;
        if (hd && !(mask & 1)) this.held = null;
        else if (hd && Math.abs(x - hd.x) + Math.abs(y - hd.y) > S(6)) { this.held = null; this.dragOut(hd); return; }
        if (this.scroll.move(x, y)) { this.setZone(null); window.SetCursor(CT_ARROW); return; }
        const z = this.zoneAt(x, y); this.setZone(z);
        window.SetCursor(z && z.t !== 'row' && (z.t !== 'group' || this.isAr) ? CT_HAND : CT_ARROW);
    }
    down(x, y, mask) {
        this.flush();
        if (this.scroll.down(x, y)) return;
        const z = this.zoneAt(x, y); this.press = z; this.held = null; if (z && z.row < 0) this.repaint();
        if (z && (z.t === 'row' || (z.t === 'idx' && mask & 12))) {
            this.press = null;
            // Nhấn vào bài đã chọn sẵn: giữ nguyên phần chọn để còn kéo cả nhóm, thả chuột mới chọn lại một bài.
            const keep = !(mask & 12) && this.isSel(this.idxAt(z.row));
            this.held = { x, y, row: keep ? z.row : -1, name: this.d.name };
            if (!keep) this.clickRow(z.row, mask);
        } else if (z && z.t === 'group') { this.press = null; this.pickGroup(z.g, !!(mask & 8)); this.held = { x, y, row: -1, name: z.g.name, g: this.isAr && !(mask & 12) ? z.g : null }; }
    }
    up(x, y) {
        if (this.scroll.up()) return;
        const hd = this.held; this.held = null;
        if (hd && hd.g) { this.openAlbum(hd.g.from); return; }      // trang nghệ sĩ: bấm tên album thì mở trọn album
        if (hd) { if (hd.row >= 0 && hd.row < this.count) this.clickRow(hd.row, 0); return; }
        const p = this.press, z = this.zoneAt(x, y); this.press = null; if (p && p.row < 0) this.repaint();
        if (p && z && p.t === z.t && p.row === z.row && p.i === z.i) this.act(z);
    }
    /** Kéo các bài đang chọn: thả trong playlist này để đổi chỗ, thả sang nơi khác để thêm. */
    dragOut(hd) {
        const s = this.visibleSelection(); if (!s.length) return;
        const items = fb.CreateHandleList(); s.forEach(i => items.Add(this.handle(i)));
        if (this.rows && this.isPl) this.select(s, false);
        clearTimeout(this.peekTimer);
        HS.startDrag(items, hd.name, this.isPl ? this.d.pl : -1, this.isPl ? s : null);
    }
    /** Hiện thông tin bài i ở cột phải. Chờ một nhịp: nhấn đúp là để phát, không phải để xem. */
    peekSoon(i) {
        clearTimeout(this.peekTimer); const h = this.d.list[i];     // bản riêng: gửi sang panel khác xong thì không dùng lại được
        this.peekTimer = setTimeout(() => HS.peek(h), 200);
    }
    grab(x, y) { return !this.zoneAt(x, y) && !(this.scroll.max > 0 && inBox(this.scroll.box, x, y)); }
    /** Vị trí chèn theo con trỏ; -1 = cuối danh sách (đang lọc hoặc playlist trống). */
    slotAt(y) {
        if (!this.count || this.rows) return -1;
        const ly = y - this.y + this.scroll.offset - this.heroH - CT.HEAD, r = this.rowAt(ly);
        return r < 0 ? 0 : Math.min(this.count, r + (ly > this.tops[r] + this.rowH(r) / 2 ? 1 : 0));
    }
    /** Chỗ vẽ vạch chèn trước dòng slot (toạ độ trong danh sách). Mỗi chỗ thả chỉ có một vạch: có khe giữa hai khung thì nằm giữa khe, không thì nằm ở mép chung của hai dòng. */
    lineOf(slot) {
        const n = this.count; if (slot >= n) return n ? this.tops[n - 1] + this.rowH(n - 1) : 0;
        const g = this.headOf(slot), top = g ? g.top : this.tops[slot];
        if (!slot) return g ? Math.max(0, top - S(3)) : top;
        const end = this.tops[slot - 1] + this.rowH(slot - 1) + (this.gi[slot - 1] >= 0 ? S(8) : 0);      // khung của nhóm chìa ra dưới bài cuối
        return top > end ? Math.round((end + top) / 2) : this.tops[slot];
    }
    dbl(x, y, mask) {
        this.flush(); clearTimeout(this.peekTimer); this.held = null;
        const z = this.zoneAt(x, y);
        if (z && z.t === 'row' && !(mask & 12)) this.play(this.idxAt(z.row));
        else if (z && z.t === 'group' && !this.isAr) this.play(this.idxAt(z.g.from));
        else if (!z || (z.t !== 'play' && z.t !== 'idx')) this.down(x, y, mask);   // nhấn đúp nút phát không được thành phát rồi dừng
    }
    act(z) {
        if (z.t === 'play') { if (this.isSource) fb.PlayOrPause(); else this.play(0); }
        else if (z.t === 'shuffle') { if (plman.PlaybackOrder < 3) plman.PlaybackOrder = 4; this.play(Math.floor(Math.random() * this.d.n)); }      // tu 3 tro len da la xao san
        else if (z.t === 'back') this.goUp();
        else if (z.t === 'mode') this.host.setArtistMode(this.box.modes[z.i].key);
        else if (z.t === 'person') { const k = this.box.who[z.i].key; if (k !== this.d.who.pick) { this.d.who.pick = k; this.reload(true); } }
        else if (z.t === 'artist') this.host.openArtist(this.d.artist);
        else if (z.t === 'return') this.goBack();
        else if (z.t === 'cover' && this.face) HS.host.emit('viewface', this.face);
        else if (z.t === 'cover') HS.viewCover(this.handle(this.playing >= 0 ? this.playing : 0));
        else if (z.t === 'fav') HS.fav.flip(this.handle(this.idxAt(z.row)), () => this.repaintRow(z.row));
        else if (z.t === 'toggle') this.host.setGrouped(!this.host.grouped);
        else if (z.t === 'add' && this.query) HS.go('folder', { folder: '', query: this.query });
        else if (z.t === 'add') { if (this.isPl) fb.AddDirectory(); else ctLibrarySettings(); }
        else if (z.t === 'idx') { const i = this.idxAt(z.row); if (i === this.playing) fb.PlayOrPause(); else this.play(i); }
    }
    openAlbum(i) { clearTimeout(this.peekTimer); HS.go('album', { album: ctAlbumOf(this.handle(i), this.d.list), query: '', via: this.isAr ? this.d.who : null }); }
    play(i) {
        if (i < 0 || i >= this.d.n) return;
        if (!this.isPl) ctPlayItems(this.d.list, i); else if (HS.yt.has && typeof YT !== 'undefined') YT.playRow(this.d.pl, i); else plman.ExecutePlaylistDefaultAction(this.d.pl, i);
    }
    wheel(step) { this.scroll.by(-step * 3 * CT.ROW); }

    // --- chọn bài ---
    isSel(i) { return this.isPl ? plman.IsPlaylistItemSelected(this.d.pl, i) : this.sel.has(i); }
    /** Chọn các chỉ số này; add = giữ phần đã chọn. */
    select(list, add) {
        if (this.isPl) {
            if (!add) plman.ClearPlaylistSelection(this.d.pl);
            if (list.length) plman.SetPlaylistSelection(this.d.pl, list, true);
        } else { if (!add) this.sel.clear(); list.forEach(i => this.sel.add(i)); }
        this.repaint();
    }
    setFocusItem(i) {
        if (this.isPl) {
            if (plman.GetPlaylistFocusItemIndex(this.d.pl) === i) return;
            this.ownFocus = i; plman.SetPlaylistFocusItem(this.d.pl, i);
        } else this.focusI = i;
    }
    focusIndex() { return this.isPl ? plman.GetPlaylistFocusItemIndex(this.d.pl) : this.focusI; }
    range(a, b) { const out = []; for (let r = Math.min(a, b); r <= Math.max(a, b); r++) out.push(this.idxAt(r)); return out; }
    clickRow(row, mask) {
        const i = this.idxAt(row), shift = mask & 4, ctrl = mask & 8;
        if (shift) {
            let a = this.rowOf(this.anchor); if (a < 0) a = this.rowOf(this.focusIndex()); if (a < 0) a = row;
            this.anchor = this.idxAt(a); this.select(this.range(a, row), !!ctrl);
        } else if (ctrl) {
            if (!this.isSel(i)) this.select([i], true);
            else { if (this.isPl) plman.SetPlaylistSelectionSingle(this.d.pl, i, false); else this.sel.delete(i); this.repaint(); }
            this.anchor = i;
        } else { this.select([i], false); this.anchor = i; }
        this.setFocusItem(i); this.peekSoon(i);
    }
    pickGroup(g, add) { this.select(this.range(g.from, g.to - 1), add); this.anchor = this.idxAt(g.from); this.setFocusItem(this.anchor); }
    /** Các bài đang chọn mà mắt thấy được (khi đang lọc, bỏ qua bài bị ẩn). */
    visibleSelection() {
        const out = [];
        for (let r = 0, n = this.count; r < n; r++) { const i = this.idxAt(r); if (this.isSel(i)) out.push(i); }
        return out;
    }
    remove(note) {
        if (!this.isPl || !ctAllows(this.d.pl, 'RemoveItems')) return;
        const s = this.visibleSelection(), pl = this.d.pl; if (!s.length) return;
        if (this.rows) this.select(s, false);
        plman.UndoBackup(pl); plman.RemovePlaylistSelection(pl);
        HS.noteItems(pl, note || 'Removed ' + HS.tracks(s.length) + ' from “' + this.d.name + '”');
        const left = plman.PlaylistItemCount(pl);
        if (left) this.setFocusItem(Math.min(s[0], left - 1));
        this.later(50);
    }
    /** Ctrl+C, Ctrl+X, Ctrl+V qua bộ nhớ tạm của foobar2000 (dán được cả file từ Explorer). Dán ngay sau bài chọn cuối cùng; không chọn gì hoặc đang lọc thì vào cuối. */
    clip(vk) {
        const pl = this.d.pl, s = this.visibleSelection(), name = this.d.name, lock = () => HS.say('This playlist is locked'); if (pl < 0) return;
        if (vk === 0x56) {
            if (!ctAllows(pl, 'AddItems') || ctAuto(pl)) { lock(); return; }
            const l = fb.CheckClipboardContents() ? fb.GetClipboardContents(window.ID) : null, c = l ? l.Count : 0; if (!c) return;
            const n = plman.PlaylistItemCount(pl), at = s.length && !this.rows ? Math.min(n, s[s.length - 1] + 1) : n;
            plman.UndoBackup(pl); plman.ClearPlaylistSelection(pl); plman.InsertPlaylistItems(pl, at, l, true); HS.noteItems(pl, 'Pasted ' + HS.tracks(c) + ' into “' + name + '”');
            this.setFocusItem(at); this.anchor = at; this.later(50); setTimeout(() => { if (!this.shown || plman.ActivePlaylist !== pl) return; this.flush(); this.ensure(this.rowOf(at)); }, 80); return;
        }
        const cut = vk === 0x58; if (!s.length) return; if (cut && (!ctAllows(pl, 'RemoveItems') || ctAuto(pl))) { lock(); return; }
        const l = fb.CreateHandleList(); s.forEach(i => l.Add(this.handle(i)));
        if (!fb.CopyHandleListToClipboard(l)) HS.say('The tracks could not be copied'); else if (cut) this.remove('Cut ' + HS.tracks(s.length) + ' from “' + name + '”'); else HS.say('Copied ' + HS.tracks(s.length));
    }
    keyDown(vk) {
        this.flush();
        const ctrl = utils.IsKeyPressed(0x11), shift = utils.IsKeyPressed(0x10), n = this.count;
        if (vk === 0x08 && this.isSub) { this.goUp(); return; }
        if (ctrl && !shift && this.isPl && (vk === 0x43 || vk === 0x58 || vk === 0x56)) { if (HS.keys.heldKey !== vk) { HS.keys.hold(vk); this.clip(vk); } return; }      // giu phim khong dan lap lai
        if (!n) return;
        if (ctrl && vk === 0x41) { this.select(this.range(0, n - 1), false); return; }
        if (vk === 0x2E) { this.remove(); return; }
        const cur = this.rowOf(this.focusIndex());
        if (vk === 0x0D) { if (cur >= 0) this.play(this.idxAt(cur)); return; }
        const at = this.tops[Math.max(cur, 0)], page = Math.max(CT.ROW, this.h - this.barH - CT.HEAD - CT.ROW);
        const go = { 0x26: cur - 1, 0x28: cur + 1, 0x21: Math.min(cur - 1, this.rowAt(at - page)), 0x22: Math.max(cur + 1, this.rowAt(at + page)), 0x24: 0, 0x23: n - 1 }[vk];
        if (go === undefined) return;
        const row = Math.min(n - 1, Math.max(0, go)), i = this.idxAt(row);
        if (shift) {
            let a = this.rowOf(this.anchor); if (a < 0) a = cur < 0 ? row : cur;
            this.anchor = this.idxAt(a); this.select(this.range(a, row), false);
        } else { this.select([i], false); this.anchor = i; }
        this.setFocusItem(i); if (row) this.ensure(row); else this.scroll.to(0); this.peekSoon(i);
    }
    rightUp(x, y) {
        this.flush();
        const z = this.zoneAt(x, y);
        if (this.isPl && HS.look && this.count && !this.query && y < this.headY && !this.barOn) { HS.popup(x, y, HS.look.items(this.d.pl)); return; }      // phần đầu playlist: đổi bìa, đổi màu
        if (!z || (z.row < 0 && z.t !== 'group')) return;
        const i = this.idxAt(z.g ? z.g.from : z.row), pl = this.d.pl, h = this.handle(i), list = this.d.list;
        if (z.g) this.pickGroup(z.g, false);
        else if (!this.isSel(i)) { this.select([i], false); this.anchor = i; this.setFocusItem(i); }
        else if (this.rows) this.select(this.visibleSelection(), false);
        const s = this.visibleSelection(), openAlbum = ['Go to album', () => HS.go('album', { album: ctAlbumOf(h, list), query: '', via: this.isAr ? this.d.who : null })], by = TF.artist.EvalWithMetadb(h), openArtist = ['Go to artist', () => this.host.openArtist(by), !!by];
        const items = fb.CreateHandleList(); s.forEach(k => items.Add(this.handle(k)));
        if (this.isPl) {
            // Playlist có thể đổi trong lúc menu đang mở: chỉ dùng chỉ số khi đúng các bài đó vẫn nằm đó
            const id = HS.plId(pl), at = () => { const p = plman.FindByGUID(id), l = p < 0 ? null : plman.GetPlaylistItems(p); return l && s.every((k, j) => k < l.Count && l[k].Compare(items[j])) ? p : -1; };
            const same = f => () => { if (at() === this.d.pl) f(); else HS.host.emit('toast', { text: 'The playlist changed, so nothing was done' }); };
            ctMenu(x, y, [
                ['Play', same(() => this.play(i)), true, 'Enter'],
                ['Add to queue', () => { const p = at(); if (p >= 0) s.forEach(k => plman.AddPlaylistItemToPlaybackQueue(p, k)); else for (let j = 0; j < items.Count; j++) plman.AddItemToPlaybackQueue(items[j]); }],
                ['Play next from here', () => { const p = plman.FindByGUID(id), l = p < 0 ? null : plman.GetPlaylistItems(p); if (l && i < l.Count && l[i].Compare(h)) HS.queueFrom(l, i, p); else HS.host.emit('toast', { text: 'The playlist changed, so nothing was done' }); }],
                ['Remove from playlist', same(() => { this.select(s, false); this.remove(); }), ctAllows(pl, 'RemoveItems'), 'Del']
            ].concat(ctSendMenu(items, pl, ctAllows(pl, 'RemoveItems') && !ctAuto(pl) ? { ok: () => at() >= 0 && at() === this.d.pl && ctAllows(at(), 'RemoveItems'), run: to => { this.select(s, false); this.remove(ctMoved(s.length, this.d.name, to)); } } : null), [
                openAlbum, openArtist, ['Find another cover', () => HS.host.emit('pick', h)]
            ]), items, m => m.InitContextPlaylist());
        } else {
            ctMenu(x, y, [['Play', () => { if (i < this.d.n && this.handle(i).Compare(h)) this.play(i); }, true, 'Enter']].concat(ctQueueAndAppend(items, ['Play next from here', () => HS.queueFrom(list, i, -1)]), ctSendMenu(items, -1), this.isAl ? [openArtist] : this.isAr ? [openAlbum] : [openAlbum, openArtist], [['Find another cover', () => HS.host.emit('pick', h)]]), items, m => m.InitContext(items));
        }
    }

    event(name, a, b) {
        if (name === 'track') this.updatePlaying(true);
        else if (name === 'now' || name === 'state') this.updatePlaying(false);
        else if (name === 'metadb') { if (this.tagsChanged(a)) this.later(250); }
        else if (name === 'ytstep') { const n = HS.yt.now, k = n ? n.key : this.ytWas; this.ytWas = k; if (this.shown && k) for (let r = Math.max(0, this.rowAt(this.scroll.offset - this.heroH - CT.HEAD)); r < this.count && this.rowY(r) < this.y + this.h; r++) if (this.d.key[this.idxAt(r)] === k) this.repaintRow(r); }
        else if (name === 'library') { if (this.isAr) { if (this.d.who) [this.d.who].concat(this.d.who.parts).forEach(p => { p.items = null; }); this.later(1000); } else if (this.kind === 'folder') this.later(1000); }
        else if (!this.isPl) return;
        else if (name === 'look') { this.dress(); if (this.shown) this.repaint(); }
        else if (name === 'playlist_switch') { if (this.shown) this.reload(plman.ActivePlaylist !== this.d.pl); else this.dirty = true; }
        else if (name === 'playlist_items') { if (a === this.d.pl) this.later(50); }
        else if (name === 'playlists') this.later(50);
        else if (name === 'selection') this.repaint();
        else if (name === 'focus_item' && a === this.d.pl) {
            const own = b === this.ownFocus; this.ownFocus = -1;
            // Con trỏ do nơi khác đổi thì cuộn tới; riêng bài đang phát đã có sự kiện track lo.
            if (!own && !this.dirty && this.shown && b >= 0 && b !== this.locate()) this.ensure(this.rowOf(b));
        }
    }
}

// ---------- Danh mục album (gom theo thư mục) ----------
class CtAlbumIndex {
    constructor(onDone) { this.onDone = onDone; this.albums = []; this.state = 'none'; this.dirty = true; this.ticket = 0; this.shuffle(); }
    ensure() { if (this.state !== 'building' && (this.dirty || !this.albums.length)) this.build(); }
    /** Chia nhịp để giao diện không khựng; danh mục cũ vẫn dùng được tới khi bản mới xong. */
    build() {
        const ticket = ++this.ticket, list = fb.GetLibraryItems(), n = list.Count, groups = new Map(), who = new Map();
        this.state = 'building'; this.dirty = false;
        let pos = 0;
        const step = () => {
            if (ticket !== this.ticket) return;
            const end = Math.min(pos + CT.CHUNK, n);
            if (pos < end) {
                const part = ctSlice(list, pos, end);
                const f = TF.folder.EvalWithMetadbs(part), al = TF.album.EvalWithMetadbs(part);
                const ar = TF.artist.EvalWithMetadbs(part), ad = CT_TF.added.EvalWithMetadbs(part), ql = TF.quality.EvalWithMetadbs(part), od = CT_TF.order.EvalWithMetadbs(part);
                for (let i = 0; i < f.length; i++) {
                    let g = groups.get(f[i]);
                    if (!g) groups.set(f[i], g = { idx: [], od: new Map(), al: new Map(), ar: new Map(), added: '', hr: 0 });
                    g.idx.push(pos + i); g.od.set(pos + i, od[i]); ctBump(g.al, al[i]); ctBump(g.ar, ar[i]);
                    if (ar[i]) { const w = who.get(ar[i]); if (w) w.push(pos + i); else who.set(ar[i], [pos + i]); }
                    if (ad[i] > g.added) g.added = ad[i];
                    if (HS.quality(ql[i]).hires) g.hr++;
                }
                pos = end;
            }
            if (pos < n) { setTimeout(step, 1); return; }
            const out = [], at = new Int32Array(n);
            groups.forEach((g, key) => {
                g.idx.forEach(p => { at[p] = out.length; });
                const a = ctDescribe(key, g.idx.length, g.al, g.ar);
                // Thứ tự thư viện đổi sau mỗi lần mở: xếp lại để bìa đại diện luôn là của cùng một bài
                g.idx.sort((p, q) => (g.od.get(p) < g.od.get(q) ? -1 : 1));
                a.src = list; a.idx = g.idx; a.added = g.added; a.hires = g.hr * 2 > g.idx.length; a.sortName = ctFold(a.name);
                a.sortArtist = !a.artist ? '\uffff' : a.artist === 'Various artists' ? '\ufffe' : ctFold(a.artist);
                a.hay = a.sortName + '\n' + ctFold(a.artist) + '\n' + ctFold(a.folder);
                out.push(a);
            });
            this.albums = out; this.who = { by: who, at }; this.people = null; this.state = 'ready';
            this.onDone();
        };
        if (n > CT.CHUNK) setTimeout(step, 1); else step();
    }
    /** Danh sách nghệ sĩ, dựng khi cần. Người hát chung được tính cho từng người; tên ghép chỉ để nguyên khi không ai trong đó có bài riêng (tên ban nhạc). */
    artists() {
        if (this.people || !this.who) return this.people || [];
        const { by, at } = this.who, solo = new Map(), more = new Map(), hide = new Set();
        by.forEach((pos, raw) => { const k = ctFold(raw).trim(); if (!k) return; let e = solo.get(k); if (!e) solo.set(k, e = { names: new Map(), pos: [] }); e.names.set(raw, pos.length); e.pos = e.pos.concat(pos); });
        const base = new Set(solo.keys());
        by.forEach((pos, raw) => {
            const parts = ctParts(raw); if (parts.length < 2 || !parts.some(p => base.has(p.key))) return; hide.add(ctFold(raw).trim());
            parts.forEach(p => { const l = more.get(p.key); if (l) l.push(pos); else more.set(p.key, [pos]); let e = solo.get(p.key); if (!e) solo.set(p.key, e = { names: new Map(), pos: [] }); if (!base.has(p.key)) e.names.set(p.name, (e.names.get(p.name) || 0) + pos.length); });
        });
        const out = [];
        solo.forEach((e, key) => {
            if (hide.has(key)) return; const pos = e.pos.concat(...(more.get(key) || [])), al = new Map(); pos.forEach(p => al.set(at[p], (al.get(at[p]) || 0) + 1));
            // Bìa đại diện: album nhiều bài nhất của chính người này; album đó không có bìa thì lấy album kế tiếp
            let added = ''; const rank = []; al.forEach((c, i) => { const a = this.albums[i]; rank.push([c + (ctFold(a.artist).trim() === key ? 1e6 : 0), i]); if (a.added > added) added = a.added; });
            rank.sort((p, q) => q[0] - p[0] || p[1] - q[1]); const from = rank.slice(0, CT.LEADS).map(r => this.albums[r[1]]), lead = from[0];
            const name = ctTop(e.names).name; out.push({ key: lead.key, pic: lead.key + '\n' + key, from, id: key, who: ctArtist(name), name, artist: ctNum(al.size) + (al.size === 1 ? ' album, ' : ' albums, ') + HS.tracks(pos.length), tracks: pos.length, added, src: lead.src, idx: lead.idx, sortName: (/^[a-z]/.test(key) ? '' : '\uffff') + key, hay: key, hires: false });
        });
        this.who = null; this.people = out; return out;
    }
    sortedArtists(mode) { const s = (x, y) => (x < y ? -1 : x > y ? 1 : 0), n = (p, q) => s(p.sortName, q.sortName); return this.artists().slice().sort(mode === 'tracks' ? (p, q) => q.tracks - p.tracks || n(p, q) : mode === 'added' ? (p, q) => s(q.added, p.added) || n(p, q) : n); }
    /** Các bài của album theo đĩa / số bài / đường dẫn; tạo khi cần. */
    itemsOf(a) {
        if (a.items) return a.items;
        const out = fb.CreateHandleList();
        if (a.idx) a.idx.forEach(i => out.Add(a.src[i]));
        out.OrderByFormat(CT_TF.order, 1);
        a.items = out; return out;
    }
    /** Năm của từng album, chỉ đọc khi cần: bài đầu có ghi năm là đủ. */
    years() {
        const l = this.albums.filter(a => a.year === undefined), one = fb.CreateHandleList(); if (!l.length) return; l.forEach(a => one.Add(a.src[a.idx[0]]));
        CT_TF.year.EvalWithMetadbs(one).forEach((y, i) => { const a = l[i]; for (let k = 1; !y && k < a.idx.length; k++) y = CT_TF.year.EvalWithMetadb(a.src[a.idx[k]]); a.year = /^\d{4}$/.test(y) ? y : ''; });
    }
    shuffle() { this.seed = Math.floor(Math.random() * 0x7fffffff); }
    sorted(mode) {
        const s = (x, y) => (x < y ? -1 : x > y ? 1 : 0), byName = (p, q) => s(p.sortName, q.sortName) || s(p.key, q.key);
        if (mode === 'year') this.years();
        if (mode === 'random') { const w = new Map(this.albums.map(a => { let h = this.seed; for (let i = 0; i < a.key.length; i++) h = Math.imul(h ^ a.key.charCodeAt(i), 16777619); return [a, Math.imul(h ^ (h >>> 15), 2246822519) >>> 0]; })); return this.albums.slice().sort((p, q) => w.get(p) - w.get(q) || byName(p, q)); }      // cùng hạt giống thì cùng thứ tự: thư viện đổi cũng không xáo lại
        const cmp = mode === 'year' ? (p, q) => s(q.year, p.year) || byName(p, q) : mode === 'name' ? byName : mode === 'artist' ? (p, q) => s(p.sortArtist, q.sortArtist) || byName(p, q) : (p, q) => s(q.added, p.added) || byName(p, q);
        return this.albums.slice().sort(cmp);
    }
}

// ---------- Bài theo thư mục trong thư viện ----------
/** Giữ thư viện đã xếp theo thư mục / album / số bài cùng đường dẫn tương đối; chỉ dựng lại khi thư viện đổi. */
class CtTree {
    constructor() { this.list = null; this.paths = []; }
    reset() { this.list = null; this.paths = []; }
    under(folder) {
        if (!this.list || !this.list.Count) {
            this.list = fb.GetLibraryItems(); this.list.OrderByFormat(CT_TF.tree, 1);
            this.paths = this.list.GetLibraryRelativePaths().map(p => p.toLowerCase());
        }
        const pre = String(folder || '').replace(/[\\/]+$/, '').toLowerCase(); if (!pre) return this.list;
        const hits = [], key = pre + '\\';
        this.paths.forEach((p, i) => { if (p.lastIndexOf(key, 0) === 0) hits.push(i); });
        const n = hits.length;
        if (n && hits[n - 1] - hits[0] === n - 1) return ctSlice(this.list, hits[0], hits[0] + n);
        const out = fb.CreateHandleList(); hits.forEach(i => out.Add(this.list[i]));
        return out;
    }
}

// ---------- Lưới album ----------
class CtAlbumGrid extends CtView {
    constructor(host) {
        super(host);
        this.all = []; this.cards = [];
        this.sort = window.GetProperty(this.PROP, this.SORTS[0][0]);
        if (!this.SORTS.some(s => s[0] === this.sort)) this.sort = this.SORTS[0][0];
        this.covers = null; this.old = null; this.sizeTimer = 0; this.oldTimer = 0; this.libTimer = 0;
        this.rise = 0;
        this.measure(); this.pills = []; this.headH = 0;
    }
    measure() { this.pillW = this.SORTS.map(s => ctTextWidth(s[1], TYPE.smallBold()) + S(28)); }
    rescale(f) { super.rescale(f); this.measure(); this.zone = this.press = null; }
    get SORTS() { return CT.SORTS; }
    get PROP() { return 'HS.Sap xep album'; }
    get TITLE() { return ['Albums', ' album', ' albums']; }
    source() { return this.host.index.sorted(this.sort); }
    rad(s) { return S(8); }
    get align() { return DT.L; }
    headTall(own) { return own ? S(180) : S(144); }
    sub(a) { return this.sort === 'year' && a.year ? a.year + (a.artist ? ', ' + a.artist : '') : a.artist || HS.tracks(a.count); }
    headZone(px, py) { const i = this.query ? -1 : this.pills.findIndex(b => inBox(b, px, py)); return i < 0 ? null : { t: 'sort', i }; }
    show(nav) {
        this.host.index.ensure();
        const q = String(nav.query || '').trim(); if (q === this.query) return;
        this.query = q; this.words = ctWords(q); this.zone = this.press = null;
        this.filter(); this.layout(); this.scroll.to(0, true);
    }
    /** Danh mục vừa dựng xong. */
    refresh() {
        this.all = this.source(); this.zone = this.press = null;
        this.filter(); this.layout(); this.rehover(true); this.repaint();
    }
    filter() { this.cards = this.words.length ? this.all.filter(a => ctMatch(a.hay, this.words)) : this.all; }
    layout() {
        const min = S(156), gap = S(20), avail = this.w - 2 * CT.M;
        this.cols = Math.max(1, Math.floor((avail + gap) / (min + gap)));
        this.pitch = (avail + gap) / this.cols; this.size = Math.max(S(40), Math.floor(this.pitch - gap));
        this.cardH = this.size + S(10) + S(22) + S(19); this.rowH = this.cardH + S(28);
        // Nút sắp xếp nằm cùng hàng với số album; hẹp quá thì xuống hàng riêng.
        const total = this.pillW.reduce((s, w) => s + w + S(8), -S(8)), own = avail < total + S(120), was = this.headH;
        let px = own ? CT.M : this.w - CT.M - total, py = own ? S(124) : S(88), more = 0;
        this.pills = this.pillW.map(w => { if (own && px > CT.M && px + w > this.w - CT.M) { px = CT.M; py += S(40); more += S(40); } const b = { x: px, y: py, w, h: S(32) }; px += w + S(8); return b; });
        this.headH = this.query ? S(100) : this.headTall(own) + more;
        if (this.scroll.carry && this.scroll.target > was) this.scroll.shift(this.headH - was);      // phần đầu trang nghệ sĩ cao thấp theo khung: hàng đang xem vẫn đứng yên
        const rows = Math.ceil(this.cards.length / this.cols);
        this.setScroll(rows ? this.headH + rows * this.rowH : 0);
        if (this.w <= 0) return;
        if (!this.covers) this.makeCovers();
        else if (this.stale) {
            if (this.sizeTimer) clearTimeout(this.sizeTimer);
            this.sizeTimer = setTimeout(() => { this.sizeTimer = 0; if (this.stale) this.makeCovers(); this.repaint(); }, 250);
        }
    }
    /** Số bìa giữ lại: luôn dư so với một màn hình để không tải đi tải lại. */
    get need() { return Math.max(40, Math.ceil(this.cols * (Math.ceil(this.h / this.rowH) + 4) * 1.6)); }
    get stale() { return !!this.covers && (this.covers.size !== this.size || this.covers.max < this.need); }
    /** Chuyển hẳn sang trang khác thì bỏ bìa, khỏi giữ bộ nhớ. Không làm trong leave(): chuột rời khung cũng gọi leave() khi trang vẫn đang hiện. */
    free() { clearTimeout(this.sizeTimer); clearTimeout(this.oldTimer); this.sizeTimer = this.oldTimer = 0; this.covers = this.old = null; }
    makeCovers() {
        const c = new CoverCache(this.size, this.rad(this.size), this.need, () => { if (this.covers === c) this.repaint(); });
        if (this.covers) {
            // Giữ bộ bìa cũ thêm chút để không nháy ô trống khi đổi cỡ cửa sổ.
            this.old = this.covers; this.old.queue = [];
            if (this.oldTimer) clearTimeout(this.oldTimer);
            this.oldTimer = setTimeout(() => { this.oldTimer = 0; this.old = null; }, 2500);
        }
        this.covers = c;
    }
    cardBox(i) {
        return { x: this.x + CT.M + Math.round((i % this.cols) * this.pitch), y: this.y + this.headH + Math.floor(i / this.cols) * this.rowH - this.scroll.offset, w: this.size, h: this.cardH };
    }
    playBox(b) { const d = S(44); return { x: b.x + b.w - d - S(8), y: b.y + b.w - d - S(8), w: d, h: d }; }
    repaintCard(i) { if (i < 0 || i >= this.cards.length) return; const b = this.cardBox(i), p = S(10); ctRepaint(b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p); }
    isPlaying(a) { const n = this.host.now; return n.album && n.folder === a.key; }

    paint(gr) {
        if (!this.cards.length) { this.paintEmpty(gr); return; }
        const off = this.scroll.offset;
        if (off < this.headH) this.paintHead(gr, this.y - off);
        const first = Math.max(0, Math.floor((off - this.headH) / this.rowH)) * this.cols;
        const last = Math.min(this.cards.length, (Math.floor((off + this.h - this.headH) / this.rowH) + 1) * this.cols);
        const mayLoad = !this.scroll.dragging && Math.abs(this.scroll.target - this.scroll.pos) < this.h / 2;
        for (let i = first; i < last; i++) this.paintCard(gr, i, mayLoad);
        if (mayLoad) this.ahead(first, last);
        this.scroll.paint(gr);
    }
    /** Tải trước bìa của hai hàng dưới và một hàng trên để cuộn tới là có ngay. */
    ahead(first, last) {
        const c = this.covers, n = this.cards.length, want = i => { const a = this.cards[i]; c.ahead(a.pic || a.key, () => ctLeads(a)); };
        for (let i = last; i < Math.min(n, last + 2 * this.cols); i++) want(i);
        for (let i = Math.max(0, first - this.cols); i < first; i++) want(i);
    }
    paintHead(gr, top) {
        ctGlow(gr, this.x, top, this.w, this.headH);
        const x = this.x + CT.M, w = this.w - 2 * CT.M, count = ctNum(this.cards.length) + this.TITLE[this.cards.length === 1 ? 1 : 2], dim = ctDim(mix(T.base, T.wash, 0.4));
        if (this.query) {
            text(gr, 'Results for “' + this.query + '”', TYPE.title(), T.text, x, top + S(24), w, S(32));
            text(gr, count, TYPE.meta(), dim, x, top + S(58), w, S(22));
            return;
        }
        text(gr, this.TITLE[0], TYPE.hero(), T.text, x, top + S(26), w, S(60));
        text(gr, count, TYPE.meta(), dim, x, top + S(88), S(110), S(32));
        const hot = this.zone && this.zone.t === 'sort' ? this.zone.i : -1;
        this.pills.forEach((b, i) => {
            const on = this.SORTS[i][0] === this.sort;
            roundRect(gr, this.x + b.x, top + b.y, b.w, b.h, Math.floor(b.h / 2), on ? T.text : RGBA(255, 255, 255, hot === i ? 48 : 26));
            text(gr, this.SORTS[i][1], TYPE.smallBold(), on ? T.rail : T.text, this.x + b.x, top + b.y, b.w, b.h, DT.C);
        });
    }
    paintCard(gr, i, mayLoad) {
        const a = this.cards[i], b = this.cardBox(i), s = this.size, hover = !!this.zone && this.zone.card && this.zone.i === i, playing = this.isPlaying(a);
        if (hover) { const p = S(8); roundRect(gr, b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p, S(16), RGBA(255, 255, 255, 12)); }      // bìa bo 8 + đệm 8 = bo 16
        const pk = a.pic || a.key; let img = ctCover(this.covers, pk, () => ctLeads(a), mayLoad);
        if (img === undefined && this.old) img = this.old.map.get(pk);
        ctDrawCover(gr, img, b.x, b.y, s, this.rad(s));
        if (a.hires && img !== undefined) HS.hiResOn(gr, b.x, b.y, s, hover ? Math.round(255 * Math.pow(1 - Math.min(1, Math.max(0, this.rise)), 3)) : 255, 0.2);      // nút phát hiện ở cùng góc: logo nhường chỗ
        text(gr, a.name, TYPE.name(), playing ? ctAccentOn(T.base) : T.text, b.x, b.y + s + S(10), s, S(22), this.align);
        text(gr, this.sub(a), TYPE.small(), ctDim(T.base), b.x, b.y + s + S(32), s, S(18), this.align);
        if (!hover || this.rise <= 0) return;
        const e = 1 - Math.pow(1 - this.rise, 3), p = this.playBox(b), y = p.y + Math.round(S(12) * (1 - e)), alpha = Math.round(255 * e);
        circle(gr, p.x, y, p.w, withAlpha(this.zone.t !== 'cardplay' ? T.accent : this.press && this.press.t === 'cardplay' ? mix(T.accent, T.rail, 0.16) : ctLighter(T.accent), alpha));
        icon(gr, playing && !fb.IsPaused ? ICON.pause : ICON.play, 18, withAlpha(T.onAccent, alpha), p.x, y, p.w, p.h);
    }
    paintEmpty(gr) {
        ctGlow(gr, this.x, this.y, this.w, Math.min(this.h, S(200)));
        let title, body, btn = null, glyph = ICON.album;
        if (this.host.index.state === 'building' && !this.all.length) { title = 'Sorting albums'; body = 'Reading your library. This takes a moment.'; }
        else if (this.query && this.all.length) {
            glyph = ICON.search; title = 'Nothing found for “' + this.query + '”';
            body = 'Try another album, artist or folder name. Accents are optional.';
        } else {
            title = CT.NO_LIB[0]; body = CT.NO_LIB[1]; btn = CT.NO_LIB[2];
        }
        this.emptyBtn = ctEmpty(gr, this, glyph, title, body, btn, !!this.zone && this.zone.t === 'cfg');
    }

    zoneAt(x, y) {
        if (!this.hit(x, y)) return null;
        if (!this.cards.length) return inBox(this.emptyBtn, x, y) ? { t: 'cfg', i: 0 } : null;
        const px = x - this.x, py = y - this.y + this.scroll.offset;
        if (py < this.headH) return this.headZone(px, py);
        const c = Math.floor((px - CT.M) / this.pitch); if (px < CT.M || c >= this.cols) return null;
        const i = Math.floor((py - this.headH) / this.rowH) * this.cols + c;
        if (i >= this.cards.length) return null;
        const b = this.cardBox(i); if (!inBox(b, x, y)) return null;
        return { t: inBox(this.playBox(b), x, y) ? 'cardplay' : 'card', i, card: true };
    }
    setZone(z, quiet) {
        const o = this.zone, oc = o && o.card ? o.i : -1, zc = z && z.card ? z.i : -1; this.zone = z;
        if (oc !== zc) this.startRise(zc >= 0);
        if (quiet || (o ? o.t + o.i : '') === (z ? z.t + z.i : '')) return;
        this.repaintCard(oc); this.repaintCard(zc);
        if ((o && !o.card) || (z && !z.card)) ctRepaint(this.x, this.y, this.w, this.cards.length ? this.headH - this.scroll.offset : this.h);
    }
    /** Nút phát trồi lên ~150 ms khi trỏ vào thẻ. */
    startRise(on) {
        HS.stopAnim('rise'); this.rise = 0; if (!on) return;
        HS.animate('rise', dt => {
            this.rise = Math.min(1, this.rise + dt / 0.15);
            if (this.shown && this.zone && this.zone.card) this.repaintCard(this.zone.i);
            return this.rise < 1;
        });
    }
    grab(x, y) { return !this.zoneAt(x, y) && !(this.scroll.max > 0 && inBox(this.scroll.box, x, y)); }
    move(x, y, mask) {
        const p = this.press;
        if (p && p.t === 'card' && mask & 1 && Math.abs(x - p.x) + Math.abs(y - p.y) > S(6)) {
            const a = this.cards[p.i]; this.press = null; HS.startDrag(this.itemsOf(a), a.name); return;
        }
        if (this.scroll.move(x, y)) { this.setZone(null); window.SetCursor(CT_ARROW); return; }
        const z = this.zoneAt(x, y); this.setZone(z); window.SetCursor(z ? CT_HAND : CT_ARROW);
    }
    down(x, y) { this.press = this.scroll.down(x, y) ? null : this.zoneAt(x, y); if (this.press) { this.press.x = x; this.press.y = y; if (this.press.t === 'cardplay') this.repaintCard(this.press.i); } }
    up(x, y) {
        if (this.scroll.up()) return;
        const p = this.press, z = this.zoneAt(x, y); this.press = null; if (p && p.t === 'cardplay') this.repaintCard(p.i);
        if (p && z && p.t === z.t && p.i === z.i) this.act(z);
    }
    dbl(x, y) { if (this.scroll.down(x, y)) return; const z = this.zoneAt(x, y); if (z && z.t === 'sort') this.press = z; }
    act(z) {
        if (z.t === 'cfg') ctLibrarySettings();
        else if (z.t === 'sort') {
            const k = this.SORTS[z.i][0]; if (k === 'random') this.host.index.shuffle(); else if (k === this.sort) return;
            this.sort = k; window.SetProperty(this.PROP, k);
            this.all = this.source(); this.filter(); this.repaint();
        } else if (z.t === 'card') this.open(this.cards[z.i]);
        else this.playAlbum(this.cards[z.i]);
    }
    open(a) { this.host.index.itemsOf(a); HS.go('album', { album: a, query: '' }); }
    itemsOf(a) { return this.host.index.itemsOf(a); }
    playAlbum(a) { if (this.isPlaying(a)) fb.PlayOrPause(); else ctPlayItems(this.itemsOf(a), 0); }
    rightUp(x, y) {
        const z = this.zoneAt(x, y); if (!z || !z.card) return;
        const a = this.cards[z.i], items = this.itemsOf(a), what = this.TITLE[1];
        ctMenu(x, y, [['Open' + what, () => this.open(a)], ['Play' + what, () => ctPlayItems(items, 0)]].concat(ctQueueAndAppend(items), [['Find another cover', () => HS.host.emit('pick', a.src[a.idx[0]])]]), items, m => m.InitContext(items));
    }
    wheel(step) { this.scroll.by(-step * Math.round(this.rowH * 0.6)); }
    keyDown(vk) {
        const v = this.scroll, by = { 0x26: -this.rowH, 0x28: this.rowH, 0x21: S(60) - this.h, 0x22: this.h - S(60) }[vk];
        if (by) v.by(by); else if (vk === 0x24) v.to(0); else if (vk === 0x23) v.to(v.max);
    }
    event(name) {
        if (name === 'library') {
            this.host.index.dirty = true;
            if (this.libTimer) clearTimeout(this.libTimer);
            this.libTimer = setTimeout(() => { this.libTimer = 0; if (this.shown || this.host.cur === this.host.artists || this.host.cur === this.host.artistGrid) this.host.index.build(); }, 1000);
        } else if (name === 'now' || name === 'state' || name === 'track') this.repaint();
    }
}

/** Lưới nghệ sĩ: ảnh tròn lấy từ bìa album tiêu biểu. */
class CtArtistGrid extends CtAlbumGrid {
    get SORTS() { return CT.ARTIST_SORTS; }
    get PROP() { return 'HS.Sap xep nghe si'; }
    get TITLE() { return ['Artists', ' artist', ' artists']; }
    get align() { return DT.C; }
    source() { return this.host.index.sortedArtists(this.sort); }
    rad(s) { return Math.floor(s / 2); }
    show(nav) { if (this.seen !== this.host.index.albums) { this.seen = this.host.index.albums; this.all = this.source(); this.filter(); this.layout(); } super.show(nav); }
    refresh() { this.seen = null; if (this.shown) { this.seen = this.host.index.albums; super.refresh(); } }
    isPlaying(a) { const n = this.host.now; return n.album && !!n.artist && (n.artist === a.id || n.credits.indexOf(a.id) >= 0); }
    itemsOf(a) { return ctArtistItems(a.who); }
    open(a) { HS.go('artist', { artist: a.who, query: '' }); }
}

/** Album của một nghệ sĩ, xem dạng lưới như trang Albums. Phần đầu trang (bìa, tên, các nút) là của danh sách bài host.artist. */
class CtArtistAlbums extends CtAlbumGrid {
    get hero() { return this.host.artist; }
    measure() { this.pillW = []; }      // trang nghệ sĩ không có hàng nút sắp xếp
    get heroH() { return this.query ? 0 : this.hero.heroH; }
    headTall() { return this.hero.heroH + S(20); }
    source() {
        const d = this.hero.d, X = this.host.index; this.subs = new Map(); if (!d.n || (X.state !== 'ready' && !X.albums.length)) return [];
        const by = new Map(X.albums.map(a => [a.key, a])), dir = TF.folder.EvalWithMetadbs(d.list), year = CT_TF.year.EvalWithMetadbs(d.list), out = [], solo = !d.people.length || !!d.who.pick, me = ctFold(d.name).trim();
        dir.forEach((k, i) => {
            if (this.subs.has(k)) { if (!this.subs.get(k).y) this.subs.get(k).y = year[i]; return; }
            this.subs.set(k, { y: year[i] }); let a = by.get(k);
            if (!a) { a = ctAlbumOf(d.list[i], d.list); a.src = a.items; a.idx = Array.from({ length: a.items.Count }, (_, j) => j); a.hay = ctFold(a.name + '\n' + a.artist + '\n' + a.folder); }      // bài ngoài thư viện
            out.push(a);
        });
        out.forEach(a => { const e = this.subs.get(a.key), same = solo && ctFold(a.artist).trim() === me; e.s = same || !a.artist ? e.y || HS.tracks(a.count || a.idx.length) : a.artist + (e.y ? ', ' + e.y : ''); });
        return out;
    }
    sub(a) { const e = this.subs.get(a.key); return e ? e.s : ''; }
    layout() { this.hero.setBounds(this.x, this.y, this.w, this.h); super.layout(); }
    /** Nạp lại thẻ album theo danh sách bài hiện tại của trang nghệ sĩ. */
    load() {
        const d = this.hero.d, was = (this.seenD || {}), fresh = was.who !== d.who || was.name !== d.name;
        if (this.seenD !== d || this.seenA !== this.host.index.albums) { this.seenD = d; this.seenA = this.host.index.albums; this.all = this.source(); this.zone = this.press = null; }
        this.filter(); this.layout(); if (fresh) this.scroll.to(0, true); this.rehover(true); this.repaint();
    }
    show(nav) { this.host.index.ensure(); this.hero.show(Object.assign({}, nav, { query: '' })); this.load(); super.show(nav); }
    refresh() { if (this.shown) this.load(); }
    leave() { super.leave(); this.hero.zone = null; }
    paintHead(gr, top) { if (this.query) { super.paintHead(gr, top); return; } this.hero.zone = this.zone && !this.zone.card ? this.zone : null; this.hero.paintHero(gr, top); }
    paintEmpty(gr) { if (this.hero.d.n || this.query) { super.paintEmpty(gr); return; } this.emptyBtn = null; ctGlow(gr, this.x, this.y, this.w, Math.min(this.h, S(200))); ctEmpty(gr, this, ICON.artist, 'No tracks by this artist', 'Their files may have been moved or removed from the library.', null, false); }
    headZone(px, py) { return this.query ? null : this.hero.heroZone(px, py); }
    act(z) { if (z.card || z.t === 'cfg') super.act(z); else this.hero.act(z); }
    open(a) { this.itemsOf(a); HS.go('album', { album: a, query: '', via: this.hero.d.who }); }
    keyDown(vk) { if (vk === 0x08) this.hero.goUp(); else super.keyDown(vk); }
}

// ---------- Content ----------
class Content extends Component {
    constructor() {
        super();
        window.DlgCode = 0x0004;   // nhận cả phím mũi tên, Enter, Home/End
        this.find = null; this.cur = null; this.inside = false; this.downOn = null; this.dropping = false;
        this.now = { folder: '', album: false, artist: '', credits: [] }; this.fold = new CtFold(this);
        this.grouped = !!window.GetProperty('HS.Nhom theo album', true);
        this.thumbs = new CoverCache(CT.THUMB, S(4), 120, () => { if (this.cur && this.cur !== this.grid && this.cur !== this.artists && this.cur !== this.artistGrid) this.cur.repaint(); });
        // Màu của từng album, đo trên bìa gốc ngay khi tải xong
        this.tints = new Map(); this.tint = (key, bmp) => { if (!bmp) this.tints.delete(key); else if (!this.tints.has(key)) this.tints.set(key, HS.coloursFromImage(bmp)); };      // do mot lan thoi: anh co khac do ra mau hoi lech
        this.thumbs.onImage = this.tint;
        this.index = new CtAlbumIndex(() => { this.grid.refresh(); this.artists.refresh(); this.artistGrid.refresh(); });
        this.playlist = new CtTrackList(this, 'playlist');
        this.album = new CtTrackList(this, 'album');
        this.tree = new CtTree();
        this.folder = new CtTrackList(this, 'folder');
        this.grid = new CtAlbumGrid(this);
        this.artist = new CtTrackList(this, 'artist'); this.artists = new CtArtistGrid(this); this.artistGrid = new CtArtistAlbums(this);
        this.stats = typeof CtStats === 'undefined' ? null : new CtStats(this);      // stats.js
        this.artistMode = window.GetProperty('HS.Trang nghe si', 'grid') === 'list' ? 'list' : 'grid';
    }
    rescale(f) { this.thumbs.resize(CT.THUMB, S(4)); [this.playlist, this.album, this.folder, this.artist, this.grid, this.artists, this.artistGrid].concat(this.stats || []).forEach(v => v.rescale(f)); }
    layout() { if (this.w <= 0 || this.h <= 0) return; if (this.cur) this.cur.setBounds(this.x, this.y, this.w, this.h); else this.sync(); }
    /** Panel cao thấp đổi vì dải sóng nhạc vừa thu gọn / mở lại: giữ các hàng đứng yên trên màn hình. */
    setBounds(x, y, w, h) {
        const dh = this.cur && this.w > 0 && this.h > 0 && w > 0 && h > 0 && this.fold.open ? h - this.h : 0, run = () => super.setBounds(x, y, w, h);
        if (dh) this.fold.carry(this.cur, dh, run); else run();
    }
    /** Đưa đúng màn hình theo HS.nav lên. */
    sync() {
        const n = HS.nav, v = n.view === 'stats' && this.stats && !(n.query && !(this.find && FindPop.fits())) ? this.stats : n.view === 'stats' ? this.grid : n.view === 'album' && n.album ? this.album : n.view === 'albums' || n.view === 'album' ? this.grid : n.view === 'folder' ? this.folder : n.view === 'artist' && n.artist ? (this.artistMode === 'grid' ? this.artistGrid : this.artist) : n.view === 'artist' || n.view === 'artists' ? this.artists : this.playlist;
        // Dang go trong khung tim thi man hinh van la no: khong tan hinh, chi luc khung do mo ra hay dong lai
        const at = v === this.album ? n.album : v === this.artist || v === this.artistGrid ? n.artist : v === this.folder ? n.folder || '' : null, was = this.at; this.at = at;
        if (this.cur && (v !== this.cur || at !== was || (this.find && this.find.wants(n.query) !== this.find.on))) HS.cross();
        if (v !== this.cur) {
            if (this.cur) { this.cur.leave(); this.cur.press = null; if (this.cur === this.artistGrid || (this.stats && this.cur === this.stats)) this.cur.free(); else if (this.cur === this.grid || this.cur === this.artists) this.freeLater(this.cur); }
            this.cur = v; this.fold.soon(); v.setBounds(this.x, this.y, this.w, this.h); if (v.covers === null && v.w > 0) v.layout();
        }
        // Du rong thi ket qua tim hien o khung rieng (find.js), danh sach giu nguyen de keo tha vao dung cho
        if (this.find) this.find.set(n.query);
        v.show(this.find && this.find.on ? Object.assign({}, n, { query: '' }) : n); v.rehover(true); this.repaint();
    }
    /** Lưới bìa giữ thêm 45 giây cho lúc quay lại ngay, rồi bỏ: hàng chục MB, mà bản nhỏ đọc lại từ đĩa rất nhanh. */
    freeLater(v) { clearTimeout(v.freeT); v.freeT = setTimeout(() => { if (this.cur !== v) v.free(); }, 45000); }
    /** Trang nghệ sĩ: 'list' = từng bài theo album, 'grid' = lưới album. Nhớ cho lần sau. */
    setArtistMode(m) { if (m === this.artistMode) return; this.artistMode = m; window.SetProperty('HS.Trang nghe si', m); this.sync(); this.cur.scroll.to(0, true); }
    openArtist(name) { const a = ctArtist(name); if (a.key) HS.go('artist', { artist: a, album: null, query: '' }); }
    /** Vị trí bài đang phát: { pl, i }. Phát ngoài playlist (hàng đợi, bài đã bị gỡ ra) thì tìm bài đó: playlist đang phát, playlist đang mở, rồi các playlist khác. */
    findPlaying() {
        const l = plman.GetPlayingItemLocation(), h = HS.now.handle; if (l.IsValid) return { pl: l.PlaylistIndex, i: l.PlaylistItemIndex };
        const n = plman.PlaylistCount, order = [plman.PlayingPlaylist, plman.ActivePlaylist]; for (let p = 0; p < n; p++) order.push(p);
        for (const p of h ? new Set(order) : []) if (p >= 0 && p < n) { const i = plman.GetPlaylistItems(p).Find(h); if (i >= 0) return { pl: p, i }; }
        return null;
    }
    /** Bấm góc bài đang phát: bỏ tìm kiếm và khung phủ, mở đúng playlist, đưa đúng bài ra giữa. */
    toPlaying() {
        if (!HS.now.handle || this.w <= 0) return;
        const at = this.findPlaying(), L = this.playlist; if (!at) { HS.say('The playing track is not in any playlist'); return; }
        if (plman.ActivePlaylist !== at.pl) plman.ActivePlaylist = at.pl;
        HS.go('playlist', { album: null, query: '', folder: '' });
        L.flush(); if (at.i >= L.d.n) return;
        L.select([at.i], false); L.anchor = at.i; L.setFocusItem(at.i); L.centre(L.rowOf(at.i));
    }
    setGrouped(on) {
        this.grouped = on; window.SetProperty('HS.Nhom theo album', on);
        this.playlist.regroup(); this.folder.regroup();
    }
    paint(gr) {
        if (this.cur) this.cur.paint(gr);
        if (this.dropping && this.playlist.dropAt < 0) {
            const t = S(2), p = S(5), r = S(10);             // thả vào đâu cũng được: viền cả vùng, bo theo góc thẻ
            gr.SetSmoothingMode(4); gr.DrawRoundRect(this.x + p, this.y + p, Math.max(1, this.w - 2 * p), Math.max(1, this.h - 2 * p), r, r, t, T.accent); gr.SetSmoothingMode(0);
        }
    }
    move(x, y, m) { this.inside = true; this.cur.move(x, y, m); }
    leave() { this.inside = false; this.cur.leave(); window.SetCursor(CT_ARROW); }
    down(x, y, m) { this.downOn = this.cur; this.cur.down(x, y, m); }
    up(x, y, m) { this.cur.up(x, y, m); }
    // Nhấn đúp vào thẻ album: cú đầu đã mở album, cú sau không được rơi trúng một bài bên trong.
    dbl(x, y, m) { if (this.downOn === this.cur) this.cur.dbl(x, y, m); }
    grab(x, y) { return !!this.cur && this.cur.grab(x, y); }
    /** Ca phan dau (bia, ten playlist) deu keo duoc cua so, khong chi mep tren. */
    get dragH() { const c = this.cur; return c && c.heroH && c.heroH > c.scroll.offset ? this.y + c.heroH - c.scroll.offset : 0; }      // toạ độ trong panel
    /** Thả thư mục / bài / album vào đây. Đang xem playlist thì chèn đúng chỗ thả, màn hình khác thì thêm vào cuối playlist đang mở. */
    dragOver(a, x, y, dropped) {
        const L = this.playlist, here = this.cur === L;
        let pl = plman.ActivePlaylist;
        if (pl >= 0 && !HS.canAdd(pl)) { a.Effect = 0; a.Text = 'This playlist is locked'; return; }
        if (pl >= 0 && pl === HS.dragWhole && HS.dragMine()) { a.Effect = 0; a.Text = 'Already in this playlist'; return; }       // tha chinh no vao no: chi nhan doi moi bai
        if (here) {
            L.flush();
            HS.edgeScroll(this.edge || (this.edge = {}), L.scroll, y, L.headY + CT.HEAD, this.y + this.h, S(44), S(44));
        }
        const slot = here ? L.slotAt(y) : -1, own = here && a.IsInternal && HS.dragPl === pl;
        if (own && (slot < 0 || !ctAllows(pl, 'ReorderItems'))) { a.Effect = 0; return; }
        // Kéo một dãy bài liền nhau rồi thả ngay trên hoặc ngay dưới chính nó: không đổi gì, nên không vẽ vạch
        const at = own && HS.dragAt || [], lo = at.reduce((m, i) => Math.min(m, i), 1e9), hi = at.reduce((m, i) => Math.max(m, i), -1), stay = at.length > 0 && hi - lo === at.length - 1 && slot >= lo && slot <= hi + 1;
        if (slot !== L.dropAt || stay !== L.dropStay || !this.dropping) { L.dropAt = slot; L.dropStay = stay; this.dropping = true; this.repaint(); }
        if (!dropped) { HS.allowDrop(a, stay ? 'Already here' : own ? 'Move here' : pl < 0 ? 'New playlist' : 'Add to “' + plman.GetPlaylistName(pl) + '”'); return; }
        if (own) {
            a.Effect = 0; if (stay) return;       // tha dung cho cu: khong co gi de hoan tac
            // foobar đếm vị trí đích sau khi đã nhấc các bài đang chọn ra: trừ đi số bài chọn nằm phía trên chỗ thả
            let above = 0; for (let i = 0; i < slot; i++) if (plman.IsPlaylistItemSelected(pl, i)) above++;
            plman.UndoBackup(pl); plman.MovePlaylistSelectionV2(pl, slot - above); HS.noteItems(pl, 'Reordered tracks in “' + plman.GetPlaylistName(pl) + '”'); L.later(50); return;
        }
        const fresh = pl < 0;
        if (pl < 0) { pl = plman.CreatePlaylist(0, HS.dragName || 'New playlist'); plman.ActivePlaylist = pl; }
        HS.takeDrop(a, pl, slot < 0 ? plman.PlaylistItemCount(pl) : slot, true, fresh);
    }
    dragLeave() { if (this.dropping) { this.dropping = false; this.playlist.dropAt = -1; this.repaint(); } }
    rightUp(x, y, m) { this.cur.rightUp(x, y, m); }
    wheel(s, x, y) { const c = this.cur; c.scroll.hand(() => c.wheel(s, x, y), -Math.sign(s)); }
    panner(x, y) { return this.cur ? this.cur.panner(x, y) : null; }
    keyDown(vk) { const c = this.cur; c.scroll.hand(() => c.keyDown(vk), { 0x26: -1, 0x21: -1, 0x24: -1, 0x28: 1, 0x22: 1, 0x23: 1 }[vk] || 0); }
    focus(on) { if (on && this.cur === this.playlist) plman.SetActivePlaylistContext(); }
    event(name, a, b, c) {
        if (HS.hist && (name === 'nav' || name === 'playlist_switch')) HS.hist.touch(); if (this.stats) this.stats.event(name, a);
        if (name === 'playlist_switch' && this.w > 0 && this.cur === this.playlist && plman.ActivePlaylist !== this.playlist.d.pl) HS.cross();
        if (name === 'nav') { if (this.w > 0) this.sync(); return; }
        if (name === 'locate') { this.toPlaying(); return; }
        if (name === 'open') { const h = HS.now.handle; if (!h) return; if (a === 'artist') this.openArtist(HS.now.artist); else HS.go('album', { album: ctAlbumOf(h, HS.oneItem(h)), query: '' }); return; }
        if (name === 'visfold') { this.fold.until = HS.clock() + 1000; return; }
        if (name === 'time' || name === 'volume' || name === 'order' || name === 'listscroll') return;
        if (name === 'cover') {
            const G = this.grid, dir = a.slice(0, a.lastIndexOf('|'));
            [this.thumbs, this.playlist.heroCache, this.album.heroCache, this.folder.heroCache].forEach(k => { if (k) k.drop(a); }); if (this.artist.heroCache) this.artist.heroCache.clear(); Array.from(this.tints.keys()).forEach(k => { if (k === a || k.startsWith(a + '\n')) this.tints.delete(k); });
            const P = this.playlist; Array.from(P.faces).forEach(f => { if (f[1].keys.indexOf(a) >= 0) P.faces.delete(f[0]); }); P.dress();
            [G.covers, G.old, this.artistGrid.covers, this.artistGrid.old].forEach(k => { if (k) k.drop(dir); });
            const hit = new Set(this.artists.all.filter(p => p.from.some(q => q.key === dir)).map(p => p.pic)); [this.artists.covers, this.artists.old].forEach(k => { if (k) k.dropIf(q => hit.has(q)); }); this.repaint(); return;
        }
        if (name === 'now' || name === 'state' || name === 'track') {
            const p = fb.IsPlaying ? plman.PlayingPlaylist : -1;
            this.now = {
                artist: ctFold(HS.now.artist).trim(), credits: ctCredits(HS.now.artist),
                folder: HS.now.handle ? TF.folder.EvalWithMetadb(HS.now.handle) : '',
                album: p >= 0 && p < plman.PlaylistCount && plman.GetPlaylistName(p) === CT.PL_NAME
            };
        }
        if (name === 'library') this.tree.reset();
        this.playlist.event(name, a, b, c); this.folder.event(name, a, b, c); this.album.event(name, a, b, c); this.grid.event(name, a, b, c);
        this.artist.event(name, a, b, c); if (name !== 'library') { this.artists.event(name, a, b, c); this.artistGrid.event(name, a, b, c); }
    }
}
