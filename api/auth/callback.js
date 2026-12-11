import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();

function parseCookies(cookieHeader = "") {
  return Object.fromEntries(
    cookieHeader
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const idx = part.indexOf("=");
        return idx === -1
          ? [part, ""]
          : [part.slice(0, idx), decodeURIComponent(part.slice(idx + 1))];
      })
  );
}

export default async function handler(req, res) {
  try {
    const { code, state, error, error_description } = req.query;

    if (error) {
      return res
        .status(400)
        .send(`X Authorization Error: ${error} (${error_description || ""})`);
    }

    if (!code || !state) {
      return res.status(400).send("Missing authorization code or state.");
    }

    const cookies = parseCookies(req.headers.cookie || "");
    const savedState = cookies.x_oauth_state;
    const codeVerifier = cookies.x_code_verifier;

    if (!savedState || state !== savedState || !codeVerifier) {
      return res
        .status(400)
        .send("Invalid or expired OAuth state/verifier. Please try /api/auth/login again.");
    }

    const clientId = process.env.X_CLIENT_ID;
    const clientSecret = process.env.X_CLIENT_SECRET;
    const redirectUri = process.env.X_CALLBACK_URL;

    if (!clientId || !redirectUri) {
      return res.status(500).send("Missing X OAuth environment variables.");
    }

    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      client_id: clientId,
    });

    const headers = {
      "Content-Type": "application/x-www-form-urlencoded",
    };

    if (clientSecret) {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
      headers.Authorization = `Basic ${basicAuth}`;
    }

    const tokenRes = await fetch("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers,
      body: tokenBody.toString(),
    });

    const tokenData = await tokenRes.json();

    if (!tokenRes.ok || !tokenData.access_token) {
      console.error("Token exchange failed:", tokenData);
      return res
        .status(500)
        .send(`Token exchange failed: ${JSON.stringify(tokenData)}`);
    }

    await redis.set("x_oauth_tokens", {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_at: Date.now() + (tokenData.expires_in || 7200) * 1000,
      updated_at: new Date().toISOString(),
    });

    res.setHeader("Set-Cookie", [
      "x_code_verifier=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      "x_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    ]);

    return res
      .status(200)
      .send("X OAuth connected successfully! Tokens saved securely in Redis.");
  } catch (err) {
    console.error("Callback error:", err);
    return res.status(500).send("Callback processing failed.");
  }
}
