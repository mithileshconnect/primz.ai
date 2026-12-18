const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function authenticate(request,env){
 const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,""),url=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
 if(!token||!url||!anon)return null;
 const r=await fetch(new URL("/auth/v1/user",url),{headers:{apikey:anon,Authorization:"Bearer "+token}});
 return r.ok?await r.json():null;
}
export async function onRequestPost({request,env}){
 try{
  const user=await authenticate(request,env);if(!user?.id)return json({error:"Sign in again to continue."},401);
  const body=await request.json().catch(()=>null);let u;
  try{u=new URL(String(body?.url||""))}catch{return json({error:"Invalid clip URL."},400)}
  if(u.hostname!=="api.apify.com"||!u.pathname.includes("/v2/key-value-stores/"))return json({error:"Only Primz-generated Apify clip files can be downloaded."},403);
  const upstream=await fetch(u.toString(),{headers:{Accept:"video/mp4"}});
  if(!upstream.ok)return json({error:"Apify clip download failed ("+upstream.status+")."},502);
  const type=upstream.headers.get("Content-Type")||"video/mp4";
  if(!type.includes("video")&&!type.includes("octet-stream"))return json({error:"Apify did not return an MP4 video."},502);
  const headers=new Headers({"Content-Type":"video/mp4","Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="primz-clip.mp4"'});
  const size=upstream.headers.get("Content-Length");if(size)headers.set("Content-Length",size);
  return new Response(upstream.body,{status:200,headers});
 }catch(e){return json({error:e?.message||"Clip download failed."},500)}
}
