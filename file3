import crypto from "crypto";

function base64UrlEncode(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export default async function handler(req, res) {
  try {
    const clientId = process.env.X_CLIENT_ID;
    const redirectUri = process.env.X_CALLBACK_URL;

    if (!clientId || !redirectUri) {
      return res
        .status(500)
        .send("Missing X_CLIENT_ID or X_CALLBACK_URL environment variable.");
    }

    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(
      crypto.createHash("sha256").update(codeVerifier).digest()
    );
    const state = base64UrlEncode(crypto.randomBytes(16));

    const cookieOpts = "Path=/; HttpOnly; SameSite=Lax; Max-Age=600";
    res.setHeader("Set-Cookie", [
      `x_code_verifier=${codeVerifier}; ${cookieOpts}`,
      `x_oauth_state=${state}; ${cookieOpts}`,
    ]);

    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "tweet.read tweet.write users.read offline.access",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });

    const authUrl = `https://x.com/i/oauth2/authorize?${params.toString()}`;
    return res.redirect(302, authUrl);
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).send("Failed to start X OAuth login.");
  }
}
