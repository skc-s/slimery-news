"use strict";
/* スライムリー PWA
   データは data.json を読むだけ。サーバー側cronが data.json を差し替えれば更新できる。
   保存・既読・設定は localStorage（端末内のみ）。 */
const GENRE_META = {
  mobile:{color:"#a8d8f0",accessory:"star"}, pc:{color:"#cfc4f0",accessory:"glasses"},
  gadget:{color:"#f5d9a0",accessory:"bulb"}, game:{color:"#d3b8f0",accessory:"band"},
  anime:{color:"#f7c3d4",accessory:"heart"}, manga:{color:"#f2ead8",accessory:"ink"},
  sports:{color:"#9ed8a8",accessory:"star"}, movie:{color:"#b8a8e8",accessory:"glasses"},
  music:{color:"#f8b8c8",accessory:"heart"}, entertainment:{color:"#ffd28a",accessory:"bulb"},
  food:{color:"#ffb59e",accessory:"band"}, travel:{color:"#8ac8e8",accessory:"star"},
  fashion:{color:"#e8b8d8",accessory:"heart"}, pet:{color:"#c8e8b8",accessory:"bulb"},
  car:{color:"#b8c8d8",accessory:"band"}, hobby:{color:"#d8c8f0",accessory:"star"},
  life:{color:"#e8d8b8",accessory:"ink"}
};
const FONTS=[["xsmall","極小"],["small","小"],["standard","標準"],["large","大"],["xlarge","特大"]];
const BGS=[["white","白"],["black","黒"],["gradient","グラデーション"]];
const PALETTE=["#b8ecd2","#a8d8f0","#f7c3d4","#f5d9a0","#cfc4f0","#f2ead8","#ffb59e"];
const BATCH=6, AD_INTERVAL=6; // 自社広告は6件ごと（PRカードを1件はさむ）
/* 自社広告（5つをローテーション）。別タブで開くのでスライムリーから離れない。 */
const HOUSE_ADS=[
 {title:"モンスターズゴッド",text:"モンスターを育成・配合して、自分だけの最強モンスターを目指す育成ゲーム。",url:"https://monsters-god.app20261208.workers.dev/",icon:"https://monsters-god.app20261208.workers.dev/icons/icon-192.png"},
 {title:"ぷにっと全消し！パズるんだ",text:"一手でぜんぶ消す、モンスター集めパズル。",url:"https://pazurunda.app20261208.workers.dev/",icon:"https://pazurunda.app20261208.workers.dev/icons/icon-192.png"},
 {title:"ショートゲーム ぽよっとスライム",text:"スワイプするだけ。10〜15秒のミニゲーム42個。直感的な簡単操作で誰でも楽しく遊べちゃう！",url:"https://skc-s.github.io/Short-Game-Poyotto-Slime/",icon:"https://skc-s.github.io/Short-Game-Poyotto-Slime/assets/icon-192.png"},
 {title:"Free App Store",text:"無料のゲームと便利アプリをまとめたストア。",url:"https://skc-s.github.io/Free-App-Store/",icon:"https://skc-s.github.io/Free-App-Store/icons/icon-192.png"},
 {title:"ぐるっと捕獲！ほしのかけらモンスターズ",text:"ぐるっと捕獲して、配合して育てるモンスター育成RPG。",url:"https://hoshimon.app20261208.workers.dev/",icon:"https://hoshimon.app20261208.workers.dev/icon-192.png"},
];
const store={get(k,d){try{const v=localStorage.getItem("slimery:"+k);return v?JSON.parse(v):d}catch{return d}},
             set(k,v){try{localStorage.setItem("slimery:"+k,JSON.stringify(v))}catch{}}};
