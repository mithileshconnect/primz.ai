const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
async function authenticate(request,env){
 const auth=request.headers.get("Authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"";
 const url=env.SUPABASE_URL,anon=env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
 if(!token||!url||!anon)return null;
 const r=await fetch(new URL("/auth/v1/user",url),{headers:{apikey:anon,Authorization:"Bearer "+token}});
 if(!r.ok)return null;
 return await r.json();
}
export async function onRequestPost({request,env}){
 try{
  const user=await authenticate(request,env);
  if(!user?.id)return json({error:"Sign in again to continue."},401);
  if(!env.APIFY_API_TOKEN)return json({error:"Apify is not configured. Add APIFY_API_TOKEN in Cloudflare Pages secrets."},503);
  const body=await request.json().catch(()=>null);
  if(!body||!["transcript","clipper"].includes(body.kind)||!body.input||typeof body.input!=="object"||Array.isArray(body.input))return json({error:"Send a valid actor kind and input object."},400);
  const actorId=body.kind==="transcript"?env.APIFY_TRANSCRIPT_ACTOR_ID:env.APIFY_CLIPPER_ACTOR_ID;
  if(!actorId)return json({error:"The Apify "+body.kind+" Actor ID is not configured yet."},503);
  const input=JSON.stringify(body.input);
  if(input.length>50000)return json({error:"Actor input is too large."},413);
  const endpoint="https://api.apify.com/v2/acts/"+encodeURIComponent(actorId)+"/run-sync-get-dataset-items?token="+encodeURIComponent(env.APIFY_API_TOKEN)+"&timeout=120&memory=1024";
  const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:input});
  const raw=await response.text();
  if(!response.ok)return json({error:"Apify Actor failed ("+response.status+").",details:raw.slice(0,1500)},502);
  let items;try{items=JSON.parse(raw)}catch{return json({error:"Apify returned invalid JSON."},502)}
  if(!Array.isArray(items))return json({error:"Apify did not return a dataset item list.",result:items},502);
  return json({kind:body.kind,items});
 }catch(e){return json({error:e?.message||"Apify request failed."},500)}
}
