import { patchOrbit } from './orbit-patch-4.5.17.mjs';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const parts=Array.from({length:18},(_,i)=>readFileSync(`source/${String(i).padStart(2,'0')}.bin`));
const source=Buffer.concat(parts);
const sha=buf=>createHash('sha256').update(buf).digest('hex');
if(sha(source)!=='339ae3ac66ddd4444d1ab3ccd437d41043f4b4e3d3a0ea91042da689824da2bc')throw Error('Baseline integrity failed');
let html=source.toString('utf8');
const cspOld="script-src 'self' 'unsafe-inline' blob:;";
const cspNew="script-src 'self' 'unsafe-inline' blob: https://www.gstatic.com;";
if(html.split(cspOld).length!==2)throw Error('CSP baseline mismatch');
html=html.replace(cspOld,cspNew);
for(const [id,file] of [
 ['cruzclick-firebase-config-v420','firebase-config-4.5.4.js'],
 ['cruzclick-firebase-adapter-v420','firebase-adapter-4.5.9.js'],
 ['cru443-search-engine','search-engine-4.5.7.js']
]){
 const start=html.search(new RegExp(`<script\\b[^>]*\\bid="${id}"[^>]*>`));
 if(start<0)throw Error(`Missing ${id}`);
 const contentStart=html.indexOf('>',start)+1;
 const contentEnd=html.indexOf('</script>',contentStart);
 if(contentEnd<0)throw Error(`Unclosed ${id}`);
 html=html.slice(0,contentStart)+readFileSync(file,'utf8')+html.slice(contentEnd);
}
const originalPayment="payment:{method:String($('jmv2PaymentMethod')?.value||'Coordinar por WhatsApp'),reference:String($('jmv2PaymentReference')?.value||'').trim().slice(0,80),status:'Pendiente',confirmedAt:null}";
const updatedPayment="payment:{method:String($('jmv2PaymentMethod')?.value||'Coordinar por WhatsApp'),reference:String($('jmv2PaymentReference')?.value||'').trim().slice(0,80),status:'Comprobante enviado',confirmedAt:null,receiptDataUrl:String(window.CruLoxCheckoutReceipt?.dataUrl||''),receiptName:String(window.CruLoxCheckoutReceipt?.fileName||'').slice(0,120),receiptUploadedAt:new Date().toISOString()}";
if(html.split(originalPayment).length!==2)throw Error('Original payment contract changed');
html=html.replace(originalPayment,updatedPayment);
const oldSave='state.orders.unshift(order);safeWrite(KEYS.orders,state.orders);';
const safeSave="state.orders.unshift(order);if(!safeWrite(KEYS.orders,state.orders)){state.orders.shift();restoreReservation(order,'storage-failed');throw new Error('No fue posible guardar el pedido y el comprobante en este dispositivo.');}";
if(html.split(oldSave).length!==2)throw Error('Original order storage contract changed');
html=html.replace(oldSave,safeSave);
const stepperCss=readFileSync('checkout-stepper-4.5.10.css','utf8');
const stepperJs=readFileSync('checkout-stepper-4.5.10.js','utf8');
if(!html.includes('</body>')||html.includes('crx-checkout-stepper-v4510'))throw Error('Checkout injection point mismatch');
html=html.replace('</body>', `<style id="crx-checkout-stepper-v4510-style">\n${stepperCss}\n</style><script id="crx-checkout-stepper-v4510">\n${stepperJs}\n</script>\n</body>`);

