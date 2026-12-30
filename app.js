(() => {
  const { spots, defaults, samples } = window.OKATRI_SEED;
  const config = window.OKATRI_SUPABASE || {};
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let posts = [], books = [], stamps = {}, filter = 'すべて', selectedBook = null, nearestSpot = null;
  let client = null, session = null, photo = null, ready = false;
  const configured = Boolean(config.url && config.key);
  const toast = message => {
    $('toast').textContent = message;
    $('toast').classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => $('toast').classList.remove('show'), 3500);
  };
  const admin = () => session?.user?.app_metadata?.okatri_admin === true;
  const error = result => { if (result.error) throw result.error; return result.data; };
  const getProfile = () => { try { return JSON.parse(localStorage.getItem('okatri-profile') || '{}'); } catch { return {}; } };
  const report = err => { const message=[err?.message,err?.details,err?.hint,err?.code].filter(Boolean).map(String).join(' | ') || String(err); console.error('OKATRI_ERROR ' + message); toast('処理できませんでした。接続設定を確認してください。'); };
  function renderFeed() {
    const shown = posts.filter(p => filter === 'すべて' || p.city === filter);
    $('feed').innerHTML = shown.map(p => `<article class="post"><button class="post-image-button" type="button" data-open-post="${esc(p.id)}" aria-label="${esc(p.author)}さんの「${esc(p.title)}」の投稿詳細を表示"><img class="post-photo" src="${esc(p.photo)}" alt="${esc(p.title)}" loading="lazy"></button><div class="post-author"><span class="avatar">${esc((p.author || '旅人').slice(0,1))}</span><span>${esc(p.author || '旅人')}</span></div></article>`).join('') || '<p class="empty">投稿はまだありません。</p>';
  }
  function detail(id) {
    const p = posts.find(x => x.id === id);
    if (!p) return;
    $('detail-image').src = p.photo; $('detail-image').alt = p.title;
    for (const [key,value] of Object.entries({title:p.title,city:p.city,date:p.date,address:p.address,description:p.description})) $('detail-'+key).textContent = value || '';
    $('detail-tags').innerHTML = (p.tags || []).map(t => `<span class="hashtag">#${esc(t)}</span>`).join('');
    $('detail-author').textContent = p.author;
    $('post-detail-dialog').classList.add('open');
    document.querySelector('#post-detail-dialog [data-close]').focus();
  }
  function renderBooks() {
    $('book-list').innerHTML = books.map(b => {
      const done = (stamps[b.id] || []).length, total = b.spotIds.length;
      return `<article class="book-card"><h3>${esc(b.title)}</h3><p>${esc(b.description)}</p><div class="book-progress">${done} / ${total} か所を訪問<div class="progress-line"><span style="width:${total ? Math.min(100,done/total*100) : 0}%"></span></div></div><button class="button secondary" data-open-book="${esc(b.id)}">スポットを見る</button></article>`;
    }).join('') || '<p>御朱印帳はまだありません。</p>';
    const b = books.find(x => x.id === selectedBook);
    $('book-detail').innerHTML = !b ? '' : `<h3>${esc(b.title)}</h3><p>${esc(b.description)}</p><div class="stamp-grid">${b.spotIds.map(id => {
      const s = spots.find(x => x.id === id); if (!s) return '';
      const done = (stamps[b.id] || []).includes(id);
      return `<div class="stamp-item"><span class="stamp-seal ${done?'done':''}">${done?'済':'朱印'}</span><div><div class="stamp-name">${esc(s.name)}</div><div class="stamp-address">${esc(s.address)}</div></div>${done?'<span>訪問済み</span>':`<button class="button secondary" data-checkin="${esc(id)}" data-book="${esc(b.id)}">チェックイン</button>`}</div>`;
    }).join('')}</div>`;
  }
  function renderAdmin() {
    $('spot-options').innerHTML = spots.map(s => `<label class="spot-option"><input type="checkbox" name="spotIds" value="${esc(s.id)}"><span><strong>${esc(s.name)}</strong><br><small>${esc(s.address)}</small></span></label>`).join('');
    $('code-spot-options').innerHTML = spots.map(s => `<div class="code-admin-row"><strong>${esc(s.name)}</strong><label class="code-admin-field"><span class="sr-only">${esc(s.name)}のチェックインコード</span><input type="text" maxlength="48" data-code-value="${esc(s.id)}" placeholder="コードを入力"><button class="button secondary" type="button" data-save-code="${esc(s.id)}">保存</button></label></div>`).join('');
    $('admin-books').innerHTML = books.map(b => `<div class="admin-book"><div><strong>${esc(b.title)}</strong><br><small>${b.spotIds.length}スポット</small></div><button class="delete" data-delete-book="${esc(b.id)}">削除</button></div>`).join('') || '<p>作成済みの御朱印帳はありません。</p>';
    $('book-form').hidden = !admin();
    $('admin-books').hidden = !admin();
    $('spot-code-admin').hidden = !admin();
    $('admin-login').hidden = admin();
    $('admin-logout').hidden = !admin();
  }
  function renderSpots(query = $('spot-search')?.value || '') {
    const q = query.trim().toLowerCase();
    const matches = spots.filter(s => !q || `${s.name} ${s.address} ${s.city}`.toLowerCase().includes(q));
    const postMatches = q ? posts.filter(p => `${p.title} ${p.address} ${p.city} ${p.author} ${(p.tags||[]).join(' ')}`.toLowerCase().includes(q)) : [];
    const spotCards = matches.map(s => `<article class="spot-card"><div class="spot-thumb" aria-hidden="true">岡</div><div class="spot-info"><h3>${esc(s.name)}</h3><p>${esc(s.address)}</p><a href="https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}" target="_blank" rel="noopener">地図で見る</a></div></article>`).join('');
    const postCards = postMatches.map(p => `<article class="post search-result"><button class="post-image-button" data-open-post="${esc(p.id)}" aria-label="${esc(p.author)}さんの投稿"><img class="post-photo" src="${esc(p.photo)}" alt="${esc(p.title)}"></button><div class="post-author">${esc(p.author)}</div></article>`).join('');
    $('spot-list').innerHTML = spotCards + postCards || '<p class="empty">該当するスポットや投稿はありません。</p>';
  }
  function renderAchievements() {
    const visited = new Set(Object.values(stamps).flat());
    $('achievement-progress').innerHTML = `<strong>${visited.size} / ${spots.length} か所</strong><div class="progress-line"><span style="width:${spots.length ? visited.size/spots.length*100 : 0}%"></span></div><small>御朱印帳で訪問したスポット</small>`;
    $('achievement-grid').innerHTML = spots.map(s => `<article class="achievement-item" aria-label="${esc(s.name)} ${visited.has(s.id)?'訪問済み':'未訪問'}"><span>${esc(s.name)}${visited.has(s.id)?' · 訪問済み':''}</span></article>`).join('');
    const complete = books.filter(b => b.spotIds.length && b.spotIds.every(id => (stamps[b.id] || []).includes(id)));
    $('badge-list').innerHTML = complete.map(b => `<div class="badge">旅の記録<small>${esc(b.title)}</small></div>`).join('') || '<p class="notice">御朱印帳のスポットを集めると、ここにバッジが表示されます。</p>';
  }
  function renderProfile() {
    const profile = getProfile();
    $('profile-name').value = profile.name || '';
    $('profile-bio').value = profile.bio || '';
    $('profile-avatar').textContent = (profile.name || '旅人').slice(0,1);
    $('profile-bio-display').textContent = profile.bio || '';
    const mine = profile.name ? posts.filter(p => p.author === profile.name) : [];
    $('profile-posts').innerHTML = mine.map(p => `<article class="post"><button class="post-image-button" data-open-post="${esc(p.id)}" aria-label="${esc(p.title)}"><img class="post-photo" src="${esc(p.photo)}" alt="${esc(p.title)}"></button><div class="post-author">${esc(p.author)}</div></article>`).join('') || '<p class="empty">表示名を保存すると、同じ名前の投稿が表示されます。</p>';
  }
  async function refresh() {
    if (!client) return;
    const [p,b,s] = await Promise.all([
      client.from('okatri_posts').select('*').order('created_at',{ascending:false}).limit(200),
      client.from('okatri_books').select('*').order('created_at',{ascending:true}),
      session ? client.from('okatri_checkins').select('book_id,spot_id') : Promise.resolve({data:[],error:null})
    ]);
    posts = error(p).map(x => ({...x,photo:client.storage.from('okatri-photos').getPublicUrl(x.photo_path).data.publicUrl,date:new Date(x.created_at).toLocaleDateString('ja-JP')}));
    books = error(b).map(x => ({...x,spotIds:x.spot_ids}));
    stamps = {};
    for (const x of error(s)) (stamps[x.book_id] ||= []).push(x.spot_id);
    renderFeed(); renderBooks(); renderAdmin(); renderAchievements(); renderProfile();
  }
  async function ensureSession() {
    if (!ready || !client) throw new Error('Supabase not configured');
    if (!session) session = error(await client.auth.signInAnonymously()).session;
    return session;
  }
  async function initialize() {
    if (!configured) {
      posts = samples; books = defaults;
      const banner = document.createElement('div');
      banner.className = 'notice'; banner.textContent = '現在は閲覧用の見本です。共有機能の接続設定が必要です。';
      document.querySelector('.main').prepend(banner);
      renderFeed(); renderBooks(); renderAdmin(); renderSpots(); renderAchievements(); renderProfile(); return;
    }
    try {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      client = createClient(config.url,config.key);
      session = error(await client.auth.getSession()).session;
      await refresh(); ready = true;
    } catch (err) { report(err); }
  }
  function switchScreen(name) {
    $('post-detail-dialog').classList.remove('open');
    const target = name === 'story' ? 'about' : name;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active',s.id === target+'-screen'));
    document.querySelectorAll('.bottom-nav [data-screen], .nav [data-screen]').forEach(b => b.classList.toggle('active',b.dataset.screen === target));
    window.scrollTo({top:0,behavior:'smooth'});
    if (name === 'admin') renderAdmin();
    if (name === 'books') renderBooks();
    if (name === 'route') renderSpots();
    if (name === 'achievements') renderAchievements();
    if (name === 'profile') renderProfile();
  }
  document.querySelectorAll('[data-screen]').forEach(b => b.addEventListener('click',() => switchScreen(b.dataset.screen)));
  document.querySelectorAll('.filter').forEach(b => b.addEventListener('click',() => {
    filter = b.dataset.filter;
    document.querySelectorAll('.filter').forEach(x => x.classList.toggle('active',x === b));
    renderFeed();
  }));
  $('spot-search').addEventListener('input', e => renderSpots(e.target.value));
  $('locate-me').addEventListener('click', () => {
    if (!navigator.geolocation) { $('location-status').textContent = 'この端末では位置情報を利用できません。'; return; }
    $('location-status').textContent = '現在地を確認しています';
    navigator.geolocation.getCurrentPosition(pos => {
      const dist = s => { const r=Math.PI/180, a=(pos.coords.latitude-s.lat)*r, b=(pos.coords.longitude-s.lng)*r; return 6371000*2*Math.asin(Math.sqrt(Math.sin(a/2)**2+Math.cos(pos.coords.latitude*r)*Math.cos(s.lat*r)*Math.sin(b/2)**2)); };
      nearestSpot = [...spots].sort((a,b)=>dist(a)-dist(b))[0];
      $('location-status').textContent = `近くのスポット：${nearestSpot.name}（約${Math.round(dist(nearestSpot))}m）`;
      $('spot-search').value = nearestSpot.city; renderSpots(nearestSpot.city);
    }, () => { $('location-status').textContent = '現在地を取得できませんでした。'; }, {enableHighAccuracy:true,timeout:12000,maximumAge:60000});
  });
  $('profile-form').addEventListener('submit', e => {
    e.preventDefault(); const profile = {name:$('profile-name').value.trim(),bio:$('profile-bio').value.trim()};
    localStorage.setItem('okatri-profile', JSON.stringify(profile)); renderProfile(); toast('プロフィールを保存しました');
  });
  const hashCode = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value.trim())))].map(x=>x.toString(16).padStart(2,'0')).join('');
  $('submit-checkin-code').addEventListener('click',async () => {
    const code=$('checkin-code').value.trim();
    if (!code) { toast('コードを入力してください'); return; }
    try { await ensureSession(); error(await client.rpc('okatri_check_in_code',{p_code_hash:await hashCode(code)})); $('checkin-code').value=''; await refresh(); toast('スタンプを獲得しました'); }
    catch(err) { if (/Invalid code|No book for spot/.test(err.message)) toast('有効なコードを入力してください'); else report(err); }
  });
  const dialog = $('post-dialog');
  function openPost() { dialog.classList.add('open'); $('post-author').value=getProfile().name || ''; $('post-title').focus(); }
  $('open-post-mobile').addEventListener('click',openPost);
  $('open-post-desktop').addEventListener('click',openPost);
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click',() => $(b.dataset.close).classList.remove('open')));
  dialog.addEventListener('click',e => { if (e.target === dialog) dialog.classList.remove('open'); });
  $('post-detail-dialog').addEventListener('click',e => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('open'); });
  document.addEventListener('keydown',e => { if (e.key === 'Escape') { dialog.classList.remove('open'); $('post-detail-dialog').classList.remove('open'); } });
  const title = $('post-title'), address = $('post-address'), city = $('post-city');
  function findSpot(q) { q=q.trim().toLowerCase(); return q ? spots.find(s => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase())) : null; }
  function resolveCity() {
    const m = address.value.match(/岡山県(.+?[市町村])/);
    city.value = m ? m[1] : '';
  }
  function suggest() {
    const s = findSpot(title.value);
    if (s) { address.value=s.address; city.value=s.city; }
    else resolveCity();
    return s;
  }
  title.addEventListener('change',() => { if (!address.value) suggest(); });
  $('suggest-address').addEventListener('click',() => toast(suggest()?'住所候補を入力しました':'候補がありません。住所を直接入力してください'));
  address.addEventListener('input',resolveCity);
  $('post-photo').addEventListener('change',e => {
    photo=null; $('photo-preview').hidden=true;
    const file=e.target.files[0]; if (!file) return;
    if (!file.type.startsWith('image/')) { e.target.value=''; toast('画像を選択してください'); return; }
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=() => {
      const scale=Math.min(1,1600/Math.max(img.width,img.height)), canvas=document.createElement('canvas');
      canvas.width=Math.round(img.width*scale); canvas.height=Math.round(img.height*scale);
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => { if (!blob) return; photo=blob; $('photo-preview').src=canvas.toDataURL('image/jpeg',.82); $('photo-preview').hidden=false; },'image/jpeg',.82);
    };
    img.onerror=() => { URL.revokeObjectURL(url); toast('写真を読み込めませんでした'); };
    img.src=url;
  });
  $('post-form').addEventListener('submit',async e => {
    e.preventDefault();
    if (!ready) { toast('共有機能の接続設定が必要です'); return; }
    if (!photo || !title.value.trim()) { toast('場所名と写真を入力してください'); return; }
    if (!address.value) suggest(); else resolveCity();
    const button=e.target.querySelector('[type=submit]'); button.disabled=true;
    let path;
    try {
      const user=(await ensureSession()).user;
      path=user.id+'/'+crypto.randomUUID()+'.jpg';
      error(await client.storage.from('okatri-photos').upload(path,photo,{contentType:'image/jpeg'}));
      const tags=$('post-tags').value.split(/[、,，\s#]+/).filter(Boolean).slice(0,8);
      error(await client.from('okatri_posts').insert({owner_id:user.id,title:title.value.trim(),address:address.value.trim(),city:city.value,description:$('post-description').value.trim(),tags,photo_path:path,author:$('post-author').value.trim() || '旅人'}));
      path=null;
      e.target.reset(); photo=null; $('photo-preview').hidden=true; dialog.classList.remove('open');
      toast('投稿を公開しました'); await refresh();
    } catch (err) {
      if (path) await client.storage.from('okatri-photos').remove([path]);
      report(err);
    } finally { button.disabled=false; }
  });
  const login=document.createElement('form');
  login.id='admin-login'; login.className='admin-form';
  login.innerHTML='<div class="field"><label for="admin-email">管理者メール</label><input id="admin-email" type="email" required autocomplete="username"></div><div class="field"><label for="admin-password">パスワード</label><input id="admin-password" type="password" required autocomplete="current-password"></div><button class="button pink" type="submit">管理者としてログイン</button>';
  $('book-form').before(login);
  const logout=document.createElement('button'); logout.id='admin-logout'; logout.className='button secondary'; logout.textContent='ログアウト'; login.after(logout);
  login.addEventListener('submit',async e => {
    e.preventDefault(); if (!ready) { toast('共有機能の接続設定が必要です'); return; }
    try {
      session=error(await client.auth.signInWithPassword({email:$('admin-email').value,password:$('admin-password').value})).session;
      $('admin-password').value='';
      if (!admin()) { error(await client.auth.signOut()); session=null; throw new Error('Admin required'); }
      await refresh(); toast('管理者としてログインしました');
    } catch (err) { report(err); renderAdmin(); }
  });
  logout.addEventListener('click',async () => {
    try { error(await client.auth.signOut()); session=null; await refresh(); toast('ログアウトしました'); }
    catch(err) { report(err); }
  });
  $('book-form').addEventListener('submit',async e => {
    e.preventDefault(); if (!admin()) return;
    const ids=[...e.target.querySelectorAll('[name=spotIds]:checked')].map(x=>x.value);
    if (!ids.length) { toast('スポットを1か所以上選んでください'); return; }
    try {
      error(await client.from('okatri_books').insert({id:crypto.randomUUID(),title:$('book-title').value.trim(),description:$('book-description').value.trim(),spot_ids:ids}));
      e.target.reset(); await refresh(); toast('御朱印帳を作成しました');
    } catch(err) { report(err); }
  });
  async function checkIn(book,spot) {
    if (!ready || !navigator.geolocation) { toast('接続設定または位置情報を確認してください'); return; }
    toast('現在地を確認しています');
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        await ensureSession();
        error(await client.rpc('okatri_check_in',{p_book:book,p_spot:spot,p_lat:pos.coords.latitude,p_lng:pos.coords.longitude}));
        await refresh(); toast('チェックインが完了しました');
      } catch(err) { if (err.message === 'Too far from spot') toast('対象スポットの近くでお試しください。'); else report(err); }
    },() => toast('現在地を取得できませんでした'),{enableHighAccuracy:true,timeout:12000,maximumAge:0});
  }
  document.addEventListener('click',async e => {
    const p=e.target.closest('[data-open-post]'); if (p) detail(p.dataset.openPost);
    const b=e.target.closest('[data-open-book]'); if (b) { selectedBook=b.dataset.openBook; renderBooks(); $('book-detail').scrollIntoView({behavior:'smooth'}); }
    const c=e.target.closest('[data-checkin]'); if (c) checkIn(c.dataset.book,c.dataset.checkin);
    const code=e.target.closest('[data-save-code]');
    if (code && admin()) {
      const input=document.querySelector(`[data-code-value="${CSS.escape(code.dataset.saveCode)}"]`), value=input.value.trim();
      if (!value) { toast('コードを入力してください'); return; }
      try { error(await client.rpc('okatri_set_spot_code',{p_spot_id:code.dataset.saveCode,p_code_hash:await hashCode(value)})); input.value=''; toast('スポットコードを保存しました'); }
      catch(err) { report(err); }
    }
    const d=e.target.closest('[data-delete-book]');
    if (d && admin() && confirm('この御朱印帳を削除しますか？')) {
      try { error(await client.from('okatri_books').delete().eq('id',d.dataset.deleteBook)); await refresh(); toast('削除しました'); }
      catch(err) { report(err); }
    }
  });
  document.querySelectorAll('.notice-list button').forEach((b,i) => b.addEventListener('click', () => switchScreen(i ? 'books' : 'feed')));
  renderAdmin(); initialize();
})();
