<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>ERP Bar & Kitchen</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<style>
:root{--bg:#f2f4f3;--sf:#fff;--ink:#16221f;--mu:#5d6b67;--ln:#d5dcd9;--ac:#0b5d55;--ac2:#e3efed;--bad:#b3261e;--bb:#fbe9e7;box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 "IBM Plex Sans",sans-serif;font-variant-numeric:tabular-nums}
header{background:var(--ac);padding:12px 16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
header b{font-size:17px;color:#fff}
button{font:inherit;cursor:pointer;border:1px solid var(--ln);background:var(--sf);color:var(--ink);border-radius:6px;padding:6px 12px}
#rf,#admin{background:transparent;border-color:rgba(255,255,255,.5);color:#fff}
#rf{margin-left:auto}
#admin.on{background:#f08a5d;border-color:#f08a5d;color:#16221f;font-weight:600}
#app{display:flex;min-height:100vh}
#sb{width:240px;flex:none;background:var(--ac);color:#fff;display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow-y:auto}
#sbh{padding:16px;border-bottom:1px solid rgba(255,255,255,.15);display:flex;flex-direction:column;gap:2px}
#sbh b{font-size:17px}#sbh span{font-size:12px;opacity:.75}
#nav{padding:8px 0}
#nav button{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;background:none;border:0;border-left:4px solid transparent;border-radius:0;color:#fff;padding:11px 16px}
#nav button:hover{background:rgba(255,255,255,.08)}
#nav button.on{background:rgba(255,255,255,.16);border-left-color:#f08a5d;font-weight:600}
#nav .sub button{padding-left:34px;font-size:14px}
#nav .ch{font-size:11px;opacity:.75}
#ct{flex:1;min-width:0}
header{position:sticky;top:0;z-index:5}
#mb,#ov{display:none}
main{max-width:920px;margin:0 auto;padding:16px}
h2{font-size:19px;margin:4px 0 12px}
h3{font-size:15px;margin:14px 0 6px}
.mu{color:var(--mu)}
.f{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px;align-items:flex-end}
label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--mu)}
input,select,textarea{font:inherit;color:var(--ink);background:var(--sf);border:1px solid var(--ln);border-radius:6px;padding:7px 9px;min-width:140px}
textarea{width:100%;box-sizing:border-box}
input.n{min-width:0;width:90px;text-align:right}
input:disabled{background:var(--ac2);color:var(--mu)}
button.p{background:var(--ac);color:#fff;border-color:var(--ac);font-weight:600;padding:8px 16px;margin-top:6px}
button.d{background:var(--bad);color:#fff;border-color:var(--bad)}
.sc{overflow:auto;max-height:min(62vh,560px);background:var(--sf);border:1px solid var(--ln);border-radius:8px;margin-bottom:12px;overscroll-behavior:contain}
table{border-collapse:collapse;width:100%}
th,td{padding:8px 12px;text-align:left;border-bottom:1px solid var(--ln);white-space:nowrap}
th{font-weight:600;font-size:13px;color:var(--mu);background:var(--ac2)}
.r{text-align:right}
/* Header melekat & kolom pertama (nama barang) tetap terlihat saat scroll kanan */
.sc th{position:sticky;top:0;z-index:3}
.sc th:first-child,.sc td:first-child:not([colspan]){position:sticky;left:0;z-index:2;background:var(--sf);box-shadow:1px 0 0 var(--ln)}
.sc th:first-child{z-index:4;background:var(--ac2)}
.sc tr.neg td:first-child:not([colspan]){background:var(--bb)}
tr.neg td{background:var(--bb);color:var(--bad)}
a{color:var(--ac)}
#m{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px;display:none;max-width:90%;z-index:1100}
#m.bad{background:var(--bad);color:#fff}
#mdl{display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:999;padding:20px;align-items:center;justify-content:center}
#mdl-c{background:#fff;width:100%;max-width:800px;border-radius:8px;display:flex;flex-direction:column;max-height:90vh}
#mdl-h{padding:16px;display:flex;justify-content:space-between;align-items:center;background:var(--ac);color:#fff;border-radius:8px 8px 0 0}
#mdl-t{margin:0;font-size:16px}
#mdl-cls{border:none;background:none;font-size:24px;color:#fff;line-height:1}
#mdl-b{padding:16px;overflow-y:auto;flex:1}

/* ===== v4.1: komponen umum ===== */
input,select,textarea{box-sizing:border-box}
.info{background:var(--ac2);border:1px solid #bcd8d3;border-radius:8px;padding:10px 12px;margin:0 0 12px;font-size:14px}
.warn{background:#fff4e5;border:1px solid #f0c27b;color:#7a4a00;border-radius:8px;padding:10px 12px;margin:0 0 12px;font-size:14px}
.bdg{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:600;background:var(--ac2);color:var(--ac);vertical-align:middle}
.bdg.bad{background:var(--bb);color:var(--bad)}
#sb{height:100vh;height:100dvh;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#sbh,#nav{flex:none}
#nav{padding-bottom:calc(28px + env(safe-area-inset-bottom,0px))}
#bb{display:none}

/* ===== v4.1: dropdown pencarian (menggantikan datalist bawaan browser) ===== */
.cb{position:fixed;z-index:1200;background:#fff;border:1px solid var(--ln);border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.2);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;max-height:300px}
.cb .o{padding:10px 12px;border-bottom:1px solid #eef1f0;cursor:pointer;display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.cb .o:last-child{border-bottom:0}
.cb .o b{font-weight:500;white-space:normal;word-break:break-word}
.cb .o span{font-size:12px;color:var(--mu);flex:none}
.cb .o.on,.cb .o:hover{background:var(--ac2)}
.cb .e{padding:10px 12px;color:var(--mu);font-size:13px}

/* ===== v4.1: dashboard ===== */
.dg{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.wd{background:var(--sf);border:1px solid var(--ln);border-radius:12px;padding:14px;min-width:0}
.wd.w2{grid-column:1/-1}
.wd h3{margin:0 0 10px;font-size:15px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.wd h3 a{font-size:12px;font-weight:500;text-decoration:none}
.wd .ls{display:flex;flex-direction:column}
.wd .li{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #eef1f0}
.wd .li:last-child{border-bottom:0}
.wd .li>div{min-width:0}
.wd .li b{font-weight:600}
.wd .sm{font-size:12px;color:var(--mu)}
.wd .tag{flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:10px;background:var(--ac2);color:var(--ac);white-space:nowrap}
.wd .tag.bad{background:var(--bb);color:var(--bad)}
.wd .tag.wr{background:#fff4e5;color:#8a5200}
.hero{grid-column:1/-1;border-radius:14px;color:#fff;padding:18px;background:linear-gradient(135deg,#0b5d55,#12877a);background-size:cover;background-position:center;position:relative;overflow:hidden}
.hero.img::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(5,45,40,.88),rgba(5,45,40,.4))}
.hero>*{position:relative}
.hero .top{display:flex;gap:14px;align-items:center}
.hero .logo{width:64px;height:64px;border-radius:14px;background:#fff;object-fit:contain;padding:5px;flex:none}
.hero .ini{display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px;color:var(--ac)}
.hero .gr{font-size:13px;opacity:.85}
.hero .nm{font-size:20px;font-weight:600;line-height:1.2}
.hero .dt{font-size:13px;opacity:.85}
.hero .q{margin-top:14px;padding:10px 12px;border-left:3px solid #f08a5d;background:rgba(255,255,255,.13);border-radius:0 8px 8px 0;font-style:italic}
.hero button{margin-left:auto;background:transparent;border-color:rgba(255,255,255,.5);color:#fff;align-self:flex-start}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.chips button{padding:3px 10px;font-size:12px;border-radius:14px}
.chips button.on{background:var(--ac);border-color:var(--ac);color:#fff}
.kv{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0 0;font-size:13px}
.kv div{display:flex;flex-direction:column}
.kv b{font-size:15px}
.up{color:#1b7a3a}.dn{color:var(--bad)}
.tr svg{width:100%;height:auto;display:block}
details.dd{background:var(--sf);border:1px solid var(--ln);border-radius:12px;padding:0 14px;margin-bottom:14px}
details.dd>summary{cursor:pointer;font-weight:600;padding:12px 0;list-style:none}
details.dd>summary::before{content:"\25B8 ";color:var(--ac)}
details.dd[open]>summary::before{content:"\25BE "}
details.dd[open]{padding-bottom:6px}

/* ===== v4.1: tampilan mobile ===== */
@media(max-width:900px){
#sb{position:fixed;left:0;top:0;z-index:50;width:min(84vw,300px);transform:translateX(-100%);transition:transform .2s}
#sb.open{transform:none;box-shadow:6px 0 24px rgba(0,0,0,.3)}
#ov.open{display:block;position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:40}
#mb{display:inline-block;background:transparent;border-color:rgba(255,255,255,.5);color:#fff;font-size:18px;padding:4px 10px}
header{flex-wrap:nowrap;gap:8px;padding:10px 12px;padding-top:calc(10px + env(safe-area-inset-top,0px))}
header b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:16px}
#rf{margin-left:0}
.hl{display:none}
header button{padding:6px 10px}
main{padding:12px 12px calc(84px + env(safe-area-inset-bottom,0px))}
h2{font-size:18px}
.f{gap:10px}
.f>label{flex:1 1 calc(50% - 10px);min-width:0}
.f>label input,.f>label select,.f>label textarea{min-width:0;width:100%}
input,select,textarea{font-size:16px}
input.n{width:84px}
.sc{max-height:70vh;max-height:70dvh}
th,td{padding:8px 10px}
button{min-height:36px}
button.p{width:100%}
.dg{grid-template-columns:1fr}
.hero .nm{font-size:18px}
#mdl{padding:0;align-items:flex-end}
#mdl-c{max-width:none;max-height:92vh;max-height:92dvh;border-radius:16px 16px 0 0}
#m{bottom:calc(76px + env(safe-area-inset-bottom,0px))}
#bb{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:30;background:#fff;border-top:1px solid var(--ln);padding-bottom:env(safe-area-inset-bottom,0px);box-shadow:0 -4px 16px rgba(0,0,0,.08)}
#bb button{flex:1;border:0;border-radius:0;background:none;display:flex;flex-direction:column;align-items:center;gap:1px;padding:7px 2px 6px;font-size:11px;color:var(--mu);min-height:54px}
#bb button i{font-style:normal;font-size:19px;line-height:1.1}
#bb button.on{color:var(--ac);font-weight:600;box-shadow:inset 0 3px 0 var(--ac)}
}
</style></head><body>
<div id="app">
<aside id="sb"><div id="sbh"><b>ERP Bar &amp; Kitchen</b><span>Inventory &amp; Produksi &middot; v4.1</span></div><nav id="nav"></nav></aside>
<div id="ov" onclick="sb(0)"></div>
<div id="ct">
<header><button id="mb" onclick="sb(1)">&#9776;</button><b>ERP MOBILE</b><button id="rf" onclick="refresh(true)" title="Muat ulang">&#x21bb;<span class="hl"> Muat ulang</span></button><button id="admin" onclick="adminToggle()" title="Mode admin">&#128274;<span class="hl"> Admin</span></button></header>
<main id="v"><p style="text-align:center;padding:20px">Memuat data sistem...</p></main>
</div></div>
<nav id="bb"><button data-t="dash" onclick="go('dash')"><i>&#127968;</i>Beranda</button><button data-t="stok" onclick="go('stok')"><i>&#128230;</i>Stok</button><button data-t="masuk" onclick="go('masuk')"><i>&#128666;</i>Masuk</button><button data-t="po" onclick="go('po')"><i>&#128203;</i>PO</button><button onclick="sb(1)"><i>&#9776;</i>Menu</button></nav>
<div id="m" role="status"></div>
<div id="mdl"><div id="mdl-c">
  <div id="mdl-h"><b id="mdl-t"></b><button id="mdl-cls" onclick="closeMdl()">&times;</button></div>
  <div id="mdl-b"></div>
</div></div>

<script>window.addEventListener("error",function(e){var v=document.getElementById("v");if(v&&/Memuat data/.test(v.textContent)){var m=String(e.message||e).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]});v.innerHTML='<div class="warn">Kesalahan skrip: '+m+' (baris '+e.lineno+'). Kemungkinan salah satu file JS belum tertempel lengkap.</div>'}});</script>
<?!= include('JSUI') ?>
<?!= include('JS1') ?>
<?!= include('JS2') ?>
<?!= include('JS3') ?>
<?!= include('JSPOS') ?>
<?!= include('JSDASH') ?>
<?!= include('JS4') ?>
</body></html>