// CruLox V4.5.11: suspender temporalmente PayPal sin alterar pedidos históricos.
for(const [before,after,required] of [["const methods=String(state.settings.paymentMethods||'').split(',').map(x=>x.trim()).filter(Boolean);","const methods=String(state.settings.paymentMethods||'').split(',').map(x=>x.trim()).filter(m=>m&&!/^paypal$/i.test(m));",1],["Banrural, Industrial, Azteca, PayPal, Remesas","Banrural, Industrial, Azteca, Remesas",6],["Banrural · Industrial · Azteca · PayPal · Remesas","Banrural · Industrial · Azteca · Remesas",1],["Banrural · BI · Azteca · PayPal · Remesas","Banrural · BI · Azteca · Remesas",1],["Banrural, Banco Industrial, Banco Azteca, PayPal y remesas.","Banrural, Banco Industrial, Banco Azteca y remesas.",1],["'Métodos de pago','5'","'Métodos de pago','4'",1],["<div class=\"faq-a\">${esc(f.a)}</div>","<div class=\"faq-a\">${esc(/m[eé]todos de pago/i.test(f.q)?String(f.a).replace(/,\\s*PayPal(?=\\s+y\\b)/gi,'').replace(/\\bPayPal\\b\\s*,?\\s*/gi,''):f.a)}</div>",1]]){
  const found=html.split(before).length-1;
  if(found!==required)throw Error('Payment availability baseline mismatch: '+before.slice(0,80));
  html=html.split(before).join(after);
}
const baseline11='9bce448e834a20b84d4982745b32eb07bb0a7fe6974b40290411b9b7b8e5bf8b';
if(sha(Buffer.from(html,'utf8'))!==baseline11)throw Error('Stable V4.5.11 checksum mismatch');

// CruLox V4.5.12: etiquetas de países sin inventar ubicaciones y cabecera visual del menú.
const regionCss=readFileSync('availability-regions-4.5.12.css','utf8');
const regionJs=readFileSync('availability-regions-4.5.12.js','utf8');
if(html.split('</body>').length!==2||html.includes('crx-country-4512-script'))throw Error('Country module injection mismatch');
html=html.replace('</body>', `<style id="crx-country-4512-style">\n${regionCss}</style>\n<script id="crx-country-4512-script">\n${regionJs}</script>\n</body>`);

