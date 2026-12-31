'use strict';
/**
 * YouTube Music trong o tim kiem. Can plugin foo_youtube (phat) va yt-dlp (plugin tu tai); khong co plugin thi giao dien nhu chua tung co phan nay.
 * Tim kiem chi gui di khi nguoi dung bam "Search YouTube". Khong dang nhap, khong gui gi khac ngoai cum tu dang tim.
 * Ket qua la bai that: ten, nghe si, album nam ngay trong duong dan (fb2k_...), nen keo tha, xep hang doi, tim, loi bai hat deu dung nhu file.
 *
 * YouTube can ~10 giay de mo mot bai. YT.warm mo san bai o luong nen (giai ma thu 1 giay), xong moi phat: nhac dang nghe khong bi ngat,
 * va bai ke tiep luon duoc mo san nen chuyen bai gan nhu lien.
 */
const YT = {
    API: 'https://music.youtube.com/youtubei/v1/', FILTER: { songs: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==', videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA==' },
    FRESH: 5 * 36e5, KEEP: 9, SLOW: 45000, STEP: 100,        // plugin nho 10 bai da mo, link song 6 gio
    warmed: new Map(), busy: new Map(), pics: new Map(), jobs: new Map(), saving: new Set(), later: [], rest: 0, ticket: 0, tick: 0, at: 0, len: 0, tried: '',

    // ---------- Hoi YouTube ----------
    async ask(path, body) {
        const d = new Date(Date.now() - 2 * 864e5), day = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
        body.context = { client: { clientName: 'WEB_REMIX', clientVersion: '1.' + day + '.01.00', hl: 'en' } };
        const r = await http.RequestAsync(YT.API + path + '?prettyPrint=false', { Method: 'POST', Timeout: 15000, Headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com' }, Body: JSON.stringify(body) }).Result;
        if (r.Status !== 200) throw new Error('HTTP ' + r.Status); return JSON.parse(r.Body);
    },
    /** Moi muc mang ten name nam bat ky dau trong o, theo thu tu. */
    all(o, name, out) { out = out || []; if (Array.isArray(o)) o.forEach(v => YT.all(v, name, out)); else if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (k === name) out.push(o[k]); else YT.all(o[k], name, out); }); return out; },
    str(t) { return t && t.runs ? t.runs.map(r => r.text).join('') : ''; },
    secs(s) { return /^\d+(:\d\d)+$/.test(s) ? s.split(':').reduce((a, v) => a * 60 + +v, 0) : 0; },
    pic(o) { const l = YT.all(o, 'thumbnails')[0]; return l && l.length ? l[l.length - 1].url : ''; },
    /** Bo phan rao dau: "(Official Video)", "| Official MV", "[4K]"; "Nghe si - Ten" thi chi giu ten khi dung nghe si do. */
    tidy(t, who) {
        const junk = '(official|music video|lyrics?( video)?|audio|m\\/?v|visuali[sz]er|4k|hd)', s = t.replace(new RegExp('\\s*[\\[(][^\\])]*\\b' + junk + '\\b[^\\])]*[\\])]', 'gi'), '').replace(new RegExp('\\s*[|/]+\\s*[^|]*\\b' + junk + '\\b[^|]*$', 'i'), '').trim() || t;
        const m = /^(.+?)\s+[-–—|]\s+(.+)$/.exec(s), f = v => ctFold(v).replace(/[^a-z0-9]+/g, ''), a = m && f(m[1]), b = f(who); return m && a && b && (b.indexOf(a) >= 0 || a.indexOf(b) >= 0) ? m[2].trim() : s;
    },
    make(id, title, parts, pic, video) {
        const p = parts.filter(s => s && !/^(song|video)$/i.test(s)), len = p.length && YT.secs(p[p.length - 1]) ? p.pop() : '', who = p[0] || '', alb = !video && p[1] && !/\b(views|plays|likes)$/i.test(p[1]) ? p[1] : '';
        return { id, title: video ? YT.tidy(title, who) : title, artist: who, album: alb, secs: YT.secs(len), pic, video: !!video };
    },
    rows(j, video) {
        const seen = new Set(), out = []; YT.all(j, 'musicResponsiveListItemRenderer').forEach(r => {
            const id = r.playlistItemData && r.playlistItemData.videoId, c = (r.flexColumns || []).map(q => YT.str(q.musicResponsiveListItemFlexColumnRenderer.text)); if (!id || !c[0] || seen.has(id)) return; seen.add(id);
            const fixed = YT.all(r.fixedColumns || [], 'text').map(YT.str).filter(s => YT.secs(s)), pic = YT.pic(r.thumbnail), v = video === undefined ? /ytimg\.com/.test(pic) : video;
            out.push(YT.make(id, c[0], fixed.length ? [c[1], c[2] || '', fixed[0]] : (c[1] || '').split(' • '), pic, v));
        }); return out;
    },
    /** Link dan vao o tim -> { v } | { list } | null. */
    link(q) {
        const s = String(q || '').trim(); if (!/^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(s)) return null;
        const v = /(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/.exec(s), l = /[?&]list=([\w-]{10,})/.exec(s); return v ? { v: v[1] } : l ? { list: l[1] } : null;
    },
    async find(q, mode) {
        const l = YT.link(q); if (!l) return YT.rows(await YT.ask('search', { query: q, params: YT.FILTER[mode] }), mode === 'videos');
        const j = await YT.ask('music/get_queue', l.v ? { videoIds: [l.v] } : { playlistId: l.list }), got = (j.queueDatas || []).map(d => YT.all(d, 'playlistPanelVideoRenderer')[0]).filter(r => r && r.videoId && !r.unplayableText);
        if (got.length || l.v) return got.map(r => { const pic = YT.pic(r.thumbnail); return YT.make(r.videoId, YT.str(r.title), YT.str(r.longBylineText).split(' • ').slice(0, 2).concat(YT.str(r.lengthText)), pic, /ytimg\.com/.test(pic)); });
        return YT.rows(await YT.ask('browse', { browseId: 'VL' + l.list }));       // playlist thuong cua nguoi dung
    },

    // ---------- Thanh bai cua foobar2000 ----------
    /**
     * Duong dan goc cua foo_youtube ("fy+"): plugin nhan ngay (40 ms cho ca danh sach), ten va do dai co san, KHONG goi mang.
     * Dua link https binh thuong thi plugin mo trang cua tung video: cham, va mo don dap thi YouTube chan tam ca mang ("not a bot").
     */
    url(t) {
        const e = v => encodeURIComponent(v).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, '+'), f = (n, v) => v ? 'fb2k_' + n + '=' + e(v) + '&' : '';
        return 'fy+https://www.youtube.com/watch?' + f('album', t.album) + f('artist', t.artist) + f('title', t.title) + 'v=' + t.id + (t.secs ? '&fb2kx_length=' + t.secs : '');
    },
    /** Tao bai tu ket qua; khong tai gi ve. Tra ve Map ma video -> bai. */
    handles(list) {
        list.forEach(t => YT.pics.set(t.id, t.pic)); while (YT.pics.size > 400) YT.pics.delete(YT.pics.keys().next().value);
        if (!list.length) return Promise.resolve(new Map());
        return new Promise((ok, no) => { const id = fb.AddLocationsAsync(list.map(YT.url)); YT.jobs.set(id, ok); setTimeout(() => { if (YT.jobs.delete(id)) no(new Error('No answer from foo_youtube')); }, 20000); });
    },
    added(id, l) { const ok = YT.jobs.get(id); if (!ok) return; YT.jobs.delete(id); const m = new Map(); for (let i = 0; i < l.Count; i++) m.set(HS.yt.id(l[i]), l[i]); ok(m); },

    // ---------- Bia ----------
    /** Anh cung nguon, canh n px. Video: khung 16:9 khong vien den. */
    size(id, n) { const u = YT.pics.get(id) || ''; return /=w\d+-h\d+/.test(u) ? u.replace(/=w\d+-h\d+.*$/, '=w' + n + '-h' + n + '-l90-rj') : 'https://i.ytimg.com/vi/' + id + '/' + (n > 200 ? 'hq720' : 'mqdefault') + '.jpg'; },
    async thumb(id) {
        const f = COV.DIR + 'tmp-yt-' + id + '-' + (++YT.tick) + '.jpg'; try { await http.DownloadAsync(YT.size(id, 180), f, { Timeout: 15000 }).Result; return await GX.LoadImageAsyncV2(window.ID, f); } catch (e) { return null; } finally { try { utils.RemovePath(f); } catch (e) { } }
    },
    /** Bai duoc nghe hay cat vao playlist: luu bia net vao kho bia, moi khung deu thay va lan sau khong phai tai lai. */
    async keep(l) {
        for (const h of l) {
            const id = HS.yt.id(h), key = HS.artKey(h), e = COV.map[key]; if (!id || (e && (e.f || e.off)) || YT.saving.has(key)) continue; YT.saving.add(key);
            try { await COV.use(key, { full: YT.size(id, 1000) }); } catch (x) { try { await COV.use(key, { full: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg' }); } catch (y) { console.log('HS YouTube cover: ' + y); } } YT.saving.delete(key);
        }
    },

    /** Playlist vua them bai: bai nao vua tim tren YouTube thi giu bia. */
    gather(pl) {
        if (!YT.pics.size || pl >= plman.PlaylistCount || plman.GetPlaylistName(pl) === CT.PL_NAME) return; const l = plman.GetPlaylistItems(pl), out = [];
        for (let i = 0; i < l.Count && out.length < 200; i++) { const h = l[i]; if (HS.yt.is(h) && YT.pics.has(HS.yt.id(h))) out.push(h); } YT.keep(out);
    },

    // ---------- Mo san va phat ----------
    ready(h) { const t = YT.warmed.get(HS.yt.id(h)); return !!t && Date.now() - t < YT.FRESH; },
    warm(h) {
        const id = HS.yt.id(h); if (YT.ready(h)) return Promise.resolve(); if (YT.busy.has(id)) return YT.busy.get(id); const t0 = Date.now();
        const p = new Promise((ok, no) => { const late = setTimeout(() => no(new Error('Timed out')), YT.SLOW); utils.GetWaveformAsync(h, 8, 0, 1).then(ok, no).then(() => clearTimeout(late)); }).then(() => {
            YT.busy.delete(id); YT.warmed.delete(id); YT.warmed.set(id, Date.now()); while (YT.warmed.size > YT.KEEP) YT.warmed.delete(YT.warmed.keys().next().value);
            const ms = Date.now() - t0; if (ms > 1500) window.SetProperty('HS.YouTube cho (ms)', Math.round(YT.guess() * 0.7 + ms * 0.3));
        }, e => { YT.busy.delete(id); e.quick = Date.now() - t0 < 2500; throw e; });
        YT.busy.set(id, p); return p;
    },
    guess() { return Math.min(40000, Math.max(3000, +window.GetProperty('HS.YouTube cho (ms)', 11000) || 11000)); },
    /** Mo bai h roi goi go(); nhac dang phat van chay toi luc do. Bam bai khac thi bai nay thoi. */
    open(h, go) {
        YT.stop(); YT.later = []; const t = YT.ticket, key = HS.artKey(h), title = TF.title.EvalWithMetadb(h); YT.keep([h]);
        if (YT.ready(h)) { go(); return; }
        HS.yt.now = { key, t0: HS.clock(), est: YT.guess() }; YT.spin = setInterval(() => HS.host.emit('ytstep'), YT.STEP); HS.host.emit('ytstep');
        YT.warm(h).then(() => { if (t !== YT.ticket) return; YT.stop(); go(); }, e => { console.log('HS YouTube: ' + title + ': ' + e); if (t !== YT.ticket) return; YT.stop(); YT.fail(title, e.quick, HS.yt.id(h)); });
    },
    /** Bai duoc xep vao hang doi trong luc cho mo: foobar2000 bo ca hang doi khi mot bai khac duoc bam phat, nen phai xep lai. */
    queued(l) { if (HS.yt.now) for (let i = 0; i < l.Count; i++) YT.later.push(l[i]); },
    requeue() { const l = YT.later; YT.later = []; if (l.length) setTimeout(() => { const q = plman.GetPlaybackQueueContents(); l.forEach(h => { if (!q.some(e => e.Handle.Compare(h))) plman.AddItemToPlaybackQueue(h); }); }, 300); },
    /** Bao loi cho dung nguyen nhan. YouTube co the chan tam mot mang goi qua nhieu: khi do chi co cach cho, va thoi mo san bai ke. */
    async fail(title, quick, id) {
        YT.rest = Date.now() + 10 * 60000;
        if (quick) { HS.host.emit('toast', { text: 'YouTube needs yt-dlp. Set it to Managed under Youtube Source, Maintenance', label: 'Open Preferences', act: () => fb.ShowPreferences() }); return; }
        let full = false; try { const r = await http.RequestAsync('https://www.youtube.com/watch?v=' + id, { Timeout: 8000 }).Result; full = r.Status === 429 || /google\.com\/sorry/.test(r.Url); } catch (e) { }
        HS.host.emit('toast', { text: full ? 'YouTube is limiting this connection for now. Try again in a few hours' : 'YouTube did not open “' + title + '”. Try again in a minute' });
    },
    /** Thoi mo bai dang cho. */
    stop() { YT.ticket++; clearInterval(YT.spin); if (HS.yt.now) { HS.yt.now = null; HS.host.emit('ytstep'); } },
    /** Nguoi dung bam Stop, hay toi gio hen tat nhac: bai dang cho mo cung thoi. Hang doi foobar2000 van giu nguyen nen khong phai xep lai. */
    cancel() { YT.stop(); YT.later = []; },
    /** Phat bai i cua playlist pl; bai YouTube chua mo thi mo truoc. */
    playRow(pl, i) {
        const l = plman.GetPlaylistItems(pl), h = i < l.Count ? l[i] : null; if (!HS.yt.has || !HS.yt.is(h)) { YT.stop(); plman.ExecutePlaylistDefaultAction(pl, i); return; }
        const id = plman.GetGUID ? plman.GetGUID(pl) : '';
        YT.open(h, () => {       // trong luc cho, playlist co the da doi cho hay them bot bai
            let p = pl; if (id) for (p = plman.PlaylistCount - 1; p >= 0 && plman.GetGUID(p) !== id; p--); const now = p >= 0 && p < plman.PlaylistCount ? plman.GetPlaylistItems(p) : null, k = !now ? -1 : i < now.Count && now[i].Compare(h) ? i : now.Find(h); if (k >= 0) plman.ExecutePlaylistDefaultAction(p, k);
        });
    },
    /** Bai se phat sau bai nay, neu biet chac. */
    next() {
        const q = plman.GetPlaybackQueueContents(); if (q.length) return q[0].Handle; const o = plman.PlaybackOrder, at = plman.GetPlayingItemLocation(); if (o > 1 || !at || !at.IsValid) return null;
        const l = plman.GetPlaylistItems(at.PlaylistIndex), i = at.PlaylistItemIndex + 1; return i < l.Count ? l[i] : o === 1 && l.Count ? l[0] : null;
    },
    /** Bai dang phat duoc 8 giay thi mo san bai ke: qua nhung bai chi luot qua. */
    ahead(t) {
        YT.at = t; if (!HS.yt.has || t < 8 || HS.yt.now || YT.busy.size || Date.now() < YT.rest) return; const h = YT.next(); if (!HS.yt.is(h) || YT.ready(h)) return;
        const id = HS.yt.id(h); if (YT.tried === id) return; YT.tried = id; const own = HS.ownHandle(h); YT.keep([own]); YT.warm(own).catch(e => { YT.rest = Date.now() + 10 * 60000; console.log('HS YouTube ahead: ' + e); });
    },
    /** Sang bai: nguoi dung chu dong nghe bai khac thi thoi mo; bai cu het tu nhien thi van cho. */
    track() {
        const done = YT.len > 0 && YT.at > YT.len - 7; YT.at = 0; YT.len = fb.PlaybackLength || 0; YT.tried = ''; if (HS.yt.now) { if (!done) YT.stop(); } else if (YT.later.length) YT.requeue();
        clearInterval(YT.beat); YT.beat = setInterval(() => { if (!fb.IsPlaying) { clearInterval(YT.beat); YT.at = 0; YT.len = 0; } else if (!fb.IsPaused) YT.ahead(fb.PlaybackTime); }, 3000);        // on_playback_time khong toi moi khung
    }
};
function on_locations_added(id, l) { YT.added(id, l); }
/** Khung an: nghe tin cua foobar2000. */
class YTWatch extends Component { event(name, a) { if (!HS.yt.has) return; if (name === 'track') YT.track(); else if (name === 'state' && a === 0) YT.cancel(); else if (name === 'playlist_items' && YT.pics.size) { clearTimeout(this.t); this.t = setTimeout(() => YT.gather(a), 800); } } }
if (HS.yt.has && fb.IsPlaying) YT.track();
if (HS.yt.has && typeof COV !== 'undefined') {
    const art = HS.art, file = HS.thumb.file, saved = h => { const e = COV.map[HS.artKey(h)]; return !!(e && e.f); };
    HS.art = (h, id) => !id && HS.yt.is(h) && !saved(h) && YT.pics.has(HS.yt.id(h)) ? YT.thumb(HS.yt.id(h)).then(im => im || art(h, 0)) : art(h, id);
    HS.thumb.file = function (h) { return HS.yt.is(h) && !saved(h) ? Promise.resolve('') : file.call(this, h); };
}