let DATA=null, genre="all", shown=0, order=null;
let saved=store.get("saved",[]);           // 保存した話題オブジェクト配列
let seen=new Set(store.get("seen",[]));    // 既読 sourceUrl
let hidden=new Set(store.get("hidden",[])); // 「減らす」で隠した sourceUrl
let muted=store.get("muted",{});           // 減らす回数 {genre:{},source:{}} 並び順ペナルティ
let settings=Object.assign({font:"small",bg:"white",visible:null,iconColor:"#b8ecd2"},store.get("settings",{}));
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function slimeSVG(color,accessory){
  const acc={star:'<path d="M70 18l2.4 5 5.5.7-4 3.8 1 5.4-4.9-2.7-4.9 2.7 1-5.4-4-3.8 5.5-.7z" fill="#ffd94d"/>',
    glasses:'<g fill="none" stroke="#5a6b62" stroke-width="3"><circle cx="38" cy="56" r="11"/><circle cx="62" cy="56" r="11"/><path d="M49 56h2"/></g>',
    bulb:'<circle cx="72" cy="24" r="8" fill="#ffe28a" stroke="#e0a83c" stroke-width="2.5"/>',
    band:'<path d="M18 44a34 30 0 0 1 64 0l-6 3a28 24 0 0 0-52 0z" fill="#7a5fd0"/>',
    heart:'<path d="M70 30c-6-8-18-2-14 7 2 5 8 8 14 12 6-4 12-7 14-12 4-9-8-15-14-7z" fill="#ff7fa5"/>',
    ink:'<path d="M72 16c5 7 8 11 8 16a8 8 0 1 1-16 0c0-5 3-9 8-16z" fill="#3a3f4a"/>'}[accessory]||"";
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <ellipse cx="36" cy="90" rx="9" ry="5" fill="${color}"/><ellipse cx="64" cy="90" rx="9" ry="5" fill="${color}"/>
    <path d="M50 14c22 0 36 18 36 40 0 20-14 34-36 34S14 74 14 54c0-22 14-40 36-40z" fill="${color}"/>
    <path d="M50 16c0-7 4-11 10-12-1 7-4 11-10 12zM50 16c0-7-4-11-10-12 1 7 4 11 10 12z" fill="#5cc98a"/>
    <circle cx="38" cy="56" r="3.6" fill="#2c3a33"/><circle cx="62" cy="56" r="3.6" fill="#2c3a33"/>
    <path d="M44 66q6 5 12 0" fill="none" stroke="#2c3a33" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="27" cy="66" rx="7" ry="4.4" fill="#ffb59e" opacity=".85"/><ellipse cx="73" cy="66" rx="7" ry="4.4" fill="#ffb59e" opacity=".85"/>
    ${acc}</svg>`;
}
function timeLabel(t){
  const d=t.publishedAt||t.editionDate; if(!d) return "以前";
  const days=Math.floor((Date.now()-new Date(d+"T00:00:00+09:00"))/86400000);
  return days<=0?"今日":days===1?"昨日":days===2?"2日前":days===3?"3日前":"以前";
}
function hash(s){let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h}
/* Wikimediaの直接サムネイルURLを作る。Special:FilePath はリダイレクトで遅いため使わない。
   形式: thumb.wikimedia.org/.../thumb/<md5先頭1文字>/<md5先頭2文字>/<ファイル名>/<幅>px-<ファイル名>
   幅は500px(標準幅。480pxは500pxに丸められるため、最初から500pxを指定する) */
function md5hex(str){
  function rol(v,a){return (v<<a)|(v>>>(32-a));}
  function add(x,y){var l=(x&0xFFFF)+(y&0xFFFF),m=(x>>16)+(y>>16)+(l>>16);return (m<<16)|(l&0xFFFF);}
  function f(x,y,z){return (x&y)|((~x)&z);}
  function g(x,y,z){return (x&z)|(y&(~z));}
  function h(x,y,z){return x^y^z;}
  function ii(x,y,z){return y^(x|(~z));}
  var s=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var K=[];for(var n=0;n<64;n++)K[n]=Math.floor(Math.abs(Math.sin(n+1))*0x100000000)>>>0;
  var bytes=[];for(var j=0;j<str.length;j++){var c=str.charCodeAt(j);
    if(c<128)bytes.push(c);
    else if(c<2048){bytes.push(0xC0|(c>>6),0x80|(c&63));}
    else if(c<55296||c>=57344){bytes.push(0xE0|(c>>12),0x80|((c>>6)&63),0x80|(c&63));}
    else{j++;var c2=str.charCodeAt(j);var cp=0x10000+(((c&1023)<<10)|(c2&1023));
      bytes.push(0xF0|(cp>>18),0x80|((cp>>12)&63),0x80|((cp>>6)&63),0x80|(cp&63));}}
  var bitLen=bytes.length*8;
  bytes.push(0x80);
  while(bytes.length%64!==56)bytes.push(0);
  for(var b=0;b<8;b++)bytes.push((bitLen/Math.pow(2,b*8))&255);
  var a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
  for(var off=0;off<bytes.length;off+=64){
    var M=[];for(var w=0;w<16;w++)M[w]=bytes[off+w*4]|(bytes[off+w*4+1]<<8)|(bytes[off+w*4+2]<<16)|(bytes[off+w*4+3]<<24);
    var A=a0,B=b0,C=c0,D=d0;
    for(var r=0;r<64;r++){
      var fn,idx;
      if(r<16){fn=f;idx=r;}else if(r<32){fn=g;idx=(5*r+1)%16;}else if(r<48){fn=h;idx=(3*r+5)%16;}else{fn=ii;idx=(7*r)%16;}
      var newB=add(rol(add(A,add(add(fn(B,C,D),M[idx]),K[r])),s[r]),B);
      A=D;D=C;C=B;B=newB;
    }
    a0=add(a0,A);b0=add(b0,B);c0=add(c0,C);d0=add(d0,D);
  }
  function hex(v){var o="";for(var k=0;k<4;k++)o+=("0"+((v>>(k*8))&255).toString(16)).slice(-2);return o;}
  return hex(a0)+hex(b0)+hex(c0)+hex(d0);
}
function thumbUrl(file,width){
  var name=String(file).replace(/ /g,"_");
  var hh=md5hex(name);
  var enc=encodeURIComponent(name);
  return "https://thumb.wikimedia.org/wikipedia/commons/thumb/"+hh[0]+"/"+hh.slice(0,2)+"/"+enc+"/"+width+"px-"+enc;
}
function fileFromSpecial(u){
  var m=String(u||"").match(/Special:FilePath\/([^?]+)/);
  if(!m) return null;
  try{ return decodeURIComponent(m[1]); }catch(e){ return m[1]; }
}
function imageFor(t){
  if(t.image&&t.image.url){
    var f=fileFromSpecial(t.image.url);
    if(f) return Object.assign({},t.image,{url:thumbUrl(f,500),fallback:t.image.url});
    return t.image;
  }
  const list=(DATA.defaultImages||{})[t.category]||[];
  if(!list.length) return null;
  const d=list[hash(t.sourceUrl)%list.length];
  return {url:thumbUrl(d.file,500),
          fallback:"https://commons.wikimedia.org/wiki/Special:FilePath/"+encodeURIComponent(d.file)+"?width=640",
          credit:d.credit,license:d.license,generic:true,
          pageUrl:"https://commons.wikimedia.org/wiki/File:"+encodeURIComponent(d.file)};
}
const isSaved=t=>saved.some(s=>s.sourceUrl===t.sourceUrl);
/* 保存済み設定に廃止ジャンル等が残っていても壊れないよう、現行ジャンルだけに絞る */
function visibleKeys(){
  const keys=DATA.categories.map(c=>c.key);
  const vis=(settings.visible||keys).filter(k=>keys.includes(k));
  return vis.length?vis:keys;
}
function houseAdHTML(ad){
  return `<article class="card houseAd">
   <div class="leftCol"><a class="houseAdIcon" href="${esc(ad.url)}" target="_blank" rel="noopener"><img src="${esc(ad.icon)}" alt="" loading="lazy"></a></div>
   <div class="mainCol">
     <div class="meta"><span class="tag">おすすめ</span><span class="tag adBadge">PR</span></div>
     <p class="adTitle">${esc(ad.title)}</p>
     <p class="headline">${esc(ad.text)}</p>
     <a class="adBtn" href="${esc(ad.url)}" target="_blank" rel="noopener">開く</a>
   </div></article>`;
}
function cardHTML(t,i){
  const meta=GENRE_META[t.category]||{color:"#b8ecd2"};
  const label=(DATA.categories.find(c=>c.key===t.category)||{}).label||t.category;
  const img=imageFor(t);
  /* 最初の3件は開いた画面に見えるので即読み込み(eager)。それ以外は遅延読み込み(lazy) */
  const eager=i<3;
  const imgAttrs=eager?'loading="eager" fetchpriority="high"':'loading="lazy"';
  return `<article class="card" data-url="${esc(t.sourceUrl)}">
   <div class="leftCol"><div class="genreSlime">${slimeSVG(meta.color,meta.accessory)}</div>
     <div class="leftSpacer"></div>
     <button class="pill hideBtn" title="この記事の表示を減らす">減らす</button>
     <button class="pill saveBtn ${isSaved(t)?"saved":""}">${isSaved(t)?"保存済":"保存"}</button>
     <button class="pill shareBtn">シェア</button></div>
   <div class="mainCol">
     <div class="meta"><span>${esc(label)}</span><span>${timeLabel(t)}</span>
       ${t.hot||t.priority>=80?'<span class="hotBadge">🔥 話題</span>':""}
       ${t.tag?`<span class="tag">${esc(t.tag)}</span>`:""}</div>
     <p class="body">${esc(t.summary)}</p>
     <button class="expand">さらに表示</button>
     <p class="headline">${esc(t.headline)}</p>
     <a class="source" href="${esc(t.sourceUrl)}" target="_blank" rel="noopener">${esc(t.sourceName||t.sourceUrl)}</a>
     ${img?`<figure><img ${imgAttrs} decoding="async" src="${esc(img.url)}" alt="" ${img.fallback?`data-fb="${esc(img.fallback)}"`:""}
        onerror="if(this.dataset.fb&&!this.dataset.fbTried){this.dataset.fbTried='1';this.src=this.dataset.fb;}else{this.closest('figure').remove();}">
       <figcaption>${img.generic?"イメージ画像":"画像"}: ${esc(img.credit||"")} / ${esc(img.license||"")}
       ${img.pageUrl?`・<a href="${esc(img.pageUrl)}" target="_blank" rel="noopener">Wikimedia Commons</a>`:""}</figcaption></figure>`:""}
   </div></article>`;
}
function topicTime(t){const d=t.publishedAt||t.editionDate;const v=d?Date.parse(d+"T00:00:00+09:00"):0;return isNaN(v)?0:v;}
function visibleTopics(){
  const vis=visibleKeys();
  const seenUrls=new Set();
  let list=[...DATA.topics,...(DATA.pool||[])].filter(t=>{
    if(!vis.includes(t.category)||hidden.has(t.sourceUrl)||seenUrls.has(t.sourceUrl))return false;
    seenUrls.add(t.sourceUrl);return true;});
  if(genre!=="all") list=list.filter(t=>t.category===genre);
  if(order){const rank=new Map(order.map((u,i)=>[u,i]));
    list.sort((a,b)=>(rank.get(a.sourceUrl)??1e9)-(rank.get(b.sourceUrl)??1e9));}
  else list.sort((a,b)=>{
    const sa=seen.has(a.sourceUrl)?1:0, sb=seen.has(b.sourceUrl)?1:0;
    if(sa!==sb) return sa-sb;                       // 未読が絶対に上
    const pa=(muted.genre?.[a.category]||0)*6+(muted.source?.[a.sourceName]||0)*4;
    const pb=(muted.genre?.[b.category]||0)*6+(muted.source?.[b.sourceName]||0)*4;
    const scoreA=(a.priority||0)-pa, scoreB=(b.priority||0)-pb;
    const dayA=Math.floor(topicTime(a)/86400000), dayB=Math.floor(topicTime(b)/86400000);
    if(dayA!==dayB) return dayB-dayA;               // 新しい日付が上
    return scoreB-scoreA;});                        // 同日は話題度（減らす分を引く）
  return list;
}
function renderFeed(reset=true){
  if(reset) shown=0;
  const list=visibleTopics();
  const slice=list.slice(0,shown+BATCH); shown=slice.length;
  let html="";
  slice.forEach((t,i)=>{
    html+=cardHTML(t,i);
    if((i+1)%AD_INTERVAL===0){ // 6件ごとに自社広告を1件（最初の画面は話題だけ）
      const ad=HOUSE_ADS[Math.floor((i+1)/AD_INTERVAL-1)%HOUSE_ADS.length];
      html+=houseAdHTML(ad);
    }
  });
  $("#feed").innerHTML=slice.length?html:'<div class="empty">このジャンルの話題はまだないよ</div>';
  $("#siteFooter").hidden=shown<list.length;
  bindCards($("#feed"));
  prefetchNextBatch();
}
/* 先読み: 次の1バッチ分(6件)の画像だけを、描画が落ち着いてから読み込む。
   new Image() で読ませるだけで、SWの画像キャッシュ(slimery-img-v1)に残るので、
   スクロールで次のバッチが出るときはキャッシュからすぐ表示される。
   最初の画面の読み込みを邪魔しないよう、アイドル時(なければ1秒後)に実行する。
   データ節約モード(省データ/低速回線)では先読みしない。 */
const prefetched=new Set();
function prefetchNextBatch(){
  const conn=navigator.connection;
  if(conn&&(conn.saveData||/^(slow-2g|2g)$/.test(conn.effectiveType||""))) return;
  const list=visibleTopics();
  if(shown>=list.length) return; // 次のバッチがない
  const run=()=>{
    list.slice(shown,shown+BATCH).forEach(t=>{
      const img=imageFor(t);
      if(!img||!img.url||prefetched.has(img.url)) return;
      prefetched.add(img.url);
      const im=new Image(); im.decoding="async"; im.src=img.url;
    });
  };
  if("requestIdleCallback" in window) requestIdleCallback(run,{timeout:2000});
  else setTimeout(run,1000);
}
function bindCards(root){
  root.querySelectorAll(".card").forEach(card=>{
    if(card.classList.contains("houseAd"))return; // 自社広告は話題カードではない
    const url=card.dataset.url;
    const topic=[...DATA.topics,...(DATA.pool||[]),...saved].find(t=>t.sourceUrl===url);
    const body=card.querySelector(".body"), ex=card.querySelector(".expand");
    const toggle=()=>{body.classList.toggle("open");ex.textContent=body.classList.contains("open")?"折りたたむ":"さらに表示";};
    body.addEventListener("click",()=>{if(!window.getSelection().toString())toggle();});
    ex.addEventListener("click",toggle);
    card.querySelector(".hideBtn").addEventListener("click",()=>{
      hidden.add(url);store.set("hidden",[...hidden].slice(-500));
      muted.genre=muted.genre||{};muted.source=muted.source||{};
      muted.genre[topic.category]=(muted.genre[topic.category]||0)+1;
      if(topic.sourceName)muted.source[topic.sourceName]=(muted.source[topic.sourceName]||0)+1;
      store.set("muted",muted);
      card.remove();toast("この記事を減らしたよ");
    });
    card.querySelector(".saveBtn").addEventListener("click",e=>{
      if(isSaved(topic)){saved=saved.filter(s=>s.sourceUrl!==url);}
      else saved=[topic,...saved];
      store.set("saved",saved);
      e.currentTarget.classList.toggle("saved",isSaved(topic));
      e.currentTarget.textContent=isSaved(topic)?"保存済":"保存";
      toast(isSaved(topic)?"保存したよ":"保存を取り消したよ");
    });
    card.querySelector(".shareBtn").addEventListener("click",async()=>{
      const data={title:topic.headline,text:topic.headline,url:topic.sourceUrl};
      try{if(navigator.share)await navigator.share(data);
          else{await navigator.clipboard.writeText(topic.headline+"\n"+topic.sourceUrl);toast("コピーしたよ");}}
      catch{}
    });
    new IntersectionObserver((es,o)=>{if(es[0].isIntersecting){seen.add(url);store.set("seen",[...seen]);o.disconnect();}},
      {threshold:.6}).observe(card);
  });
}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");
  clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("show"),1800);}
let refreshing=false;
async function rotateUnread(){ // 更新: 本当に取り直して未読群へ
  if(refreshing)return; refreshing=true;
  const spin=$("#refreshSpin"); spin.hidden=false;
  const before=new Set([...(DATA?.topics||[]),...(DATA?.pool||[])].map(t=>t.sourceUrl));
  try{
    const res=await fetch("data.json?t="+Date.now(),{cache:"no-store"});
    if(res.ok){DATA=await res.json();}
    if("serviceWorker" in navigator){const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update();}
  }catch{}
  order=null;genre=genre;renderTabs();
  $("#scroller").scrollTo({top:0,behavior:"smooth"});
  renderFeed();
  const list=visibleTopics();
  const unread=list.filter(t=>!seen.has(t.sourceUrl)).length;
  const fresh=list.filter(t=>!before.has(t.sourceUrl)&&!seen.has(t.sourceUrl)).length;
  spin.hidden=true;refreshing=false;
  toast(fresh?`更新しました（新しい記事${fresh}件・未読${unread}件）`
             :unread?`更新しました（未読${unread}件を上に出したよ）`
             :"更新しました（新しい記事はまだないよ）");
}
function renderTabs(){
  const vis=visibleKeys();
  const tabs=[{key:"all",label:"すべて"},...DATA.categories.filter(c=>vis.includes(c.key))];
  $("#genreTabs").innerHTML=tabs.map(c=>
    `<button data-genre="${c.key}" class="${genre===c.key?"active":""}">${esc(c.label)}</button>`).join("");
  $("#genreTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>setGenre(b.dataset.genre));
}
function setGenre(g){genre=g;order=null;renderTabs();$("#scroller").scrollTop=0;renderFeed();}
function genreList(){const vis=visibleKeys();
  return ["all",...DATA.categories.map(c=>c.key).filter(k=>vis.includes(k))];}
function swipeGenre(dir){const list=genreList();let i=list.indexOf(genre)+dir;
  i=(i+list.length)%list.length;setGenre(list[i]);}
function applySettings(){
  document.body.dataset.font=settings.font;document.body.dataset.bg=settings.bg;
  $("#userIcon").innerHTML=slimeSVG(settings.iconColor);
  store.set("settings",settings);
}
function renderSettings(){
  $("#palette").innerHTML=PALETTE.map(c=>`<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("");
  $("#palette").querySelectorAll("button").forEach(b=>b.onclick=()=>{
    settings.iconColor=b.dataset.c;applySettings();});
  $("#fontSeg").innerHTML=FONTS.map(([k,l])=>`<button data-k="${k}" class="${settings.font===k?"active":""}">${l}</button>`).join("");
  $("#fontSeg").querySelectorAll("button").forEach(b=>b.onclick=()=>{settings.font=b.dataset.k;applySettings();renderSettings();});
  $("#bgSeg").innerHTML=BGS.map(([k,l])=>`<button data-k="${k}" class="${settings.bg===k?"active":""}">${l}</button>`).join("");
  $("#bgSeg").querySelectorAll("button").forEach(b=>b.onclick=()=>{settings.bg=b.dataset.k;applySettings();renderSettings();});
  const vis=visibleKeys();
  $("#genreChecks").innerHTML=DATA.categories.map(c=>
    `<label>${esc(c.label)}<input type="checkbox" data-k="${c.key}" ${vis.includes(c.key)?"checked":""}></label>`).join("");
  $("#genreChecks").querySelectorAll("input").forEach(ch=>ch.onchange=()=>{
    let v=DATA.categories.map(c=>c.key).filter(k=>
      $("#genreChecks").querySelector(`input[data-k="${k}"]`).checked);
    if(!v.length){ch.checked=true;toast("最低1つは表示してね");return;}
    settings.visible=v;applySettings();renderTabs();renderFeed();});
}
const INFO={
 notes:["注意書き","話題の要約は自動生成で、間違いを含むことがあります。正確な内容は出典元の記事で確認してください。噂・リークは未確定情報です。価格・発売日・キャンペーン条件は変わることがあります。"],
 license:["画像ライセンス","画像はWikimedia Commons等、商用利用可ライセンス（CC0 / CC BY / CC BY-SA / Public domain）が確認できるものだけを使い、各カードに作者・ライセンス・出典リンクを表示します。作品そのものではない画像は「イメージ画像」と表示します。生成画像・記事本文画像・OGP画像の転載はしません。"],
 source:["出典について","見出しと要約は出典記事をもとに書き直したもので、記事本文の転載ではありません。出典名をタップすると元記事を開けます。"],
 howto:["使い方・更新について","横スワイプでジャンル切替、本文タップで展開、引っ張って更新で未読を上に出します（再収集はしません）。話題データは data.json を差し替えることで更新されます。更新日時は表示しません。記事の時刻は今日／昨日／2日前／3日前／以前で表示します。"]};
