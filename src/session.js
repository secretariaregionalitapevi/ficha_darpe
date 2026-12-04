'use strict';
const crypto=require('node:crypto');
const {BASE}=require('./domain');
const sign=(value,secret)=>crypto.createHmac('sha256',secret).update(value).digest('hex');
function equal(a,b){return typeof a==='string'&&typeof b==='string'&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));}
function visitorSession(req,res,secret,production=false){
 const raw=req.headers.cookie?.match(/(?:^|;\s*)darpe_visitor=([^;]+)/)?.[1]||'';
 const [id,signature]=raw.split('.');
 if(/^[a-f0-9-]{36}$/.test(id||'')&&/^[a-f0-9]{64}$/.test(signature||'')&&equal(signature,sign(id,secret)))return id;
 const fresh=crypto.randomUUID();res.setHeader('Set-Cookie',`darpe_visitor=${fresh}.${sign(fresh,secret)}; HttpOnly; SameSite=Strict; Path=${BASE}; Max-Age=2592000${production?'; Secure':''}`);return fresh;
}
const csrfToken=(id,secret)=>sign('darpe:csrf:'+id,secret);
module.exports={visitorSession,csrfToken,equal};