// CruLox V4.5.14: reparar vaciado accidental del catálogo.
// No tocar colecciones válidas, pedidos ni cualquier información del comprador.
const previousVersionSha='dcb920eb039c3fac74042364a8b3eb7f0728dffeab3fedd8fe64d8d35dbaceb5';
if(sha(Buffer.from(html,'utf8'))!==previousVersionSha)throw Error('Versión estable V4.5.13 no coincide');
const startBefore="let state={products:readArray(KEYS.products,DEFAULT_PRODUCTS),combos:readArray(KEYS.combos,DEFAULT_COMBOS)";
const startAfter="let state={products:(()=>{\n  const saved=readArray(KEYS.products,DEFAULT_PRODUCTS);\n  if(saved.length)return saved;\n  // No es una búsqueda vacía: un catálogo local vacío no debe ocultar todo el inventario.\n  const restored=clone(DEFAULT_PRODUCTS);\n  try{localStorage.setItem(KEYS.products,JSON.stringify(restored));}catch(_error){}\n  return restored;\n})(),combos:readArray(KEYS.combos,DEFAULT_COMBOS)";
if(html.split(startBefore).length!==2)throw Error('No se puede localizar el fragmento del catálogo: start');
html=html.replace(startBefore,startAfter);
const listenerBefore="    snap=>{\n      const rows=snap.docs.map(d=>({id:d.id,...d.data()}));\n      localSet(localKey,rows);\n      rerenderAfterRemote();\n    },";
const listenerAfter="    snap=>{\n      const rows=snap.docs.map(d=>({id:d.id,...d.data()}));\n      if(localKey===LOCAL_KEYS.products){\n        // Evitar borrar un catálogo existente cuando Cloud Firestore aún no contiene\n        // productos publicados o entrega una instantánea vacía temporal.\n        if(rows.length===0)return;\n        // No reemplazar productos válidos por documentos incompletos.\n        if(!rows.every(p=>p && String(p.name||'').trim() && Number.isFinite(Number(p.price))))return;\n      }\n      localSet(localKey,rows);\n      rerenderAfterRemote();\n    },";
if(html.split(listenerBefore).length!==2)throw Error('No se puede localizar el fragmento del catálogo: listener');
html=html.replace(listenerBefore,listenerAfter);
// V4.5.15: corregir solo carga visible y autenticación, conservando el resto intacto.
const stable14='f9a8a53d9db169d95edd50d911a7446aabbb66f4b492abc1e7c016493de75926';
if(sha(Buffer.from(html,'utf8'))!==stable14) throw Error('Baseline V4.5.14 integrity mismatch');
for(const [id,file] of [
 ['cruzclick-firebase-adapter-v420','firebase-adapter-4.5.15.js'],
 ['crx-country-4512-script','availability-regions-4.5.15.js']
]){
 const pattern=new RegExp(`(<script\\b[^>]*\\bid="${id}"[^>]*>)[\\s\\S]*?(<\\/script>)`);
 if(!pattern.test(html))throw Error('Cannot locate runtime script '+id);
 html=html.replace(pattern,(_match,open,close)=>open+'\n'+readFileSync(file,'utf8')+'\n'+close);
}
// CruLox V4.5.16: mantener la V4.5.15 idéntica antes de aplicar el cambio.
const baseline=Buffer.from(html,'utf8');
if(sha(baseline)!=='032a8652e78e40f7171d2c472978f5c703bcec539b6a9a605dd3d8ada75c6c28')throw Error('La V4.5.15 aprobada no coincide');
const resizeBefore="observer=new ResizeObserver(()=>updateIndicator());observer.observe(root);";
const resizeAfter="let pendingMeasure=0;observer=new ResizeObserver(()=>{if(pendingMeasure)return;pendingMeasure=requestAnimationFrame(()=>{pendingMeasure=0;updateIndicator();});});observer.observe(root.querySelector('.crx-track')||root);";
if(html.split(resizeBefore).length!==2)throw Error('El observador del asistente ha cambiado');
html=html.replace(resizeBefore,resizeAfter);
const uiCss=readFileSync('checkout-spacing-performance-4.5.16.css','utf8');
if(html.split('</body>').length!==2||html.includes('crx-4516-spacing-performance'))throw Error('Punto de estilos no encontrado');
html=html.replace('</body>',`<style id="crx-4516-spacing-performance">\n${uiCss}</style>\n</body>`);
const baseline16=Buffer.from(html,'utf8');
const expected16='af70d48809153edb675e6bcd1c658696e4cad2f470fb77dba272057a1b60ac3d';
if(sha(baseline16)!==expected16)throw Error('CruLox V4.5.16 baseline integrity mismatch');
let storefront=patchOrbit(html);
if(Buffer.byteLength(storefront,'utf8')<=baseline16.length)throw Error('CruLox V4.5.17 orbit patch missing');
// The storefront never authenticates administrative accounts. Preserve the
// existing visual storefront and historical source-integrity checks while
// disabling obsolete, browser-local administrative credential material.
const disabledVerifier='-'.repeat(64); // never a SHA-256 hexadecimal digest
for(const name of ['ADMIN_PASSWORD_HASH','NP_TEMP_ADMIN_HASH','ADMIN_HASH_V106','OWNER_PASSWORD_SHA256']){
  const pattern=new RegExp("(const "+name+"\\s*=\\s*)[\"'][a-fA-F0-9]{64}[\"']", 'g');
  if([...storefront.matchAll(pattern)].length!==1)throw Error('Legacy storefront verifier changed: '+name);
  storefront=storefront.replace(pattern,(_,prefix)=>prefix+JSON.stringify(disabledVerifier));
}
function replaceStoreOnce(before,after){
  if(storefront.split(before).length!==2)throw Error('Storefront isolation baseline changed');
  storefront=storefront.replace(before,after);
}
replaceStoreOnce("if(temp&&norm(identity)===norm(temp.email)&&hash===temp.passwordHash)","if(false)");
replaceStoreOnce("if(persisted?.active&&normId(persisted.email)===normId(ADMIN_EMAIL_V106))","if(false)");
replaceStoreOnce("function lockStore(){","function lockStore(){\n    try {\n      for(const key of ['jm_digital_v1_admin_auth','np_admin_persist_v106']) localStorage.removeItem(key);\n      const localSession=JSON.parse(localStorage.getItem('jm_digital_v1_session')||'null');\n      if(localSession && ['admin','agent','owner'].includes(localSession.role)) localStorage.removeItem('jm_digital_v1_session');\n      if(typeof state!=='undefined' && state.session && ['admin','agent','owner'].includes(state.session.role)) state.session=null;\n    } catch(_error){}");
const output=Buffer.from(storefront,'utf8');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/index.html',output);
console.log(`CruLox V4.5.17 generated, ${output.length} bytes, SHA-256 ${sha(output)}`);