function showOverlay(id){["searchView","savedView","settingsView","infoView"].forEach(v=>$("#"+v).hidden=v!==id);}
async function init(){
  DATA=await (await fetch("data.json",{cache:"no-cache"})).json();
  const validKeys=DATA.categories.map(c=>c.key);
  if(settings.visible){settings.visible=settings.visible.filter(k=>validKeys.includes(k));
    if(!settings.visible.length)settings.visible=null;}
  saved=saved.filter(t=>validKeys.includes(t.category));store.set("saved",saved);
  if(genre!=="all"&&!validKeys.includes(genre))genre="all";
  applySettings();renderTabs();renderFeed();renderSettings();
  // 無限スクロール（sentinelは高さ0の空divのため、少し手前で発火させる）
  new IntersectionObserver(es=>{if(es[0].isIntersecting&&shown<visibleTopics().length)renderFeed(false);},{rootMargin:"300px"})
    .observe($("#sentinel"));
  // ヘッダーはページと一緒にスクロールする（JSでのtransform移動はカクつきと残像の原因になるため廃止）
  const sc=$("#scroller");
  // 横スワイプでジャンル切替 / 引っ張って更新
  let sx=0,sy=0,pulling=false;
  sc.addEventListener("touchstart",e=>{sx=e.touches[0].clientX;sy=e.touches[0].clientY;
    pulling=sc.scrollTop<=0;},{passive:true});
  sc.addEventListener("touchmove",e=>{if(pulling){const dy=e.touches[0].clientY-sy;
    $("#pullHint").style.height=(dy>10?Math.min(dy,44):0)+"px";}},{passive:true});
  sc.addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-sx,
    dy=e.changedTouches[0].clientY-sy;$("#pullHint").style.height="0";
    if(pulling&&dy>70&&Math.abs(dx)<60)rotateUnread();
    else if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.6)swipeGenre(dx<0?1:-1);},{passive:true});
  // 下タブ
  $("#bottomTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{
    $("#bottomTabs").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));
    const tab=b.dataset.tab;
    if(tab==="home"){showOverlay(null);sc.scrollTo({top:0,behavior:"smooth"});}
    if(tab==="refresh"){showOverlay(null);rotateUnread();}
    if(tab==="search"){showOverlay("searchView");$("#searchInput").focus();}
    if(tab==="saved"){showOverlay("savedView");
      $("#savedList").innerHTML=saved.length?saved.map(cardHTML).join(""):'<div class="empty">保存した話題はまだないよ</div>';
      bindCards($("#savedList"));}
    if(tab==="settings"){showOverlay("settingsView");renderSettings();}
  });
  document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>showOverlay(null));
  $("#userIcon").onclick=()=>{showOverlay("settingsView");renderSettings();};
  $("#colorPicker").oninput=e=>{settings.iconColor=e.target.value;applySettings();};
  $("#searchInput").addEventListener("input",e=>{
    const q=e.target.value.trim().toLowerCase();
    if(!q){$("#searchResults").innerHTML="";return;}
    const hits=[...DATA.topics,...(DATA.pool||[]),...saved].filter((t,i,a)=>
      a.findIndex(x=>x.sourceUrl===t.sourceUrl)===i &&
      (t.headline+t.summary+t.tag+t.sourceName).toLowerCase().includes(q));
    $("#searchResults").innerHTML=hits.length?hits.map(cardHTML).join(""):'<div class="empty">見つからなかったよ</div>';
    bindCards($("#searchResults"));});
  document.querySelectorAll("[data-info]").forEach(a=>a.onclick=e=>{e.preventDefault();
    const [title,body]=INFO[a.dataset.info];$("#infoTitle").textContent=title;
    $("#infoBody").textContent=body;showOverlay("infoView");});
  if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
}
init().catch(()=>{$("#feed").innerHTML='<div class="empty">データを読み込めなかったよ。data.json を確認してね</div>';});
