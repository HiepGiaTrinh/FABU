'use strict';
/**
 * Loi bai hat. ESLyric tim va giu loi, o day chi doc va ve: khung nho o cot phai (LyricsMini) va khung lon o giua (LyricsView).
 * ESLyric chi cho MOT doi tuong script noi vao, nen panel-lyrics.js giu ket noi do va bao cho cac panel khac.
 */
const LY = {
    CLSID: '{9E089429-58B3-4F58-BF47-A765EC0538E6}',
    STAMP: /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?(?:[.-]\d+)?\]/, ID: /^\s*\[([a-z#]+)\s*:([^\]]*)\]\s*$/i,
    INLINE: /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>|<\d{1,3}:[\d.:]*$|\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g,
    CREDIT: /^\s*纯音乐|^\s*(作词|作詞|作曲|编曲|編曲|制作人|製作人|监制|混音|母带|录音|和声|词|詞|曲)\s*[:：]/,
    GONE: '[hs:none]',                                  // file nho rieng mo dau bang dong nay: nguoi dung da xoa loi cua bai
    GAP: 5                                              // khoang nghi dai hon chung nay giay thi hien ba cham
};
/** Doc LRC hoac chu thuong -> { synced, lines: [{ t, s, sub }] }. t: giay (NaN neu khong co moc gio); sub: ban dich cung moc; s rong: doan nhac dao. */
HS.parseLyrics = function (raw) {
    const timed = [], plain = []; let shift = 0;
    String(raw || '').split(/\r\n|\r|\n/).slice(0, 3000).forEach(line => {
        const id = LY.ID.exec(line); if (id && !LY.STAMP.test(line)) { if (id[1].toLowerCase() === 'offset') shift = (parseInt(id[2], 10) || 0) / 1000; return; }
        const at = []; let m;
        while ((m = LY.STAMP.exec(line))) { at.push(+m[1] * 60 + +m[2] + (m[3] ? +m[3] / Math.pow(10, m[3].length) : 0)); line = line.slice(m[0].length); }
        const s = line.replace(LY.INLINE, '').replace(/\s+/g, ' ').trim(); if (LY.CREDIT.test(s)) return;
        at.forEach(t => timed.push({ t, s: /^[.…♪\s]*$/.test(s) ? '' : s, sub: '', n: timed.length }));
        if (!at.length) plain.push(s);
    });
    const words = timed.filter(l => l.s), marks = new Set(words.map(l => l.t)).size;
    if (words.length && (marks > 2 || marks >= words.length)) {
        const out = [];
        timed.map(l => ({ t: Math.max(0, l.t - shift), s: l.s, sub: '', n: l.n })).sort((a, b) => a.t - b.t || a.n - b.n).forEach(l => {
            const p = out[out.length - 1];
            if (p && Math.abs(p.t - l.t) < 0.03) { if (!p.s) p.s = l.s; else if (l.s && l.s !== p.s && !p.sub) p.sub = l.s; } else out.push(l);
        });
        const lines = out.filter((l, i) => l.s || (out[i + 1] && out[i + 1].t - l.t >= LY.GAP));
        if (lines[0].s && lines[0].t >= LY.GAP) lines.unshift({ t: 0, s: '', sub: '' });
        return { synced: true, lines };
    }
    const text = (words.length ? words.map(l => l.s) : plain).filter((s, i, a) => s || (i > 0 && a[i - 1]));
    while (text.length && !text[text.length - 1]) text.pop();
    return { synced: false, lines: text.map(s => ({ t: NaN, s, sub: '' })) };
};

/**
 * Chinh nhip loi cho tung bai, nho trong thu muc cau hinh (khong ghi vao file nhac). off: giay, so duong = loi hien som hon; rate: toc do troi cua loi khong co moc gio.
 * Chi panel giu ket noi ESLyric doc va ghi file.
 */
HS.lyTime = {
    FILE: (fb.ProfilePath || '') + 'hiep-streaming\\lyrics-timing.json', map: null, timer: 0, STEP: 0.2,
    load() { this.map = {}; try { if (utils.FileExists(this.FILE)) this.map = JSON.parse(utils.ReadTextFile(this.FILE, 65001).replace(/^\uFEFF/, '')) || {}; } catch (e) { console.log('HS lyrics timing: ' + e); } },
    flush() { if (!this.timer) return; clearTimeout(this.timer); this.timer = 0; try { utils.WriteTextFile(this.FILE, JSON.stringify(this.map), false); } catch (e) { console.log('HS lyrics timing: ' + e); } },
    /** Lay lai nhip da luu cua bai key. */
    recall(key) { const e = this.map[key] || [0, 1]; this.apply(e[0], e[1], true); },
    apply(off, rate, tell) { const L = HS.lyrics; if (off === L.off && rate === L.rate) return; L.off = off; L.rate = rate; HS.host.emit('lyrtime'); if (tell) window.NotifyOthers('hs_lyrtime', JSON.stringify({ off, rate })); },
    set(off, rate) { off = Math.round(Math.max(-600, Math.min(600, off)) * 100) / 100 || 0; rate = Math.max(0.3, Math.min(3, Math.round(rate * 100) / 100)); this.apply(off, rate, true); this.keep(); },
    /** Bam nut: d = 1 som hon / nhanh hon, -1 tre hon / cham hon, 0 ve nhu cu. */
    step(d) { const L = HS.lyrics, sy = L.data.synced; this.set(sy ? (d ? L.off + d * this.STEP : 0) : L.off, sy ? L.rate : d ? L.rate + d * 0.1 : 1); },
    keep() {
        const L = HS.lyrics; if (!L.owner || !L.key) return;
        delete this.map[L.key]; if (L.off || L.rate !== 1) this.map[L.key] = [L.off, L.rate];
        const k = Object.keys(this.map); if (k.length > 3000) delete this.map[k[0]];
        clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 1500);
    },
    num(v) { const s = v.toFixed(2); return s.slice(-1) === '0' ? s.slice(0, -1) : s; },        // it nhat mot chu so le: 1.5, 1.25
    label() { const L = HS.lyrics; return L.data.synced ? (L.off ? (L.off > 0 ? '+' : '−') + this.num(Math.abs(L.off)) + ' s' : 'Timing') : L.rate !== 1 ? this.num(L.rate) + '×' : 'Speed'; },
    /** So nguoi dung go: 1.5  -0,8  +2s. De trong = ve nhu cu. Tra ve false neu khong phai so. */
    enter(s) {
        const L = HS.lyrics, sy = L.data.synced, t = String(s).trim().replace(',', '.').replace('−', '-').replace(/\s*[sx×]$/i, ''), v = t ? Number(t) : sy ? 0 : 1;
        if (!isFinite(v) || (!sy && v <= 0)) return false; this.set(sy ? v : L.off, sy ? L.rate : v); return true;
    },
    /** Hop nhap so, dung o khung loi nho. */
    prompt() {
        const L = HS.lyrics, sy = L.data.synced; let s; try { s = utils.InputBox(window.ID, sy ? 'Seconds. Positive: lyrics sooner. Negative: later.' : 'Scroll speed, 1 is normal (0.3 to 3)', sy ? 'Lyrics timing' : 'Scroll speed', this.num(sy ? L.off : L.rate), true); } catch (e) { return; }
        this.enter(s);
    },
    menu(type) {
        const L = HS.lyrics, sy = L.data.synced; if (!L.data.lines.length) return [];
        return [{ t: sy ? 'Lyrics timing' : 'Scroll speed', hint: (sy ? L.off : L.rate !== 1) ? this.label() : '', sub: [{ t: sy ? 'Lyrics sooner' : 'Faster', f: () => this.step(1) }, { t: sy ? 'Lyrics later' : 'Slower', f: () => this.step(-1) }, { t: sy ? 'Enter seconds...' : 'Enter speed...', f: type || (() => this.prompt()) }, { t: 'Reset', off: sy ? !L.off : L.rate === 1, f: () => this.step(0) }] }, '-'];
    }
};
/** Loi cua bai dang phat, giong nhau o moi panel. state: 'wait' dang tim, 'ok', 'off' chua noi duoc voi ESLyric. */
HS.lyrics = { state: 'wait', raw: '', data: HS.parseLyrics(''), es: null, seen: false, off: 0, rate: 1 };
HS.setLyrics = function (state, raw) { const L = HS.lyrics; L.state = state; L.raw = raw; L.data = HS.parseLyrics(raw); HS.host.emit('lyrics'); };
/** Tin tu panel khac. */
HS.lyricsNote = function (name, info) {
    const L = HS.lyrics;
    if (name === 'hs_lyrics') { const o = JSON.parse(info); L.off = o.off || 0; L.rate = o.rate || 1; HS.setLyrics(o.state, o.raw); }
    else if (name === 'hs_lyrtime') { const o = JSON.parse(info); HS.lyTime.apply(o.off, o.rate); HS.lyTime.keep(); } else if (name === 'hs_lyrdo') { if (L.owner) { const o = JSON.parse(info); HS.lyricsDo(o.op, o.raw); } } else if (name === 'hs_lyrpick') L.picking = true; else if (name === 'hs_lyrfind') HS.host.emit('lyrfind'); else if (name === 'hs_lyrforget') { if (L.owner) { HS.lyOwn.forget(L.key); L.picking = L.bare = false; L.raw = ''; L.data = HS.parseLyrics(''); } } else if (name === 'hs_lyrask') { if (L.owner) HS.sendLyrics(); } else if (name === 'hs_lyrbig') HS.host.emit('lyrbig', !!info); else HS.host.emit('lyrview');
};
HS.sendLyrics = function () { window.NotifyOthers('hs_lyrics', JSON.stringify({ state: HS.lyrics.state, raw: HS.lyrics.raw, off: HS.lyrics.off, rate: HS.lyrics.rate })); };
HS.lyricsCmd = function (n) { try { fb.RunMainMenuCommand('View/ESLyric/' + n); } catch (e) { console.log('HS lyrics: ' + e); } };
HS.putLyrics = function (state, raw) { HS.setLyrics(state, raw); HS.sendLyrics(); };
HS.lyricsKey = function () { const h = fb.IsPlaying ? fb.GetNowPlaying() : null; return h ? h.RawPath + '|' + h.SubSong : ''; };
/** Sang bai khac hoac dung han: bo loi cu, tru khi loi vua toi (la loi cua bai moi). */
HS.lyricsTrack = function () {
    const L = HS.lyrics, key = HS.lyricsKey(); if (!L.owner || key === L.key) return;
    const fresh = !!L.came && Date.now() - (L.at || 0) <= 250, came = L.came; L.came = '';
    L.key = key; L.picking = false; L.bare = false; HS.lyTime.recall(key);
    const own = HS.lyOwn.read(key); if (own) { HS.putLyrics('ok', own); return; }
    if (fresh) { if (L.raw !== came || L.state !== 'ok') HS.putLyrics('ok', came); HS.lyricsBare(); } else { if (L.raw || L.state !== 'wait') HS.putLyrics('wait', ''); if (key) HS.lyricsLate(key); }
};
/**
 * Loi nho rieng cho tung bai. ESLyric luon lay file .lrc co san truoc, ke ca file khong co cau hat nao, va khong giu ket qua nguoi dung chon trong cua so tim.
 * Nen: loi chon tay duoc chep vao thu muc cau hinh va dung cho lan sau; gap file rong thi tu tim tren LRCLIB. File cua nguoi dung khong bi dung toi.
 */
HS.lyOwn = {
    DIR: (fb.ProfilePath || '') + 'hiep-streaming\\lyrics\\', asked: new Set(),
    file(key) { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; } return this.DIR + (a >>> 0).toString(16) + (b >>> 0).toString(16) + '.lrc'; },
    text(key) { if (!key) return ''; try { const f = this.file(key); return utils.FileExists(f) ? utils.ReadTextFile(f, 65001).replace(/^\uFEFF/, '') : ''; } catch (e) { return ''; } },
    /** Loi nho rieng; LY.GONE neu nguoi dung da xoa. */
    read(key) { const s = this.text(key); return s.lastIndexOf(LY.GONE, 0) === 0 ? LY.GONE : s; },
    /** Xoa loi cua mot bai: ghi dau da xoa, kem loi cu de con lay lai duoc. File loi va file nhac cua nguoi dung khong bi dung toi. */
    hide(key, raw) { this.save(key, LY.GONE + '\n' + raw); },
    /** Loi truoc khi xoa. */
    hidden(key) { const s = this.text(key); return s.lastIndexOf(LY.GONE, 0) === 0 ? s.slice(LY.GONE.length + 1) : ''; },
    save(key, raw) { if (!key) return; try { utils.CreateFolder(this.DIR); utils.WriteTextFile(this.file(key), raw, false); } catch (e) { console.log('HS lyrics own: ' + e); } },
    forget(key) { try { if (key && this.read(key)) utils.WriteTextFile(this.file(key), '', false); } catch (e) { console.log('HS lyrics own: ' + e); } this.asked.delete(key); },
    /** Thu muc lyrics cua ESLyric hay co ca .lrc rong lan .txt day du cua cung mot bai: lay file co cau hat. Chi doc. */
    local(h) {
        const n = (TF.artist.EvalWithMetadb(h) + ' - ' + TF.title.EvalWithMetadb(h)).replace(/[\\:*?"<>|]/g, '_'), names = [n.replace(/\//g, '_')]; if (n.indexOf('/') >= 0) names.push(n.replace(/\//g, '\\'));
        for (const b of names) for (const e of ['.lrc', '.txt']) { try { const f = (fb.ProfilePath || '') + 'lyrics\\' + b + e; if (utils.FileExists(f)) { const s = utils.ReadTextFile(f, 0).replace(/^\uFEFF/, ''); if (HS.parseLyrics(s).lines.length) return s; } } catch (x) { console.log('HS lyrics local: ' + x); } }
        return '';
    },
    fold(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); },
    /** Chon ban khop ten bai va ca si; uu tien loi co moc gio va do dai gan bai dang nghe (lech qua 4 giay thi moc gio khong dung duoc). */
    best(list, title, artist, len) {
        const t = this.fold(title), a = this.fold(artist); let out = '', top = 0;
        (Array.isArray(list) ? list : []).forEach(q => {
            const qa = this.fold(q.artistName); if (this.fold(q.trackName) !== t || !(a && qa) || !(qa.indexOf(a) >= 0 || a.indexOf(qa) >= 0)) return;
            const near = len > 0 && Math.abs(q.duration - len) <= 4, raw = near && q.syncedLyrics ? q.syncedLyrics : q.plainLyrics, n = !raw ? 0 : near && q.syncedLyrics ? 3 : near ? 2 : 1;
            if (n > top) { top = n; out = raw; }
        });
        return out;
    },
    /** Bo phan trong ngoac, "feat. ...", "- Live / Remastered ...": "Ten bai (Live 2021) [Remix]" -> "Ten bai". */
    plain(t) { return String(t).replace(/\s*[(\[{][^)\]}]*[)\]}]/g, ' ').replace(/\s+(feat|ft)\.?\s.*$/i, '').replace(/\s+[-–]\s+.*\b(live|remaster(ed)?|version|remix|edit|acoustic|demo|mono|stereo)\b.*$/i, '').replace(/\s+/g, ' ').trim() || String(t); },
    /**
     * Cung ten bai nhung ca si khac: loi thuong giong nhau, moc gio thi khong, nen chi lay loi khong moc gio.
     * De khoi nham bai trung ten: phai co it nhat hai ban thu cua hai ca si co cau mo dau giong nhau, va khong co bai khac nao nhieu ban hon.
     */
    cover(list, title) {
        const t = this.fold(title), g = new Map(); if (t.length < 4) return '';
        (Array.isArray(list) ? list : []).forEach(q => {
            if (this.fold(this.plain(q.trackName || '')) !== t || !q.plainLyrics) return; const k = this.fold(q.plainLyrics).slice(0, 24); if (k.length < 12) return;
            const e = g.get(k) || { who: new Set(), raw: '' }; e.who.add(this.fold(q.artistName)); if (q.plainLyrics.length > e.raw.length) e.raw = q.plainLyrics; g.set(k, e);
        });
        const top = Array.from(g.values()).sort((a, b) => b.who.size - a.who.size); return top.length && top[0].who.size > 1 && (!top[1] || top[0].who.size > top[1].who.size) ? top[0].raw : '';
    },
    async ask(url) { const r = await http.RequestAsync(url, { Timeout: 12000, Headers: {} }).Result; if (r.Status === 404) return null; if (r.Status !== 200) throw new Error('HTTP ' + r.Status); return JSON.parse(r.Body); },
    /** Tim lan luot, dung ngay khi co: LRCLIB dung ten va ca si, ten khong dau, ten rut gon voi tung ca si, lyrics.ovh, cuoi cung la cung bai do ca si khac hat. */
    async find(title, artist, len) {
        const e = encodeURIComponent, base = 'https://lrclib.net/api/search?', f = this.fold(title), short = this.plain(title), who = artist.split(/\s*(?:[;,&\/]|\bfeat\.?|\bft\.?)\s*/i).filter(a => a), first = who[0] || artist, tries = [[title, artist, title, artist]]; let failed = null, good = 0;
        if (f !== title.toLowerCase()) tries.push([f, this.fold(artist), title, artist]);
        if (short !== title || first !== artist) tries.push([short, first, short, first]);
        const step = async run => { try { const s = await run(); good++; return s || ''; } catch (x) { failed = x; return ''; } };
        for (const q of tries) { const s = await step(async () => this.best(await this.ask(base + 'track_name=' + e(q[0]) + '&artist_name=' + e(q[1])), q[2], q[3], len)); if (s) return s; }
        const s = (await step(async () => { const j = await this.ask('https://api.lyrics.ovh/v1/' + e(first) + '/' + e(short)); return j && HS.parseLyrics(j.lyrics).lines.length > 3 ? String(j.lyrics) : ''; }))
            || (await step(async () => this.cover(await this.ask(base + 'track_name=' + e(short)), short)));
        if (!s && !good && failed) throw failed; return s;
    }
};
/** ESLyric im lang qua 6 giay: coi nhu khong co loi de tu tim, khong treo o "Looking". */
HS.lyricsLate = function (key) { clearTimeout(HS.lyrics.lateT); HS.lyrics.lateT = setTimeout(() => { const L = HS.lyrics; if (L.key === key && L.state === 'wait' && !HS.lyOwn.asked.has(key)) { HS.putLyrics('ok', ''); HS.lyricsBare(); } }, 6000); };
/** Loi vua nhan khong co cau hat nao: tu tim, moi bai mot lan. */
HS.lyricsBare = function () {
    const L = HS.lyrics, h = fb.IsPlaying ? fb.GetNowPlaying() : null, key = L.key; if (!L.owner || !h || !key || key !== HS.lyricsKey() || L.state !== 'ok' || L.data.lines.length) return;
    L.bare = true; const near = HS.lyOwn.local(h); if (near) { HS.putLyrics('ok', near); return; }
    if (HS.lyOwn.asked.has(key) || typeof http === 'undefined') return;
    const title = TF.title.EvalWithMetadb(h).replace(/^\s*\[[^\]]*\]\s*/, ''), artist = TF.artist.EvalWithMetadb(h); if (!title || !artist || /instrumental|纯音乐/i.test(title + L.raw)) return;
    HS.lyOwn.asked.add(key); HS.putLyrics('wait', '');
    const end = raw => { if (HS.lyrics.key !== key || L.data.lines.length || L.raw === LY.GONE) return; if (raw && HS.parseLyrics(raw).lines.length) { HS.lyOwn.save(key, raw); HS.putLyrics('ok', raw); } else HS.putLyrics('ok', ''); };
    HS.lyOwn.find(title, artist, fb.PlaybackLength).then(end, e => { console.log('HS lyrics find: ' + e); HS.lyOwn.asked.delete(key); end(''); });
};
/** ESLyric vua dua loi. Co the toi vai ms truoc on_playback_new_track, khi foobar con bao bai cu: giu trong came de lyricsTrack dung, va cho mot nhip roi moi luu. */
HS.lyricsGot = function (raw) {
    const L = HS.lyrics, key = HS.lyricsKey(), same = key === L.key, some = HS.parseLyrics(raw).lines.length > 0; L.came = raw;
    if (same && !L.picking && HS.lyOwn.read(key)) return;                      // da co ban nguoi dung chon
    if (same && !some && !L.picking && (L.data.lines.length || L.state === 'wait' && HS.lyOwn.asked.has(key))) return;     // file rong toi muon, dang co hoac dang tim loi khac
    if (same && some && (L.picking || L.bare)) setTimeout(() => { if (HS.lyrics.key === key && HS.lyrics.raw === raw) HS.lyOwn.save(key, raw); }, 400);
    HS.putLyrics('ok', raw); if (same) HS.lyricsBare();
};
/** Mo cua so tim loi o khung giua (lyrfind.js). */
HS.lyricsPick = function () { if (!fb.IsPlaying) return; HS.host.emit('lyrfind'); window.NotifyOthers('hs_lyrfind', ''); };
/** Mo cua so tim cua ESLyric: loi chon tu do se duoc nho cho bai nay. */
HS.lyricsOther = function () { if (HS.lyrics.owner) HS.lyrics.picking = true; else window.NotifyOthers('hs_lyrpick', ''); HS.lyricsCmd('Search...'); };
HS.lyricsReload = function () { if (HS.lyrics.owner) { const L = HS.lyrics; HS.lyOwn.forget(L.key); L.picking = L.bare = false; L.raw = ''; L.data = HS.parseLyrics(''); } else window.NotifyOthers('hs_lyrforget', ''); HS.lyricsCmd('Reload lyric'); };
/** Viec phai do panel giu ket noi ESLyric lam (no moi biet dang o bai nao). op: 'hide' xoa loi, 'back' lay lai loi vua xoa, 'paste' dung loi raw. */
HS.lyricsDo = function (op, raw) {
    const L = HS.lyrics; if (!L.owner) { window.NotifyOthers('hs_lyrdo', JSON.stringify({ op, raw: raw || '' })); return; }
    const key = L.key; if (!key) return; L.picking = false;
    if (op === 'hide') { if (!L.data.lines.length) return; HS.lyOwn.hide(key, L.raw); HS.putLyrics('ok', LY.GONE); HS.say('Lyrics deleted for this track'); }
    else if (op === 'back') { const old = HS.lyOwn.hidden(key); if (!old) { HS.lyricsReload(); return; } HS.lyOwn.save(key, old); HS.putLyrics('ok', old); }
    else if (op === 'paste') { HS.lyOwn.save(key, raw); HS.putLyrics('ok', raw); HS.say('Lyrics saved for this track'); }
};
/** Google khong cho ung dung doc ket qua, nen mo trinh duyet; nguoi dung chep loi roi bam Paste lyrics. */
HS.lyricsGoogle = function () {
    const h = fb.IsPlaying ? fb.GetNowPlaying() : null; if (!h) return;
    utils.Run('https://www.google.com/search?q=' + encodeURIComponent([HS.lyOwn.plain(TF.title.EvalWithMetadb(h).replace(/^\s*\[[^\]]*\]\s*/, '')), TF.artist.EvalWithMetadb(h), 'lyrics'].filter(s => s).join(' ')));
    HS.say('Copy the lyrics in your browser, then press Paste lyrics here');
};
/** Loi dang nam trong clipboard, '' neu khong giong loi bai hat. */
HS.lyricsClip = function () { let s = ''; try { s = String(utils.GetClipboardText() || '').replace(/\u0000/g, '').trim(); } catch (e) { } return s.length > 30000 || HS.parseLyrics(s).lines.filter(l => l.s).length < 2 ? '' : s; };
HS.lyricsPaste = function () {
    const s = HS.lyricsClip();
    if (!s) { HS.say('Copy the lyrics text first, then press Paste lyrics'); return; }
    HS.lyricsDo('paste', s);
};
/** Noi voi ESLyric. Panel vua nap lai thi doi tuong cu co the chua duoc don, nen thu lai vai lan. */
HS.connectLyrics = function (tries) {
    const L = HS.lyrics, put = HS.putLyrics; L.owner = true; if (L.key === undefined) { HS.lyTime.load(); L.key = HS.lyricsKey(); HS.lyTime.recall(L.key); }
    try {
        L.es = new ActiveXObject(LY.CLSID);
        // Loi toi ngay truoc on_playback_new_track. Vai giay sau ESLyric con co the gui null du da gui loi, nen null khong xoa loi: lyricsTrack lo viec do.
        L.es.SetPlayingLyricChangedCallback(l => { try { L.seen = true; if (l) { L.at = Date.now(); HS.lyricsGot(String(l.lyricText || '')); } else if (L.state === 'off') put('wait', ''); } catch (e) { console.log('HS lyrics: ' + e); } });
        const own = HS.lyOwn.read(L.key); if (own) put('ok', own); else if (L.key) HS.lyricsLate(L.key);
        if (fb.IsPlaying) setTimeout(() => { if (!L.seen) HS.lyricsCmd('Reload lyric'); }, 800);
    } catch (e) {
        L.es = null; if (tries > 0) { setTimeout(() => HS.connectLyrics(tries - 1), 1500); return; }
        console.log('HS lyrics: ' + e); put('off', '');
    }
};
HS.lyricsMenu = function (extra) {
    const L = HS.lyrics;
    return (extra || []).concat([{ t: 'Search lyrics', off: !fb.IsPlaying, f: () => HS.lyricsPick() }, { t: 'Reload lyrics', off: !fb.IsPlaying, f: () => HS.lyricsReload() },
        { t: 'Search on Google', off: !fb.IsPlaying, f: () => HS.lyricsGoogle() }, { t: 'Paste lyrics', off: !fb.IsPlaying, f: () => HS.lyricsPaste() },
        L.raw === LY.GONE ? { t: 'Bring lyrics back', f: () => HS.lyricsDo('back') } : { t: 'Delete lyrics', off: !fb.IsPlaying || !L.data.lines.length, f: () => HS.lyricsDo('hide') }, '-',
        { t: 'Show desktop lyrics', f: () => HS.lyricsCmd('Desktop Lyric/Show') }]);
};

