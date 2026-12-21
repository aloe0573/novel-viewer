/* 소설 뷰어 웹앱 백엔드 — 데스크톱판의 로컬 서버(/api/*)를 브라우저 안에서 처리한다.
   Google 로그인: Google Identity Services 토큰 클라이언트(팝업)
   Drive: REST v3 직접 호출, 캐시: IndexedDB, 설정·기록: localStorage(계정별) */
(() => {
  const CFG = window.NV_CONFIG || {};
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  const FOLDER = 'application/vnd.google-apps.folder';
  const SHORTCUT = 'application/vnd.google-apps.shortcut';
  const LIST_TTL = 10 * 60 * 1000;
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch { return d } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
    del(k) { try { localStorage.removeItem(k) } catch {} }
  };

  let clientId = (CFG.clientId || LS.get('nv.clientId', '') || '').trim();
  let account = LS.get('nv.account', null);
  let tok = LS.get('nv.token', null);           // {token, exp}
  let tokenClient = null;

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const q = indexedDB.open('novelviewer', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('kv', mode); const r = fn(t.objectStore('kv'));
    t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
  }));
  const idb = {
    get: k => tx('readonly', s => s.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => {}),
  };
  const key = (kind, id) => `${(account && account.email) || 'guest'}|${kind}|${id}`;

  /* ---------- 로그인 ---------- */
  function initClient() {
    if (!clientId || !(window.google && google.accounts && google.accounts.oauth2)) return false;
    if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPE, callback: () => {} });
    return true;
  }
  // GIS 스크립트가 늦게 오면 준비되는 대로 미리 만들어 둔다(팝업은 클릭 순간에 바로 열어야 하므로)
  const warm = setInterval(() => { if (initClient()) clearInterval(warm) }, 300);
  setTimeout(() => clearInterval(warm), 30000);

  function requestToken(prompt) {
    return new Promise((res, rej) => {
      if (!clientId) return rej({ code: 'no_client' });
      if (!initClient()) return rej({ code: 'offline', message: 'Google 로그인 스크립트를 불러오지 못함. 인터넷 연결 확인 후 새로고침.' });
      tokenClient.callback = r => {
        if (r.error) return rej({ code: 'login_failed', message: r.error_description || r.error });
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return rej({ code: 'login_failed', message: 'Drive 읽기 권한에 체크하지 않음' });
        tok = { token: r.access_token, exp: Date.now() + (Number(r.expires_in || 3600) - 60) * 1000 };
        LS.set('nv.token', tok); res();
      };
      tokenClient.error_callback = e => rej({ code: 'login_cancelled', message: e && e.type === 'popup_closed' ? '' : (e && e.type) || '' });
      const o = { prompt };
      if (account && account.email && !prompt) o.login_hint = account.email;
      tokenClient.requestAccessToken(o);   // 반드시 클릭 처리 중 동기적으로 호출
    });
  }
  const hasToken = () => tok && tok.token && Date.now() < tok.exp;

  /* 토큰 자동 갱신: 만료 10분 전부터, 사용자가 화면을 누르는 순간 조용히 새 토큰을 받는다.
     (브라우저는 사용자 동작 없이 로그인 창을 막으므로 클릭·키 입력 순간에 한다) */
  let renewing = false, lastTry = 0;
  function maybeRenew(e) {
    if (!account || renewing || !clientId) return;
    const login = document.getElementById('login');
    if (login && !login.classList.contains('hide')) return;          // 로그인 화면에서는 버튼이 처리
    if (e && e.target && e.target.closest && e.target.closest('#login')) return;
    const left = tok ? tok.exp - Date.now() : -1;
    if (left > 10 * 60 * 1000 || Date.now() - lastTry < 60 * 1000) return;
    if (!initClient()) return;
    lastTry = Date.now(); renewing = true;
    requestToken('').then(() => window.dispatchEvent(new Event('nv:token'))).catch(() => {}).finally(() => { renewing = false });
  }
  addEventListener('click', maybeRenew, true);
  addEventListener('keydown', maybeRenew, true);

  async function login() {
    renewing = true;
    try { await requestToken(account ? '' : 'select_account') } finally { renewing = false }
    const a = await gapi('about', { fields: 'user(displayName,emailAddress)' });
    const prev = account && account.email;
    account = { email: a.user.emailAddress, name: a.user.displayName };
    LS.set('nv.account', account);
    if (prev && prev !== account.email) LS.del('nv.token.prev');
    return { account };
  }
  function logout() {
    try { if (tok && tok.token && window.google) google.accounts.oauth2.revoke(tok.token, () => {}) } catch {}
    tok = null; account = null; LS.del('nv.token'); LS.del('nv.account');
    return { ok: true };
  }

  /* ---------- Drive ---------- */
  async function gapi(path, params, raw) {
    if (!hasToken()) throw { code: 'login_required' };
    const u = 'https://www.googleapis.com/drive/v3/' + path + (params ? '?' + new URLSearchParams(params) : '');
    let r;
    try { r = await window.__nvFetch(u, { headers: { Authorization: 'Bearer ' + tok.token } }) }
    catch (e) { throw { code: 'offline', message: String(e && e.message || e) } }
    if (r.status === 401) { tok = null; LS.del('nv.token'); throw { code: 'login_required' } }
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).error.message } catch {}
      throw { code: r.status === 403 ? 'forbidden' : r.status === 404 ? 'not_found' : 'drive_error', message: m };
    }
    return raw ? r : r.json();
  }
  async function query(q, limit = 5000, orderBy) {
    let out = [], pageToken;
    do {
      const p = { q, fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,shortcutDetails(targetId,targetMimeType))', pageSize: 1000, supportsAllDrives: true, includeItemsFromAllDrives: true };
      if (pageToken) p.pageToken = pageToken; if (orderBy) p.orderBy = orderBy;
      const r = await gapi('files', p);
      out = out.concat(r.files || []); pageToken = r.nextPageToken;
    } while (pageToken && out.length < limit);
    return out;
  }
  const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  function norm(f) {
    let mime = f.mimeType || '', id = f.id;
    if (mime === SHORTCUT && f.shortcutDetails) { mime = f.shortcutDetails.targetMimeType || ''; id = f.shortcutDetails.targetId || id }
    return { id, title: f.name || '', mime, mod: f.modifiedTime || '', url: f.webViewLink || '' };
  }
  function decode(buf) {
    for (const enc of ['utf-8', 'euc-kr', 'shift_jis']) {
      try { return new TextDecoder(enc, { fatal: true }).decode(buf).replace(/^\uFEFF/, '') } catch {}
    }
    return new TextDecoder('utf-8').decode(buf);
  }
  let zipP = null;
  const loadZip = () => zipP || (zipP = new Promise((res, rej) => {
    if (window.JSZip) return res(window.JSZip);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    s.onload = () => res(window.JSZip); s.onerror = () => { zipP = null; rej({ code: 'offline', message: 'docx 읽기 도구를 불러오지 못함' }) };
    document.head.appendChild(s);
  }));
  async function docText(id, mime) {
    if (mime === 'application/vnd.google-apps.document')
      return (await gapi(`files/${id}/export`, { mimeType: 'text/plain' }, true)).text();
    if (mime === 'application/pdf') throw { code: 'unsupported', message: 'PDF는 웹앱에서 읽을 수 없음. Google 문서로 변환하거나 Drive에서 열기.' };
    const r = await gapi(`files/${id}`, { alt: 'media', supportsAllDrives: true }, true);
    const buf = await r.arrayBuffer();
    if (mime.startsWith('text/')) return decode(buf);
    if (/wordprocessingml/.test(mime)) {
      const Z = await loadZip(); const zip = await Z.loadAsync(buf);
      const xml = await zip.file('word/document.xml').async('string');
      const d = new DOMParser().parseFromString(xml, 'application/xml');
      const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      return [...d.getElementsByTagNameNS(W, 'p')].map(p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('')).join('\n\n');
    }
    throw { code: 'unsupported', message: mime };
  }

  /* ---------- 라우트 (데스크톱판 /api 와 같은 응답) ---------- */
  const soft = ['offline', 'drive_error', 'login_required'];
  const H = {
    status: () => ({ client: !!clientId, client_problem: clientId ? null : 'missing', logged_in: !!account, account }),
    login: () => login(),
    login_status: () => ({ state: account ? 'done' : 'idle', account }),
    login_cancel: () => ({ ok: true }),
    logout: () => logout(),
    async list(q) {
      const k = key('list', q.id), c = await idb.get(k);
      if (c && q.fresh !== '1' && Date.now() - c.at < LIST_TTL) return { files: c.files, cached: true };
      try { const files = (await query(`'${esc(q.id)}' in parents and trashed = false`)).map(norm); idb.set(k, { files, at: Date.now() }); return { files } }
      catch (e) { if (c && soft.includes(e.code)) return { files: c.files, offline: true, needLogin: e.code === 'login_required' }; throw e }
    },
    async meta(q) {
      const k = key('meta', q.id), c = await idb.get(k);
      if (c && q.fresh !== '1') return c;
      try { const m = await gapi(`files/${q.id}`, { fields: 'id,name,mimeType', supportsAllDrives: true }); const d = { id: m.id, title: m.name, mime: m.mimeType }; idb.set(k, d); return d }
      catch (e) { if (c) return c; throw e }
    },
    async doc(q) {
      const k = key('doc', q.id), c = await idb.get(k);
      if (c && q.fresh !== '1' && (!q.mod || c.mod === q.mod)) return { text: c.text, cached: true };
      try { const text = await docText(q.id, q.mime || 'application/vnd.google-apps.document'); idb.set(k, { text, mod: q.mod || '' }); return { text } }
      catch (e) { if (c && soft.includes(e.code)) return { text: c.text, offline: true, needLogin: e.code === 'login_required' }; throw e }
    },
    async browse(q) {
      const fq = `mimeType = '${FOLDER}' and trashed = false`, w = q.where || 'root';
      let files;
      if (w === 'shared') files = await query(`sharedWithMe = true and ${fq}`, 300, 'name');
      else if (w === 'search') { if (!(q.q || '').trim()) return { files: [] }; files = await query(`name contains '${esc(q.q.trim())}' and ${fq}`, 200) }
      else files = await query(`'${esc(w === 'root' ? 'root' : w)}' in parents and (mimeType = '${FOLDER}' or mimeType = '${SHORTCUT}') and trashed = false`, 500, 'name');
      return { files: files.map(norm).filter(f => f.mime === FOLDER) };
    },
    token: () => ({ valid: hasToken(), left: tok ? Math.max(0, tok.exp - Date.now()) : 0 }),
    async cached() {
      const pre = key('doc', '');
      const keys = await tx('readonly', st => st.getAllKeys()).catch(() => []);
      return { ids: (keys || []).filter(k => typeof k === 'string' && k.startsWith(pre)).map(k => k.slice(pre.length)) };
    },
    open(q) { if (/^https:\/\//.test(q.url || '')) window.open(q.url, '_blank', 'noopener'); return { ok: true } },
    state(q, init) {
      const k = 'nv.state.' + ((account && account.email) || 'guest');
      if (init && init.method === 'POST') { try { LS.set(k, JSON.parse(init.body)) } catch {} return { ok: true } }
      return LS.get(k, {});
    },
  };

  function route(u, init) {
    const url = new URL(u, location.href);
    const name = url.pathname.replace(/^.*\/api\//, '');
    const q = Object.fromEntries(url.searchParams);
    const fn = H[name];
    let p;
    try { p = fn ? Promise.resolve(fn(q, init)) : Promise.resolve({ error: 'not_found' }) }   // 동기 호출: 로그인 팝업이 클릭 안에서 열린다
    catch (e) { p = Promise.reject(e) }
    return p.catch(e => ({ error: (e && e.code) || 'server_error', message: (e && e.message) || String(e) }))
      .then(j => new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/json' } }));
  }

  window.__nvFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    return /^\/api\//.test(u) ? route(u, init) : window.__nvFetch(input, init);
  };
  window.NV = {
    setClientId(v) { clientId = (v || '').trim(); LS.set('nv.clientId', clientId); tokenClient = null; return !!clientId },
    clientId: () => clientId,
    fromConfig: () => !!CFG.clientId,
  };
})();
