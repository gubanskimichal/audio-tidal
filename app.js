'use strict';
const $=i=>document.getElementById(i),API='https://openapi.tidal.com/v2',REDIR=location.origin+location.pathname.replace(/index\.html$/,'');
const msg=t=>$('msg').textContent=t,store=localStorage;
let tracks=[],cur=null,loading=false,fields='';
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const rnd=()=>b64(crypto.getRandomValues(new Uint8Array(48)));
async function login(){const id=$('cid').value.trim();if(!id)return msg('Wklej Client ID.');store.setItem('tdl_cid',id);
 const v=rnd(),s=rnd();sessionStorage.setItem('tdl_v',v);sessionStorage.setItem('tdl_s',s);
 const ch=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
 location.href='https://login.tidal.com/authorize?'+new URLSearchParams({response_type:'code',client_id:id,redirect_uri:REDIR,scope:'collection.read',code_challenge_method:'S256',code_challenge:ch,state:s})}
async function token(body){const r=await fetch('https://auth.tidal.com/v1/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error('logowanie: '+r.status+' '+(j.error_description||j.error||''));
 store.setItem('tdl_tok',JSON.stringify({a:j.access_token,r:j.refresh_token||body.refresh_token,exp:Date.now()+(j.expires_in-60)*1000}))}
async function access(){let t=JSON.parse(store.getItem('tdl_tok')||'null');if(!t)throw new Error('nie zalogowano');
 if(Date.now()>t.exp){await token({grant_type:'refresh_token',refresh_token:t.r,client_id:store.getItem('tdl_cid')});t=JSON.parse(store.getItem('tdl_tok'))}return t.a}
async function api(path,tries=0){const r=await fetch(path.startsWith('http')?path:API+path,{headers:{Authorization:'Bearer '+await access(),Accept:'application/vnd.api+json'}});
 if(r.status===429&&tries<5){await new Promise(ok=>setTimeout(ok,1000*(+r.headers.get('Retry-After')||2**tries)));return api(path,tries+1)}
 if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error('TIDAL '+r.status+' '+(j.errors?.[0]?.detail||''))}return r.json()}
// Czas w formacie ISO 8601, np. PT2M58S
const secs=d=>{const m=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(d||'');return m?(+m[1]||0)*3600+(+m[2]||0)*60+Math.round(+m[3]||0):0};
const mmss=s=>s?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'–:––';
// adres następnej strony bywa podany bez „/v2”
const nextUrl=n=>!n?null:n.startsWith('http')?n:API+n.replace(/^\/v2/,'');
async function details(ids,added){const p=new URLSearchParams({include:'artists'});ids.forEach(i=>p.append('filter[id]',i));
 const j=await api('/tracks?'+p),names=new Map((j.included||[]).filter(x=>x.type==='artists').map(x=>[x.id,x.attributes?.name]));
 const by=new Map((j.data||[]).map(t=>[t.id,t]));if(!fields&&j.data?.[0])fields=Object.keys(j.data[0].attributes||{}).join(', ');
 for(const id of ids){const t=by.get(id),a=t?.attributes||{};
  tracks.push({id,added:added.get(id)||'',title:t?a.title+(a.version?' ('+a.version+')':''):'(utwór niedostępny)',artist:(t?.relationships?.artists?.data||[]).map(x=>names.get(x.id)).filter(Boolean).join(', '),dur:secs(a.duration),bpm:a.bpm||null})}}
async function load(){if(loading)return;loading=true;tracks=[];render();
 try{let url='/userCollectionTracks/me/relationships/items?sort=-addedAt';
  let pend=[],added=new Map();
  while(url){const j=await api(url);for(const d of j.data||[])if(d.type==='tracks'){pend.push(d.id);added.set(d.id,d.meta?.addedAt)}
   url=nextUrl(j.links?.next);
   while(pend.length>=20||(!url&&pend.length)){await details(pend.splice(0,20),added);msg('Pobrano: '+tracks.length+'…');render()}}
  const n=tracks.filter(t=>t.bpm).length;msg('Ulubione utwory: '+tracks.length+'. BPM z katalogu TIDAL ma '+n+' z nich.'+(n?'':' Pola przysłane przez TIDAL: '+fields+'.'))
 }catch(e){msg('Błąd – '+e.message)}loading=false;render()}