/** Nen cua the loi / Up next tai do cao y (the bat dau o top, cao h): toi o tren, am dan xuong duoi. */
HS.lyGround = function (y, top, h) { return HS.bg.on ? T.base : mix(T.base, T.wash, 0.62 * Math.max(0, Math.min(1, (y - top) / Math.max(1, h)))); };
/** Nut noi tren nen ground: nen dac sang hon mot chut, vien kinh nhe; on: dang ro. */
HS.knob = function (gr, x, y, w, h, ground, on) {
    roundRect(gr, x, y, w, h, h >> 1, on ? T.text : mix(ground, RGB(255, 255, 255), 0.1)); if (!on) HS.rim(gr, x, y, w, h, (h >> 1) - 1, 0.7);
};
/** Cac nut khi bai khong co loi: [ma, chu, chu ngan]. */
HS.lyricsAsks = function () { return [HS.lyrics.raw === LY.GONE ? ['back', 'Bring back', 'Restore'] : ['find', 'Search lyrics', 'Search'], ['google', 'Google', 'Google'], ['paste', 'Paste lyrics', 'Paste']]; };
HS.lyricsAskTip = function (b) { return b === 'google' ? 'Search in your browser' : b === 'paste' ? 'Use the lyrics you copied' : b === 'find' ? 'Search LRCLIB and other sites' : b === 'back' ? 'Bring the deleted lyrics back' : ''; };
/** Bam mot nut do; true neu dung la nut do. */
HS.lyricsAsk = function (b) { if (b === 'find') HS.lyricsPick(); else if (b === 'google') HS.lyricsGoogle(); else if (b === 'paste') HS.lyricsPaste(); else if (b === 'back') HS.lyricsDo('back'); else return false; return true; };

