// Archivo HTML del catálogo (cliente de la API pública /api/catalogo/[token]). Es un "clon" liviano de la tienda:
// los productos y precios se piden en vivo con el código del catálogo, que vence a las 24 h y queda atado al
// primer dispositivo que lo abre. Sin comillas invertidas ni "${" adentro: va en un string de TypeScript.
const PLANTILLA = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Catálogo · De Todo Un Poquito</title>
<style>
:root{--ink:#1c1917;--mut:#78716c;--line:#e7e5e4;--bg:#fdf8f4;--ac:#f26b3a;--card:#fff}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,Arial,sans-serif;background:var(--bg);color:var(--ink)}
header{background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.w{max-width:1100px;margin:0 auto;padding:0 16px}.top{display:flex;align-items:center;justify-content:space-between;height:60px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700}.brand img{width:36px;height:36px;object-fit:contain}
.wa{background:#22c55e;color:#fff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:999px;font-size:14px}
.hero{margin:18px 0;background:linear-gradient(120deg,#fff1e8,#fde6d6);border-radius:20px;padding:28px 24px}
.hero h1{margin:0 0 8px;font-size:30px;line-height:1.15}.hero p{margin:0 0 16px;color:#57534e;max-width:560px}
.b{border:0;border-radius:12px;padding:12px 18px;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}
.b1{background:var(--ink);color:#fff}.b2{background:#fff;color:var(--ink);border:1px solid var(--line)}
.q{width:100%;padding:14px 16px;border:1px solid var(--line);border-radius:999px;font-size:15px;background:#fff}
.chips{display:flex;gap:8px;overflow:auto;padding:12px 0}.chip{border:1px solid var(--line);background:#fff;border-radius:999px;padding:9px 16px;font-size:14px;cursor:pointer;white-space:nowrap}
.chip.on{background:var(--ac);border-color:var(--ac);color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px;padding-bottom:110px}
.secs{display:flex;gap:8px;overflow:auto;padding:8px 0 12px}
.sec{border:1px solid var(--line);background:#fff;border-radius:999px;padding:8px 14px;font-size:13px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px}
.sec small{opacity:.6;font-size:11px}
.sec.on{background:var(--ac);border-color:var(--ac);color:#fff}
@media (min-width:1000px){#app{padding-left:230px}.secs{position:fixed;left:16px;top:50%;transform:translateY(-50%);flex-direction:column;overflow:visible;background:rgba(255,255,255,.94);backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:20px;padding:12px;box-shadow:0 12px 30px -12px rgba(0,0,0,.25);z-index:20;width:190px}.sec{width:100%;border-radius:14px;padding:10px 12px;justify-content:space-between}}
.card{background:var(--card);border-radius:16px;padding:10px;display:flex;flex-direction:column;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.im{aspect-ratio:1;background:#fdeee3;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.im img{width:100%;height:100%;object-fit:cover}.im img.lg{width:50%;height:50%;object-fit:contain;opacity:.5}
.nm{font-size:14px;font-weight:600;margin:8px 0 2px;line-height:1.25}.mk{font-size:12px;color:var(--mut)}
.pr{font-size:18px;font-weight:700;margin:6px 0}.pr s{font-size:12px;color:var(--mut);font-weight:400;margin-left:6px}
.add{margin-top:auto;background:var(--ink);color:#fff;border:0;border-radius:10px;padding:12px;font-size:14px;font-weight:600;cursor:pointer}
.add[disabled]{background:#d6d3d1}
.fab{position:fixed;right:16px;bottom:16px;background:var(--ink);color:#fff;border:0;border-radius:999px;padding:16px 22px;font-size:17px;font-weight:700;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:10}
.fab span{background:var(--ac);border-radius:999px;padding:2px 9px;margin-left:8px;font-size:14px}
.dr{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:20;display:none}.dr.on{display:block}
.pn{position:absolute;right:0;top:0;bottom:0;width:min(440px,100%);background:#fff;padding:18px;overflow:auto}
.ln{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
.st{display:flex;align-items:center;gap:6px}.st button{width:36px;height:36px;border-radius:10px;border:1px solid var(--line);background:#fff;font-size:18px}
.st input{width:56px;height:36px;text-align:center;border:1px solid var(--line);border-radius:10px}
label{display:block;font-size:13px;color:var(--mut);margin-top:12px}
input.f,select.f,textarea.f{width:100%;padding:12px;border:1px solid var(--line);border-radius:10px;font-size:15px;margin-top:4px}
.msg{margin:12px 0;padding:12px;border-radius:10px;font-size:14px}.er{background:#f5f5f5;color:#171717;border:1px solid #d4d4d4}.ok{background:#fafafa;color:#525252}
.cen{text-align:center;padding:60px 20px}
</style></head><body>
<header><div class="w top"><div class="brand"><img src="__LOGO__" alt=""> De Todo Un Poquito</div><a class="wa" id="wa1" href="#">Escribinos</a></div></header>
<div class="w" id="app"><div class="cen">Cargando catálogo…</div></div>
<div class="dr" id="dr"><div class="pn" id="pn"></div></div>
<script>
var TOKEN="__TOKEN__",API="__API__";
var D=null,cart={},cat="Todos",busq="",sec="",hecho=null,errMsg="",enviando=false,limite=60;
function dev(){var k="dtup_dev",v=null;try{v=localStorage.getItem(k);if(!v){v=crypto.randomUUID();localStorage.setItem(k,v);}}catch(e){}
 return v||(window.__d=window.__d||String(Math.random()).slice(2)+Date.now());}
function $(s){return document.querySelector(s)}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function money(n){return "$"+Math.round(n).toLocaleString("es-AR")}
function pid(id){return D.productos.filter(function(p){return p.id===id})[0]}
function cargar(){
 fetch(API+"/api/catalogo/"+TOKEN,{headers:{"x-device":dev()}}).then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){
  if(!x.ok){$("#app").innerHTML='<div class="cen"><h2>'+esc(x.j.error||"No se pudo abrir")+"</h2></div>";return}
  D=x.j;dibujar();}).catch(function(){$("#app").innerHTML='<div class="cen"><h2>Sin conexión</h2><p>Abrí el catálogo con internet.</p></div>'});}
function waLink(t){return "https://wa.me/"+D.wa+"?text="+encodeURIComponent(t||"Hola! Te escribo desde el catálogo.")}
function dibujar(){
 $("#wa1").href=waLink();
 var cats=["Todos"];D.productos.forEach(function(p){if(p.categoria&&cats.indexOf(p.categoria)<0)cats.push(p.categoria)});
 var q=busq.toLowerCase();
 var lista=D.productos.filter(function(p){return(cat==="Todos"||p.categoria===cat)&&(!sec||p.seccion===sec)&&(!q||(p.nombre+" "+(p.marca||"")).toLowerCase().indexOf(q)>=0)});
 var h='<div class="hero"><h1>'+esc(D.titulo||"Todo para tu mascota")+"</h1><p>"+esc(D.texto||"Elegí tus productos y mandanos el pedido.")+'</p><a class="b b1" href="#cat" onclick="document.getElementById(\\'cat\\').scrollIntoView({behavior:\\'smooth\\'});return false">Ver el catálogo</a> <a class="b b2" href="'+waLink()+'">Consultar por WhatsApp</a></div>';
 h+=navSecc();h+='<input class="q" id="q" placeholder="Buscar por nombre o marca…" value="'+esc(busq)+'" oninput="busq=this.value;lista_()"><div class="chips" id="cat">'+cats.map(function(c){return '<button class="chip'+(c===cat?" on":"")+'" onclick="cat=this.textContent;dibujar()">'+esc(c)+"</button>"}).join("")+'</div><div class="grid" id="g"></div>';
 h+='<button class="fab" onclick="abrir()">🛒 Carrito <span id="cnt">0</span></button>';
 $("#app").innerHTML=h;document.querySelectorAll(".sec").forEach(function(b){b.onclick=function(){sec=b.getAttribute("data-sec")||"";limite=60;dibujar()}});lista_();cont();}
function navSecc(){var S=D.secciones||[];var h='<nav class="secs"><button class="sec'+(sec===""?" on":"")+'" data-sec="">Todas <small>'+D.productos.length+'</small></button>';S.forEach(function(s){var n=D.productos.filter(function(p){return p.seccion===s.key}).length;if(!n)return;h+='<button class="sec'+(sec===s.key?" on":"")+'" data-sec="'+s.key+'">'+s.icono+" "+esc(s.nombre)+' <small>'+n+"</small></button>"});return h+"</nav>"}
function lista_(){
 var q=busq.toLowerCase();
 var lista=D.productos.filter(function(p){return(cat==="Todos"||p.categoria===cat)&&(!sec||p.seccion===sec)&&(!q||(p.nombre+" "+(p.marca||"")).toLowerCase().indexOf(q)>=0)});
 $("#g").innerHTML=lista.slice(0,limite).map(function(p){
  var im=p.img?'<img src="'+esc(p.img)+'" loading="lazy" onerror="this.src=\\'__LOGO__\\';this.className=\\'lg\\'">':'<img class="lg" src="__LOGO__">';
  return '<div class="card"><div class="im">'+im+'</div><div class="nm">'+esc(p.nombre)+'</div><div class="mk">'+esc(p.marca||"")+(p.fraccion&&p.tipo?" · por "+esc(p.tipo):"")+'</div><div class="pr">'+money(p.precio)+(p.antes?"<s>"+money(p.antes)+"</s>":"")+'</div><button class="add" '+(p.disponible?"":"disabled ")+'onclick="agregar('+p.id+')">'+(p.disponible?"Agregar":"Sin stock")+"</button></div>"}).join("")||'<div class="cen">No hay productos con ese filtro.</div>';
  if(lista.length>limite)$("#g").innerHTML+='<button class="b b2" style="grid-column:1/-1;margin:12px 0" onclick="limite+=60;lista_()">Ver más productos ('+(lista.length-limite)+')</button>';}
function cont(){var n=Object.keys(cart).length;var e=$("#cnt");if(e)e.textContent=n}
function agregar(id){if(!cart[id])cart[id]=1;hecho=null;errMsg="";cont();abrir()}
function cant(id,v){v=parseFloat(String(v).replace(",","."));if(!(v>0)){delete cart[id]}else{var p=pid(id);cart[id]=p.fraccion?v:Math.round(v)||1}cont();abrir()}
function total(){var t=0;for(var id in cart)t+=cart[id]*pid(+id).precio;return t}
function abrir(){
 var ids=Object.keys(cart),h='<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Tu pedido</h2><button class="b b2" onclick="cerrar()">Cerrar</button></div>';
 if(hecho){h+='<div class="msg ok"><b>¡Pedido #'+hecho.id+' recibido!</b><br>Lo preparamos y coordinamos con vos.</div><a class="b b1" style="background:#22c55e" href="'+hecho.wa+'">Avisar por WhatsApp</a>';$("#pn").innerHTML=h;$("#dr").className="dr on";return}
 if(!ids.length)h+='<p style="color:#78716c">Todavía no agregaste productos.</p>';
 ids.forEach(function(id){var p=pid(+id);h+='<div class="ln"><div style="flex:1">'+esc(p.nombre)+'<br><b>'+money(p.precio)+'</b></div><div class="st"><button onclick="cant('+id+","+(cart[id]-(p.fraccion?0.5:1))+')">−</button><input value="'+cart[id]+'" onchange="cant('+id+',this.value)"><button onclick="cant('+id+","+(cart[id]+(p.fraccion?0.5:1))+')">+</button></div></div>'});
 if(ids.length){
  h+='<p style="font-size:18px"><b>Total: '+money(total())+'</b></p>';
  h+='<label>Tu nombre<input class="f" id="nom" autocomplete="name"></label><label>Teléfono / WhatsApp<input class="f" id="tel" type="tel" autocomplete="tel"></label>';
  h+='<label>Medio de pago<select class="f" id="med">'+D.medios.map(function(m){return '<option value="'+m.id_medio+'">'+esc(m.nombre)+"</option>"}).join("")+'</select></label><label>Nota (opcional)<textarea class="f" id="nota" rows="2"></textarea></label>';
  if(errMsg)h+='<div class="msg er">'+esc(errMsg)+"</div>";
  h+='<button class="b b1" style="width:100%;margin-top:14px" '+(enviando?"disabled":"")+' onclick="enviar()">'+(enviando?"Enviando…":"Enviar pedido")+"</button>";}
 $("#pn").innerHTML=h;$("#dr").className="dr on";}
function cerrar(){$("#dr").className="dr"}
function enviar(){
 var nom=$("#nom").value,tel=$("#tel").value;
 var items=Object.keys(cart).map(function(id){return{id_producto:+id,cantidad:cart[id]}});
 var resumen=Object.keys(cart).map(function(id){var p=pid(+id);return "• "+cart[id]+" × "+p.nombre+" — "+money(cart[id]*p.precio)}).join("\\n");
 var tot=total();enviando=true;errMsg="";
 fetch(API+"/api/catalogo/"+TOKEN+"/pedido",{method:"POST",headers:{"Content-Type":"application/json","x-device":dev()},body:JSON.stringify({items:items,id_medio:$("#med").value,nombre:nom,telefono:tel,nota:$("#nota").value})})
 .then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){enviando=false;
  if(!x.ok){errMsg=x.j.error||"No se pudo enviar";abrir();var n=$("#nom"),t=$("#tel");if(n)n.value=nom;if(t)t.value=tel;return}
  var txt="Hola! Hice el pedido #"+x.j.id_venta+" desde el catálogo:\\n"+resumen+"\\nTotal: "+money(tot)+"\\nNombre: "+nom;
  cart={};cont();hecho={id:x.j.id_venta,wa:waLink(txt)};abrir();})
 .catch(function(){enviando=false;errMsg="Sin conexión. Probá de nuevo.";abrir()});}
cargar();
</script></body></html>`;

export function htmlCatalogo(o: { token: string; api: string; logo: string }) {
  return PLANTILLA.replace(/__TOKEN__/g, o.token).replace(/__API__/g, o.api).replace(/__LOGO__/g, o.logo);
}