function view(){const q=$('q').value.toLowerCase(),lo=+$('min').value||0,hi=+$('max').value||0,s=$('sort').value;
 const v=tracks.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(q)&&(!lo||t.bpm>=lo)&&(!hi||(t.bpm&&t.bpm<=hi)));
 if(s!=='added')v.sort((a,b)=>s==='bpm'?(a.bpm||1e9)-(b.bpm||1e9):s==='dur'?a.dur-b.dur:a[s].localeCompare(b[s],'pl'));return v}
function render(){const ul=$('list');ul.textContent='';for(const t of view()){const li=document.createElement('li');li.dataset.id=t.id;if(t.id===cur)li.className='on';
  const a=document.createElement('span');a.className='t';a.textContent=t.title;const s=document.createElement('small');s.textContent=t.artist;a.append(document.createElement('br'),s);
  const m=document.createElement('span');m.className='m';m.textContent=mmss(t.dur);m.append(document.createElement('br'),t.bpm?Math.round(t.bpm)+' BPM':'– BPM');const o=document.createElement('a'),w='https://tidal.com/track/'+encodeURIComponent(t.id);o.textContent='TIDAL ↗';o.title='Otwórz cały utwór w TIDAL';o.style.cssText='align-self:center;border:1px solid #444;border-radius:8px;padding:6px 8px;text-decoration:none;white-space:nowrap';if(/Android/i.test(navigator.userAgent))o.href='intent://'+w.slice(8)+'#Intent;scheme=https;package=com.aspiro.tidal;S.browser_fallback_url='+encodeURIComponent(w)+';end';else{o.href=w;o.target='_blank';o.rel='noopener'}o.className='go';const b=document.createElement('button');b.textContent='30 s';b.title='Podgląd 30 sekund w aplikacji';b.style.cssText='align-self:center;padding:6px 8px;white-space:nowrap';li.append(a,m,b,o);ul.append(li)}}
$('list').onclick=e=>{const li=e.target.closest('li');if(!li||e.target.closest('a'))return;if(!e.target.closest('button')){cur=li.dataset.id;const o=li.querySelector('a.go');o.click();render();return}cur=li.dataset.id;const f=document.createElement('iframe');f.src='https://embed.tidal.com/tracks/'+encodeURIComponent(cur);f.allow='encrypted-media; autoplay; clipboard-write';f.title='Odtwarzacz TIDAL';$('player').replaceChildren(f);$('player').hidden=false;render()};
for(const i of['q','min','max','sort'])$(i).oninput=render;
$('login').onclick=login;$('reload').onclick=load;
$('out').onclick=()=>{store.removeItem('tdl_tok');location.href=REDIR};
(async()=>{$('redir').textContent=REDIR;$('cid').value=store.getItem('tdl_cid')||'';
 const p=new URLSearchParams(location.search);
 if(p.has('code')||p.has('error')){history.replaceState(null,'',REDIR);
  try{if(p.has('error'))throw new Error(p.get('error_description')||p.get('error'));
   if(p.get('state')!==sessionStorage.getItem('tdl_s'))throw new Error('niezgodny stan logowania, spróbuj ponownie');
   await token({grant_type:'authorization_code',code:p.get('code'),redirect_uri:REDIR,client_id:store.getItem('tdl_cid'),code_verifier:sessionStorage.getItem('tdl_v')})
  }catch(e){msg('Błąd – '+e.message)}}
 const ok=!!store.getItem('tdl_tok');$('setup').hidden=ok;$('tools').hidden=!ok;if(ok)load()})();