/** Phan chung: ngat dong, bam theo nhip, cuon, ve. Lop con cho biet vung ve (area), co chu va canh le. */
class LyricsBase extends Component {
    constructor() {
        super(); this.scroll = new Scroller(this); this.scroll.stiff = 9; this.rows = []; this.cur = -1; this.prev = -1; this.mixK = 1;
        this.next = 0; this.free = 0; this.back = 0; this.hot = -1; this.late = false; this.lateTimer = 0; this.pill = null; this.zones = {}; this.hotBtn = ''; this.hold = 0; this.edit = null; this.sizer = null; this.ask = []; const z = +window.GetProperty('HS.Lyrics size (%)', 100); this.size = z >= 60 && z <= 220 ? z : 100; this.mGr = GX.CreateImage(1, 1).GetGraphics();
    }
    get live() { return this.w > 0 && this.h > 0; }
    // ---------- Nut nhip [ - nhip + ], dung chung cho khung nho va khung lon ----------
    setPill(x, y, d, tw) { this.pill = { x, y, w: tw + 2 * d, h: d }; Object.assign(this.zones, { less: { x, y, w: d, h: d }, reset: { x: x + d, y, w: tw, h: d }, more: { x: x + d + tw, y, w: d, h: d } }); }
    // Co chu cua rieng khung nay, nho lai cho lan sau
    /** Co chu / chieu cao da nhan theo lua chon cua nguoi dung. */
    pt(n) { return Math.round(n * this.size / 50) / 2; }
    len(n) { return S(n * this.size / 100); }
    /** d = 1 to hon, -1 nho hon, 0 ve nhu cu. */
    resize(d) {
        const v = d ? Math.max(60, Math.min(220, this.size + 10 * d)) : 100; if (v === this.size) return; this.size = v; window.SetProperty('HS.Lyrics size (%)', v);
        this.free = 0; this.moved = false; this.flow(); this.sync(); this.follow(true); this.repaint();
    }
    setSizer(x, y, d) { this.sizer = { x, y, w: 2 * d, h: d }; Object.assign(this.zones, { small: { x, y, w: d, h: d }, big: { x: x + d, y, w: d, h: d } }); }
    paintSizer(gr) {
        const p = this.sizer, z = this.zones; if (!p || !this.rows.length) return; HS.knob(gr, p.x, p.y, p.w, p.h, this.ground(p.y));
        [['small', 11], ['big', 16]].forEach(q => { const c = z[q[0]], on = this.hotBtn === q[0]; if (on) this.dot(gr, c); text(gr, 'A', F(q[1], 'strong'), on ? T.rail : T.text, c.x, c.y, c.w, c.h, DT.C); });
    }
    sizeMenu() { return { t: 'Lyrics text size', hint: this.size !== 100 ? this.size + '%' : '', sub: [{ t: 'Larger', hint: 'Ctrl+wheel', off: this.size >= 220, f: () => this.resize(1) }, { t: 'Smaller', off: this.size <= 60, f: () => this.resize(-1) }, { t: 'Reset', off: this.size === 100, f: () => this.resize(0) }] }; }
    /** Cham sang lot trong nut dang ro. */
    dot(gr, c) { const e = S(3); circle(gr, c.x + e, c.y + e, c.w - 2 * e, T.text); }
    /** quiet: khong ro chuot thi chi con chu va dau, khong nen. */
    paintPill(gr, quiet) {
        const p = this.pill, z = this.zones; if (!p || !this.rows.length) return; const ink = mix(this.ground(p.y), T.text, quiet ? 0.6 : 0.86), px = p.h >= S(38) ? 13 : 11;
        if (!quiet) HS.knob(gr, p.x, p.y, p.w, p.h, this.ground(p.y));
        [['less', ICON.minus], ['more', ICON.add]].forEach(q => { const c = z[q[0]], on = this.hotBtn === q[0]; if (on) this.dot(gr, c); icon(gr, q[1], px, on ? T.rail : quiet ? ink : T.text, c.x, c.y, c.w, c.h); });
        if (this.edit) { this.paintEdit(gr, z.reset); return; }
        text(gr, HS.lyTime.label(), TYPE.smallBold(), this.hotBtn === 'reset' ? T.text : ink, z.reset.x, p.y, z.reset.w, p.h, DT.C);
    }
    pillTip(b) {
        const sy = HS.lyrics.data.synced; if (b === 'small' || b === 'big') return b === 'big' ? 'Larger text' : 'Smaller text';
        return b === 'less' ? (sy ? 'Lyrics are ahead: show them later' : 'Scroll slower') : b === 'more' ? (sy ? 'Lyrics are behind: show them sooner' : 'Scroll faster') : b === 'reset' && !this.edit ? (sy ? 'Type seconds (leave empty to reset)' : 'Type a speed (leave empty to reset)') : '';
    }
    /** Khong co loi: chi cach tim tiep, ngay duoi dong chu. */
    paintNone(gr, s) {
        const a = this.area, f = TYPE.smallBold(), h = S(34), gap = S(8), big = this.style().note === TYPE.section(), th = big ? S(30) : S(22);
        const L = HS.lyricsAsks().map(q => ({ id: q[0], s: q[1], w: Math.min(a.w, Math.ceil(gr.CalcTextWidth(q[1], f)) + S(28)) })), rows = [[]]; let w = 0;
        L.forEach(b => { if (w && w + gap + b.w > a.w) { rows.push([]); w = 0; } rows[rows.length - 1].push(b); w += (w ? gap : 0) + b.w; });
        const all = th + S(12) + rows.length * (h + gap) - gap; let y = a.y + Math.max(0, Math.round((a.h - all) / 2)); text(gr, s, this.style().note, T.sub, a.x, y, a.w, th, DT.C); y += th + S(12); this.ask = [];
        rows.forEach(r => {
            let x = a.x + Math.round((a.w - r.reduce((n, b) => n + b.w + gap, -gap)) / 2);
            r.forEach(b => { const on = this.hotBtn === b.id; HS.knob(gr, x, y, b.w, h, this.ground(y), on); text(gr, b.s, f, on ? T.rail : T.text, x, y, b.w, h, DT.C); this.ask.push({ id: b.id, x, y, w: b.w, h }); x += b.w + gap; }); y += h + gap;
        });
    }
    zoneAt(x, y) { const q = !this.rows.length && this.ask.find(b => inBox(b, x, y)); if (q) return q.id; return Object.keys(this.zones).find(k => (k === 'x' || this.rows.length) && inBox(this.zones[k], x, y)) || ''; }
    release() { clearTimeout(this.hold); this.hold = 0; }
    /** Giu nut thi lap lai. */
    nudge(b, first) { if (b === 'small' || b === 'big') this.resize(b === 'big' ? 1 : -1); else HS.lyTime.step(b === 'more' ? 1 : -1); this.hold = setTimeout(() => this.nudge(b), first ? 450 : 110); }
    /** Nut nay bam giu thi lap lai. */
    repeats(b) { return b === 'less' || b === 'more' || b === 'small' || b === 'big'; }
    /** Nha chuot tren o giua: mo o go so, hoac dat con tro neu dang go. */
    tapPill() { if (this.edit) { this.edit.all = false; this.repaint(); } else this.startEdit(); }
    /** Phim trong luc go so; true neu da nhan. */
    editKey(vk) {
        const e = this.edit; if (!e) return false;
        if (vk === 0x1B) this.stopEdit(false); else if (vk === 13) this.stopEdit(true); else if (vk === 0x2E && e.all) { e.s = ''; e.all = false; this.repaint(); }
        return true;
    }
    // Go so vao giua nut nhip
    get typing() { return !!this.edit; }
    startEdit() { if (this.edit || !this.pill || !this.rows.length) return; const L = HS.lyrics, sy = L.data.synced; this.edit = { s: HS.lyTime.num(sy ? L.off : L.rate), all: true }; HS.tip(''); this.repaint(); }
    /** ok: nhan so vua go. */
    stopEdit(ok) { const e = this.edit; if (!e) return; this.edit = null; if (ok) HS.lyTime.enter(e.s); this.repaint(); }
    paintEdit(gr, b) {
        const e = this.edit, f = TYPE.smallBold(), t = S(2), h = b.h - S(8), y = b.y + S(4), r = Math.floor(h / 2), w = Math.min(b.w - S(8), Math.ceil(gr.CalcTextWidth(e.s, f))), x = b.x + Math.round((b.w - w) / 2);
        roundRect(gr, b.x, y, b.w, h, r, T.accent); roundRect(gr, b.x + t, y + t, b.w - 2 * t, h - 2 * t, r - t, T.rail);
        if (e.all && w) gr.FillSolidRect(x - S(2), y + S(7), w + S(4), h - S(14), withAlpha(T.accent, 110));
        if (e.s) text(gr, e.s, f, T.text, b.x, b.y, b.w, b.h, DT.C);
        if (!e.all) gr.FillSolidRect(x + w + S(1), y + S(7), Math.max(1, S(1)), h - S(14), T.text);
    }
    char(code) {
        const e = this.edit; if (!e) return; let s = e.all ? '' : e.s;
        if (code === 8) s = s.slice(0, -1); else if (code === 127) s = '';
        else if (code === 22) { try { s += String(utils.GetClipboardText() || '').trim(); } catch (x) { } }
        else { const c = String.fromCharCode(code); if (!/[0-9.,+\-]/.test(c)) return; s += c; }
        if (!/^[+\-]?\d{0,3}(?:[.,]\d{0,2})?$/.test(s)) return; e.s = s; e.all = false; this.repaint();
    }
    focus(on) { if (!on) this.stopEdit(true); }
    /** Ngat dong theo be ngang; chi lam khi loi hoac co khung doi. */
    flow() {
        this.rows = []; const a = this.area, d = HS.lyrics.data; if (!this.live || !a) return;
        const st = this.style(), f = st.font, sf = st.sub, w = a.w, lead = Math.round(a.h * st.anchor); let y = lead;
        const wrap = (s, font) => { const r = this.mGr.EstimateLineWrap(s, font, w), out = []; for (let i = 0; i < r.length; i += 2) if (String(r[i]).trim()) out.push(String(r[i]).trim()); return out.length ? out : [s]; };
        d.lines.forEach(l => {
            const p = l.s ? wrap(l.s, f) : [], q = l.sub ? wrap(l.sub, sf) : [], h = l.s ? p.length * st.row + q.length * st.subRow : d.synced ? st.row : Math.round(st.row * 0.6);
            this.rows.push({ y, h, p, q }); y += h + st.gap;
        });
        this.scroll.set(this.rows.length ? y - st.gap + a.h - lead : 0, a.h, { x: this.x + this.w - S(12), y: a.y, w: S(12), h: a.h });
        const top = this.rows.length ? Math.max(0, y - st.gap - lead) : 0; this.span = top;
        this.follow(true);
    }
    find() {
        const L = HS.lyrics.data, t = fb.IsPlaying ? fb.PlaybackTime + 0.12 + HS.lyrics.off : -1; if (!L.synced || t < 0) return -1;
        let lo = 0, hi = L.lines.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L.lines[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
        return r;
    }
    /** Cap nhat dong dang hat va hen gio dung vao luc dong ke tiep bat dau, khong hoi lien tuc. */
    sync() {
        clearTimeout(this.next); this.next = 0; if (!this.live) return;
        const L = HS.lyrics.data, i = this.find();
        if (i !== this.cur) {
            this.prev = this.cur; this.cur = i; this.mixK = 0;
            HS.animate(this.fadeKey || (this.fadeKey = {}), dt => { this.mixK = Math.min(1, this.mixK + dt / 0.28); this.repaint(); return this.mixK < 1; });
            this.follow(); this.repaint();
        } else if (!L.synced) this.follow();
        const n = L.synced && fb.IsPlaying && !fb.IsPaused ? L.lines[i + 1] : null;
        if (n) this.next = setTimeout(() => this.sync(), Math.max(15, Math.min(60000, (n.t - fb.PlaybackTime - 0.12 - HS.lyrics.off) * 1000 + 4)));
    }
    /** Dua dong dang hat ve cho neo. Loi khong co moc gio thi troi theo tien do bai. */
    follow(instant) {
        if (!this.area || !this.rows.length || (Date.now() < this.free && !instant)) return;
        const L = HS.lyrics.data, len = fb.PlaybackLength;
        if (!L.synced) { if (!this.moved) this.scroll.to(fb.IsPlaying && len > 0 ? this.span * Math.min(1, Math.max(0, (fb.PlaybackTime / len - 0.03) / 0.9 * HS.lyrics.rate)) : 0, instant); return; }
        const r = this.rows[Math.max(0, this.cur)]; this.scroll.to(r.y + r.h / 2 - Math.round(this.area.h * this.style().anchor), instant);
    }
    paintLines(gr) {
        const a = this.area, L = HS.lyrics, d = L.data, st = this.style();
        this.ask = [];
        if (!this.rows.length) {
            const s = !fb.IsPlaying ? 'Play a track to see its lyrics' : L.state === 'off' ? 'Turn on pref.script.expose in ESLyric, Advanced' : L.state === 'wait' && !this.late ? 'Looking for lyrics…' : L.raw === LY.GONE ? 'You deleted the lyrics for this track' : 'No lyrics for this track yet';
            if (fb.IsPlaying && L.state !== 'off' && (L.state !== 'wait' || this.late)) { this.paintNone(gr, s); return; }
            text(gr, s, st.note, T.sub, a.x, a.y, a.w, a.h, DT.C); return;
        }
        const off = this.scroll.offset, edge = Math.min(st.edge, Math.round(a.h / 3)), e = 1 - Math.pow(1 - this.mixK, 3);
        const put = (s, font, y, h, k) => {
            const m = y + h / 2 - a.y, near = Math.max(0, Math.min(1, Math.min(m, a.h - m) / edge)), v = k * near; if (v < 0.03) return;
            text(gr, s, font, mix(this.ground(y + h / 2), T.text, v), a.x, y, a.w, h, st.align);
        };
        for (let i = 0; i < this.rows.length; i++) {
            const r = this.rows[i]; let y = a.y + r.y - off; if (y + r.h < a.y) continue; if (y > a.y + a.h) break;
            const lit = i === this.cur ? e : i === this.prev ? 1 - e : 0, k = d.synced ? Math.max(st.dim + (1 - st.dim) * lit, i === this.hot ? 0.78 : 0) : 0.86;
            if (!r.p.length) { if (d.synced && lit > 0) put('•  •  •', st.font, y, r.h, lit * 0.8); continue; }
            r.p.forEach(s => { put(s, st.font, y, st.row, k); y += st.row; });
            r.q.forEach(s => { put(s, st.sub, y, st.subRow, k * 0.8); y += st.subRow; });
        }
    }
    wheel(step) {
        if (!this.rows.length) return; if (utils.IsKeyPressed(0x11)) { this.resize(step > 0 ? 1 : -1); return; } const st = this.style();
        this.panned(); this.scroll.by(-step * (st.row + st.gap) * 2);
    }
    /** Nguoi dung vua tu cuon: 4 giay sau moi chay theo bai tiep. */
    panned() {
        this.free = Date.now() + 4000; this.moved = true;
        clearTimeout(this.back); this.back = setTimeout(() => { this.free = 0; if (HS.lyrics.data.synced) this.follow(); }, 4050);
    }
    /** Dang tim loi: qua 8 giay ma chua co thi noi la khong co. */
    wait() { this.late = false; clearTimeout(this.lateTimer); if (HS.lyrics.state === 'wait') this.lateTimer = setTimeout(() => { this.late = true; this.repaint(); }, 8000); }
    event(name) {
        if (name === 'track') { this.stopEdit(false); this.wait(); }
        if (name === 'lyrics') {
            this.cur = this.prev = this.hot = -1; this.mixK = 1; this.free = 0; this.moved = false; this.wait();
            this.flow(); this.scroll.to(0, true); this.sync(); this.follow(true); this.repaint();
        } else if (name === 'time' || name === 'state' || name === 'track') { this.sync(); if (name !== 'time') this.repaint(); }
        else if (name === 'lyrtime') { this.free = 0; this.moved = false; this.sync(); this.follow(); this.repaint(); }
        else if (name === 'now' || name === 'tint') this.repaint();
    }
}

/** Khung nho o cot phai: bam de mo khung lon. Hang tren cung co nut nhip va nut mo lon. */
class LyricsMini extends LyricsBase {
    style() { return { font: F(this.pt(15.5), 'medium'), sub: F(this.pt(13), 'data'), note: TYPE.small(), row: this.len(24), subRow: this.len(20), gap: this.len(14), anchor: 0.48, edge: S(56), dim: 0.5, align: DT.C }; }
    layout() { this.frame(); this.flow(); this.sync(); }
    /** Keo nhac vao khung loi: giu mot chut thi hang doi hien ra de chon cho; tha luon thi vao cuoi hang doi. */
    dragOver(a, x, y, dropped) {
        if (!HS.dragMine()) { a.Effect = 0; return; } const t = Date.now(); if (!this.dragT) this.dragT = t;
        if (dropped) { a.Effect = 0; this.dragT = 0; HS.host.emit('queuedrop'); return; } HS.allowDrop(a, 'Add to queue');
        if (t - this.dragT > 250) { this.dragT = 0; HS.host.emit('dragopen'); }
    }
    dragLeave() { this.dragT = 0; }
    /** Chi chua hang nut khi co loi va khung du cho. */
    frame() {
        const m = S(20), bar = HS.lyrics.data.lines.length && this.w >= S(230) && this.h >= S(170), head = bar ? S(50) : 0; this.zones = {}; this.pill = this.sizer = null; if (bar) this.setPill(this.x + S(12), this.y + S(12), S(32), S(66)); if (bar && this.w >= S(280)) this.setSizer(this.x + this.w - S(116), this.y + S(12), S(32));
        this.area = { x: this.x + m, y: this.y + head, w: Math.max(1, this.w - 2 * m), h: Math.max(1, this.h - head) };
    }
    ground(y) { return HS.lyGround(y, this.y, this.h); }
    paint(gr) {
        if (!HS.bg.put(gr, this.x, this.y, this.w, this.h)) gr.FillGradRect(this.x, this.y, this.w, this.h, 90, this.ground(this.y), this.ground(this.y + this.h), 1);
        this.paintLines(gr); this.paintPill(gr, !this.over && !this.edit);
        if (this.over) this.paintSizer(gr);
        if (this.over && this.rows.length) { const d = S(32), x = this.x + this.w - d - S(12), y = this.y + S(12); HS.knob(gr, x, y, d, d, this.ground(y)); icon(gr, ICON.expand, 13, T.text, x, y, d, d); }
    }
    event(name, a) { if (name === 'track' || name === 'state') HS.lyricsTrack(); if (name === 'lyrics') { this.release(); this.hotBtn = ''; this.frame(); } super.event(name, a); }
    move(x, y) {
        const b = this.zoneAt(x, y); window.SetCursor(32649); HS.tip(this.pillTip(b) || HS.lyricsAskTip(b) || (b ? '' : 'Open large lyrics')); if (this.hold && b !== this.press) this.release();
        if (!this.over || b !== this.hotBtn) { this.over = true; this.hotBtn = b; this.repaint(); }
    }
    leave() { this.release(); this.over = false; this.hotBtn = ''; HS.tip(''); window.SetCursor(32512); this.repaint(); }
    /** press: ten nut dang bam, 'open' neu bam vao loi. */
    down(x, y) {
        this.release(); HS.tip(''); const b = this.zoneAt(x, y); if (this.edit && b !== 'reset') { this.stopEdit(true); if (!b) { this.press = ''; return; } }
        this.press = b || 'open'; if (this.repeats(b)) this.nudge(b, true);
    }
    dbl(x, y) { if (this.zoneAt(x, y)) this.down(x, y); else this.press = ''; }      // bam dup: cu dau da mo, cu sau khong duoc dong lai
    up(x, y) {
        const p = this.press, b = this.zoneAt(x, y); this.press = ''; this.release();
        if (p === 'open') { if (!b && this.hit(x, y)) window.NotifyOthers('hs_lyrview', ''); } else if (p === 'reset' && b === p) this.tapPill(); else if (b === p) HS.lyricsAsk(p);
    }
    keyDown(vk) { this.editKey(vk); }
    rightUp(x, y) { HS.popup(x, y, HS.lyricsMenu([{ t: 'Open large lyrics', f: () => window.NotifyOthers('hs_lyrview', '') }, '-', this.rows.length ? this.sizeMenu() : null].concat(HS.lyTime.menu(this.pill ? () => { setFocusTo(this); this.startEdit(); } : null)))); }
}

/** Mot dong duoi danh sach Up next khi bai khong co loi: noi ro la khong co, va ba cach tim tiep. Nam chung the voi UpNext nen ve tiep dai mau cua no. */
class LyricsBar extends Component {
    constructor() { super(); this.top = this.tall = 0; this.btns = []; this.key = ''; this.hot = this.press = ''; this.busy = false; this.timer = 0; }
    get live() { return this.w > 0 && this.h > 0; }
    /** top, tall: mep tren va chieu cao cua ca the. */
    put(x, y, w, h, top, tall) { this.top = top; this.tall = tall; this.setBounds(x, y, w, h); }
    layout() { this.key = ''; if (!this.live) { this.hot = this.press = ''; this.btns = []; } }
    ground(y) { return HS.lyGround(y, this.top, this.tall); }
    /** Chon cach ghi rong nhat con vua: du chu, du chu nhung sat hon, chu ngan, chu ngan khong co loi bao. Cho cho loi bao tinh theo cau dai nhat de nut dung yen. */
    fit(gr) {
        const gone = HS.lyrics.raw === LY.GONE, f = TYPE.smallBold(), key = [this.x, this.y, this.w, gone, HS.textFace].join('|'); if (key === this.key) return; this.key = key;
        const m = S(16), W = this.w - 2 * m, note = Math.max(...(gone ? ['Lyrics deleted'] : ['No lyrics', 'Searching…']).map(s => Math.ceil(gr.CalcTextWidth(s, TYPE.small())))) + S(2), asks = HS.lyricsAsks(), h = S(28), y = this.y + this.h - S(12) - h;
        let l = null; for (const [i, pad, gap, tell] of [[1, 11, 6, 1], [1, 8, 4, 1], [2, 11, 6, 1], [2, 8, 4, 1], [2, 8, 4, 0]]) {
            l = asks.map(q => ({ id: q[0], s: q[i], y, h, w: Math.ceil(gr.CalcTextWidth(q[i], f)) + S(pad) * 2 })); const all = l.reduce((n, b) => n + b.w, 0) + S(gap) * 2; this.gap = S(gap); this.tell = tell ? note : 0; if (all + (tell ? note + S(8) : 0) <= W) break;
        }
        let x = this.x + this.w - m; l.reverse().forEach(b => { x -= b.w; b.x = x; x -= this.gap; }); this.btns = l.filter(b => b.x >= this.x + S(8)); this.noteBox = { x: this.x + m, y, w: this.tell, h };
    }
    paint(gr) {
        this.fit(gr); const e = S(20), g = this.ground(this.y); if (HS.bg.fade(gr, this.x, this.y - e, this.w, e)) HS.bg.put(gr, this.x, this.y, this.w, this.h); else { gr.FillGradRect(this.x, this.y - e, this.w, e, 90, withAlpha(g, 0), g, 1); gr.FillGradRect(this.x, this.y, this.w, this.h, 90, g, this.ground(this.y + this.h), 1); }      // bai cuoi mo dan vao day
        const n = this.noteBox; if (this.tell) text(gr, HS.lyrics.raw === LY.GONE ? 'Lyrics deleted' : this.busy ? 'Searching…' : 'No lyrics', TYPE.small(), T.sub, n.x, n.y, n.w, n.h);
        this.btns.forEach(b => { const on = b.id === this.hot; roundRect(gr, b.x, b.y, b.w, b.h, b.h >> 1, on ? T.text : mix(this.ground(b.y), RGB(255, 255, 255), 0.1)); text(gr, b.s, TYPE.smallBold(), on ? T.rail : T.text, b.x, b.y, b.w, b.h, DT.C); });
    }
    at(x, y) { const b = this.btns.find(q => inBox(q, x, y)); return b ? b.id : ''; }
    move(x, y) { const b = this.at(x, y); window.SetCursor(b ? 32649 : 32512); HS.tip(HS.lyricsAskTip(b)); if (b !== this.hot) { this.hot = b; this.repaint(); } }
    leave() { this.press = ''; HS.tip(''); window.SetCursor(32512); if (this.hot) { this.hot = ''; this.repaint(); } }
    down(x, y) { HS.tip(''); this.press = this.at(x, y); }
    dbl(x, y) { this.press = ''; }
    up(x, y) { const p = this.press; this.press = ''; if (p && p === this.at(x, y)) HS.lyricsAsk(p); }
    rightUp(x, y) { HS.popup(x, y, HS.lyricsMenu()); }
    /** Tha nhac vao day: cuoi hang doi. */
    dragOver(a, x, y, dropped) { if (!HS.dragMine()) { a.Effect = 0; return; } if (dropped) { a.Effect = 0; HS.host.emit('queuedrop'); } else HS.allowDrop(a, 'Add to queue'); }
    /** Dang tim thi cho 400 ms moi doi chu, tim ra ngay thi khong nhap nhay. */
    event(name) {
        if (name === 'lyrics') { clearTimeout(this.timer); this.timer = 0; const v = HS.lyrics.state === 'wait'; if (this.live) this.repaint(); if (v !== this.busy) { if (!v || !this.live) { this.busy = v; return; } this.timer = setTimeout(() => { this.timer = 0; this.busy = true; if (this.live) this.repaint(); }, 400); } }
        else if (this.live && (name === 'tint' || name === 'now')) this.repaint();
    }
}

/** Khung lon phu len danh sach bai. Bam mot cau de nghe tu cau do; Esc hoac nut X de dong. */
class LyricsView extends LyricsBase {
    constructor() { super(); this.box = null; this.on = false; this.k = 1; }
    setArea(x, y, w, h) { this.box = { x, y, w, h }; if (this.on) this.setBounds(x, y, w, h); }
    style() {
        const px = this.w >= S(860) ? 32 : this.w >= S(600) ? 27 : 22;
        return { font: F(this.pt(px), 'sing'), sub: F(this.pt(16), 'medium'), note: TYPE.section(), row: this.len(Math.round(px * 1.34)), subRow: this.len(26), gap: this.len(Math.round(px * 0.8)), anchor: 0.4, edge: S(110), dim: 0.42, align: DT.L };
    }
    open() {
        if (this.on) { this.close(); return; } if (!this.box) return; if (HS.hist) HS.hist.touch();
        this.on = true; window.NotifyOthers('hs_lyrbig', true); const b = this.box; if (!HS.lyrics.raw) window.NotifyOthers('hs_lyrask', '');
        this.cur = this.prev = -1; this.free = 0; this.moved = false; this.setBounds(b.x, b.y, b.w, b.h); this.follow(true); setFocusTo(this);
        this.k = 0; HS.animate('lyrview', dt => { this.k = Math.min(1, this.k + dt / 0.18); this.repaint(); return this.k < 1; }); window.Repaint();
    }
    close() {
        if (!this.on) return; if (HS.hist) HS.hist.touch(); this.stopEdit(false); this.on = false; window.NotifyOthers('hs_lyrbig', false); this.release(); HS.tip(''); HS.stopAnim('lyrview'); clearTimeout(this.next); this.next = 0; clearTimeout(this.back); this.setBounds(0, 0, 0, 0);
        window.SetCursor(32512); if (HS.host.focused === this) setFocusTo(HS.host.items[0]); window.Repaint();
    }
    layout() {
        if (!this.live) return; const m = this.w >= S(600) ? S(56) : S(24), head = S(92), d = S(40);
        this.btn = { x: this.x + this.w - d - S(20), y: this.y + S(22), w: d, h: d };
        const b = this.btn, tw = S(76), pw = tw + 2 * d; this.zones = { x: b }; this.pill = this.sizer = null; if (this.w >= S(420)) this.setPill(b.x - S(12) - pw, b.y, d, tw); if (this.w >= S(600)) this.setSizer(this.pill.x - S(12) - 2 * d, b.y, d); const t = this.sizer || this.pill;
        this.head = { x: this.x + m, y: this.y + S(20), w: Math.max(1, (t ? t.x : b.x) - this.x - m - S(16)) };
        this.area = { x: this.x + m, y: this.y + head, w: Math.max(1, Math.min(S(980), this.w - 2 * m)), h: Math.max(1, this.h - head) }; this.flow(); this.sync();
    }
    /** Mau nen tai do cao y: noi lien voi mep duoi cua visualizer, dam nhat o giua. */
    ground(y) { if (HS.bg.on) return T.base; const v = Math.max(0, Math.min(1, (y - this.y) / Math.max(1, this.h))); return mix(T.base, T.wash, v < 0.4 ? 0.6 + 0.35 * v / 0.4 : 0.95 - 0.6 * (v - 0.4) / 0.6); }
    paint(gr) {
        const a = Math.round(255 * this.k), y1 = this.y + Math.round(this.h * 0.4), c = y => withAlpha(this.ground(y), a);
        if (!HS.bg.put(gr, this.x, this.y, this.w, this.h, a)) { gr.FillGradRect(this.x, this.y - 1, this.w, y1 - this.y + 2, 90, c(this.y), c(y1), 1); gr.FillGradRect(this.x, y1, this.w, this.y + this.h - y1 + 1, 90, c(y1), c(this.y + this.h), 1); }
        if (this.k < 0.5) return;
        this.paintLines(gr);
        const h = this.head, n = HS.now, b = this.btn, hw = this.rows.length ? h.w : Math.max(1, b.x - h.x - S(16));      // khong co loi thi khong co cum nut, ten bai duoc dai hon
        text(gr, n.title || 'Nothing playing', TYPE.title(), T.text, h.x, h.y, hw, S(30)); text(gr, n.artist, TYPE.artist(), T.sub, h.x, h.y + S(32), hw, S(22));
        const hx = this.hotBtn === 'x'; HS.knob(gr, b.x, b.y, b.w, b.h, this.ground(b.y), hx); icon(gr, ICON.clear, 14, hx ? T.rail : T.text, b.x, b.y, b.w, b.h);
        this.paintPill(gr); this.paintSizer(gr);
    }
    lineAt(x, y) {
        const a = this.area; if (!HS.lyrics.data.synced || !inBox(a, x, y)) return -1; const v = y - a.y + this.scroll.offset;
        return this.rows.findIndex(r => r.p.length && v >= r.y && v < r.y + r.h);
    }
    move(x, y) {
        const b = this.zoneAt(x, y), i = b ? -1 : this.lineAt(x, y); HS.tip(this.pillTip(b) || HS.lyricsAskTip(b));
        if (this.hold && b !== this.pressed) this.release(); window.SetCursor(b || i >= 0 ? 32649 : 32512);
        if (b !== this.hotBtn || i !== this.hot) { this.hotBtn = b; this.hot = i; this.repaint(); }
    }
    leave() { this.release(); HS.tip(''); this.hotBtn = ''; this.hot = -1; window.SetCursor(32512); this.repaint(); }
    down(x, y) { this.release(); if (this.edit && this.zoneAt(x, y) !== 'reset') { this.stopEdit(true); if (!this.zoneAt(x, y)) { this.pressed = -1; return; } } this.pressed = this.zoneAt(x, y) || this.lineAt(x, y); if (this.repeats(this.pressed)) this.nudge(this.pressed, true); }
    dbl(x, y) { this.down(x, y); }
    up(x, y) {
        const p = this.pressed; this.pressed = -1; this.release(); if (typeof p === 'string') { if (p === this.zoneAt(x, y)) { if (p === 'x') this.close(); else if (p === 'reset') this.tapPill(); else HS.lyricsAsk(p); } return; }
        if (!(p >= 0) || p !== this.lineAt(x, y) || !fb.IsPlaying || !(fb.PlaybackLength > 0)) return;
        this.free = 0; fb.PlaybackTime = Math.max(0, HS.lyrics.data.lines[p].t - HS.lyrics.off); this.sync(); this.follow();
    }
    rightUp(x, y) {
        const i = this.lineAt(x, y), here = i >= 0 && fb.IsPlaying ? [{ t: 'This line is playing now', f: () => { const l = HS.lyrics.data.lines[i]; if (l) HS.lyTime.set(l.t - at, HS.lyrics.rate); } }] : [], at = fb.PlaybackTime;
        HS.popup(x, y, here.concat(this.rows.length ? this.sizeMenu() : [], HS.lyricsMenu(HS.lyTime.menu(this.pill ? () => { setFocusTo(this); this.startEdit(); } : null)), ['-', { t: 'Close', f: () => this.close() }])); }
    keyDown(vk) {
        if (this.editKey(vk)) return;
        if (vk === 0x1B) this.close(); else if (vk === 0x26 || vk === 0x28) this.wheel(vk === 0x26 ? 1 : -1); else if (this.rows.length && (vk === 0xBB || vk === 0x6B)) HS.lyTime.step(1); else if (this.rows.length && (vk === 0xBD || vk === 0x6D)) HS.lyTime.step(-1); }
    event(name, a) {
        if (name === 'lyrview') this.open();
        else if (this.on && (name === 'view' || name === 'pick' || name === 'nav' || (name === 'playlist_switch' && !(HS.hist && HS.hist.own())))) this.close();
        else super.event(name, a);
    }
}
