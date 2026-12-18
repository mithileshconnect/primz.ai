const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const enc=s=>encodeURIComponent(s).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
async function hmac(key,data){return crypto.subtle.sign("HMAC",key,new TextEncoder().encode(data))}
async function signingKey(secret,date,region){
 let k=await crypto.subtle.importKey("raw",new TextEncoder().encode("AWS4"+secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 for(const part of [date,region,"s3","aws4_request"])k=await crypto.subtle.importKey("raw",await hmac(k,part),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return k;
}
async function presign(env,method,key,contentType,expires=900){
 const endpoint=new URL(env.B2_S3_ENDPOINT);
 const region=endpoint.hostname.split(".")[1];
 if(!region||!endpoint.hostname.startsWith("s3."))throw Error("B2_S3_ENDPOINT must look like https://s3.<region>.backblazeb2.com");
 const now=new Date(),stamp=now.toISOString().replace(/[:-]|\.\d{3}/g,""),date=stamp.slice(0,8),scope=date+"/"+region+"/s3/aws4_request";
 const path="/"+enc(env.B2_BUCKET)+"/"+key.split("/").map(enc).join("/");
 const host=endpoint.host,params={"X-Amz-Algorithm":"AWS4-HMAC-SHA256","X-Amz-Credential":env.B2_KEY_ID+"/"+scope,"X-Amz-Date":stamp,"X-Amz-Expires":String(expires),"X-Amz-SignedHeaders":"host"};
 const canonicalQuery=Object.entries(params).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>enc(k)+"="+enc(v)).join("&");
 const canonical=""+method+"\n"+path+"\n"+canonicalQuery+"\nhost:"+host+"\n\nhost\nUNSIGNED-PAYLOAD";
 const digest=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical)));
 const toSign="AWS4-HMAC-SHA256\n"+stamp+"\n"+scope+"\n"+digest;
 const keyBytes=await signingKey(env.B2_APPLICATION_KEY,date,region);
 const signature=hex(await hmac(keyBytes,toSign));
 const query=canonicalQuery+"&X-Amz-Signature="+signature;
 return endpoint.origin+path+"?"+query;
}
async function authenticate(request,env){
 const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,""),url=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
 if(!token||!url||!anon)return null;
 const r=await fetch(new URL("/auth/v1/user",url),{headers:{apikey:anon,Authorization:"Bearer "+token}});
 return r.ok?await r.json():null;
}
export async function onRequestPost({request,env}){
 try{
  const user=await authenticate(request,env);if(!user?.id)return json({error:"Sign in again to continue."},401);
  if(!env.B2_KEY_ID||!env.B2_APPLICATION_KEY||!env.B2_BUCKET||!env.B2_S3_ENDPOINT)return json({error:"Backblaze B2 is not configured. Add its S3 credentials and bucket settings in Cloudflare Pages."},503);
  const body=await request.json().catch(()=>null);if(!body||!["upload","download"].includes(body.action))return json({error:"Choose upload or download."},400);
  let key=String(body.key||"");
  if(body.action==="upload"){
   const name=String(body.filename||"video.mp4").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);
   const type=String(body.contentType||"video/mp4");
   if(!/^video\/(mp4|webm|quicktime|x-matroska)$/.test(type))return json({error:"Unsupported video content type."},415);
   key="users/"+user.id+"/"+crypto.randomUUID()+"-"+name;
   const url=await presign(env,"PUT",key,type);
   return json({url,key,method:"PUT",expiresIn:900});
  }
  if(!key.startsWith("users/"+user.id+"/")||key.includes(".."))return json({error:"That file does not belong to this account."},403);
  const url=await presign(env,"GET",key,null,900);
  return json({url,key,expiresIn:900});
 }catch(e){return json({error:e?.message||"Could not create a secure B2 URL."},500)}
}
