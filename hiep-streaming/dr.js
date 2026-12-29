'use strict';
// Tu do Dynamic Range cua bai dang xem. Doc bai bang ffmpeg (dr.ps1), khong ghi file hay the nao;
// ket qua chi nho trong cau hinh cua panel de lan sau hien ngay.
const DR = {
    PROP: 'HS.Tu do DR', CACHE: 'HS.DR da do', tag: fb.TitleFormat('[%dynamic range%]'), stamp: fb.TitleFormat('%filesize%|%last_modified%'),
    on: !!window.GetProperty('HS.Tu do DR', true), map: new Map(), task: -1, key: '', want: null, timer: 0, failed: new Map(),
    changed() { },
    keyOf(h) { return h.RawPath + '|' + h.SubSong + '|' + DR.stamp.EvalWithMetadb(h); },
    /** { value: 12, own: true } | { busy: true } | { error: '...' } | null */
    get(h) {
        if (!h) return null;
        const t = DR.tag.EvalWithMetadb(h).trim(); if (t) return { value: t.replace(/^DR\s*/i, ''), own: false };
        const k = DR.keyOf(h);
        if (DR.map.has(k)) return { value: DR.map.get(k), own: true };
        if (!DR.on) return null;
        if (DR.failed.has(k)) return { error: DR.failed.get(k) };
        return DR.key === k || (DR.want && DR.want.k === k) ? { busy: true } : null;
    },
    /** Hen do bai h; bam luot nhanh qua nhieu bai thi chi do bai cuoi. */
    ask(h) {
        clearTimeout(DR.timer); DR.want = null;
        if (!DR.on || !h) return;
        const r = DR.get(h); if (r) return;
        const k = DR.keyOf(h), m = /^file:\/\/(.+)$/i.exec(h.RawPath);
        if (!m || h.SubSong > 0) { DR.failed.set(k, 'Only single audio files can be measured'); return; }
        DR.want = { k, path: m[1] };
        DR.timer = setTimeout(DR.next, 350);
    },
    next() {
        if (DR.task >= 0 || !DR.want) return;
        const w = DR.want, dir = fb.ProfilePath + 'hiep-streaming'; DR.want = null; DR.key = w.k;
        try { DR.task = utils.RunCmdAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', dir + '\\dr.ps1', '-In', w.path], dir, 0, 180000); }
        catch (e) { DR.finish(false, '' + e); }
    },
    finish(ok, out) {
        const m = /^DR (-?[\d.]+)/m.exec(out), k = DR.key; DR.key = ''; DR.task = -1;
        if (ok && m) {
            DR.map.set(k, Math.round(+m[1]));
            while (DR.map.size > 1500) DR.map.delete(DR.map.keys().next().value);
            window.SetProperty(DR.CACHE, JSON.stringify(Array.from(DR.map)));
        } else { DR.failed.set(k, /cannot find|not find|khong tim|không tìm/i.test(out) ? 'ffmpeg is needed to measure' : 'Couldn’t measure this track'); console.log('HS DR: ' + out.slice(0, 300)); }
        try { DR.changed(); } catch (e) { console.log('HS DR: ' + e); }
        DR.next();
    },
    set(on) { DR.on = on; window.SetProperty(DR.PROP, on); DR.failed.clear(); if (!on) { clearTimeout(DR.timer); DR.want = null; } DR.changed(); }
};
try { DR.map = new Map(JSON.parse(window.GetProperty(DR.CACHE, '[]'))); } catch (e) { }
function on_run_cmd_async_done(id, ok, code, out, err) { if (id === DR.task) DR.finish(ok, (out || '') + '\n' + (err || '')); }
