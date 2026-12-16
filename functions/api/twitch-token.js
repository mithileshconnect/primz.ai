const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!env.TWITCH_CLIENT_ID) return json({ error: "Twitch is not configured on this deployment yet." }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  if (!body || body.client_id !== env.TWITCH_CLIENT_ID) return json({ error: "Twitch client configuration does not match." }, 400);

  const params = new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID });
  if (body.grant_type === "authorization_code") {
    if (!body.code || !body.code_verifier || !body.redirect_uri) return json({ error: "Missing OAuth code or PKCE verifier." }, 400);
    params.set("grant_type", "authorization_code");
    params.set("code", body.code);
    params.set("code_verifier", body.code_verifier);
    params.set("redirect_uri", body.redirect_uri);
  } else if (body.grant_type === "refresh_token") {
    if (!body.refresh_token) return json({ error: "Missing refresh token." }, 400);
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", body.refresh_token);
  } else {
    return json({ error: "Unsupported OAuth grant." }, 400);
  }

  try {
    const response = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params
    });
    const data = await response.json();
    if (!response.ok) return json({ error: "Twitch authorisation failed. Please reconnect your account." }, 401);
    return json({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_in: data.expires_in,
      scope: data.scope
    });
  } catch {
    return json({ error: "Could not contact Twitch authentication." }, 502);
  }
}
