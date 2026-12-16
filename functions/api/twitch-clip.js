const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export async function onRequest({ request }) {
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);

  const auth = request.headers.get("Authorization") || "";
  const token = auth.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Connect your Twitch account first." }, 401);

  const input = new URL(request.url).searchParams.get("url");
  if (!input || input.length > 2048) return json({ error: "Paste a Twitch clip URL." }, 400);

  let parsed;
  try { parsed = new URL(input); } catch { return json({ error: "Invalid Twitch URL." }, 400); }
  if (!["clips.twitch.tv", "www.twitch.tv", "twitch.tv"].includes(parsed.hostname.toLowerCase())) {
    return json({ error: "Only Twitch clip links are supported here." }, 400);
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  const slug = parsed.hostname.toLowerCase() === "clips.twitch.tv"
    ? parts[0]
    : (parts[0] === "clip" ? parts[1] : parts[1] === "clip" ? parts[2] : null);
  if (!slug || !/^[A-Za-z0-9_-]{3,100}$/.test(slug)) {
    return json({ error: "That does not look like a Twitch clip URL. Use a clip link, not a channel or VOD page." }, 400);
  }

  try {
    const validation = await fetch("https://id.twitch.tv/oauth2/validate", {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!validation.ok) return json({ error: "Your Twitch connection expired. Connect Twitch again." }, 401);
    const identity = await validation.json();
    if (identity.client_id !== env.TWITCH_CLIENT_ID) return json({ error: "This Twitch account is connected to a different app. Reconnect Twitch." }, 401);
    const clientId = identity.client_id;
    const scopes = identity.scopes || [];
    if (!scopes.includes("editor:manage:clips") && !scopes.includes("channel:manage:clips")) {
      return json({ error: "Reconnect Twitch and approve clip access to import clips you own or are an authorised editor for." }, 403);
    }

    const apiHeaders = { Authorization: `Bearer ${token}`, "Client-Id": clientId };
    const clipResponse = await fetch(`https://api.twitch.tv/helix/clips?id=${encodeURIComponent(slug)}`, { headers: apiHeaders });
    if (!clipResponse.ok) return json({ error: "Twitch could not find that clip." }, 404);
    const clipData = await clipResponse.json();
    const clip = clipData.data?.[0];
    if (!clip) return json({ error: "Twitch could not find that clip." }, 404);

    const downloadUrl = new URL("https://api.twitch.tv/helix/clips/downloads");
    downloadUrl.searchParams.set("editor_id", identity.user_id);
    downloadUrl.searchParams.set("broadcaster_id", clip.broadcaster_id);
    downloadUrl.searchParams.append("clip_id", clip.id);
    const downloadResponse = await fetch(downloadUrl, { headers: apiHeaders });
    if (!downloadResponse.ok) return json({
      error: "Twitch did not authorise this download. Connect as the broadcaster or an editor who has clip-management access."
    }, 403);
    const downloadData = await downloadResponse.json();
    const mediaUrl = downloadData.data?.[0]?.landscape_download_url || downloadData.data?.[0]?.portrait_download_url;
    if (!mediaUrl) return json({ error: "Twitch did not provide a downloadable video for this clip." }, 404);

    const media = await fetch(mediaUrl);
    if (!media.ok || !media.body) return json({ error: "Twitch's temporary clip download is unavailable. Try again." }, 502);
    const headers = new Headers({
      "Content-Type": media.headers.get("Content-Type") || "video/mp4",
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="twitch-clip.mp4"',
      "X-Content-Type-Options": "nosniff"
    });
    const length = media.headers.get("Content-Length");
    if (length) headers.set("Content-Length", length);
    return new Response(media.body, { status: 200, headers });
  } catch {
    return json({ error: "Twitch import failed unexpectedly. Please try again." }, 502);
  }
}
