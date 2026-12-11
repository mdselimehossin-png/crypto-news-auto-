import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();
const BLOG_FEED_URL = "https://crypto-newsw2.blogspot.com/feeds/posts/default?alt=json";
const POSTED_SET_KEY = "posted_blogger_ids";

async function getValidAccessToken() {
  const tokens = await redis.get("x_oauth_tokens");
  if (!tokens || !tokens.access_token) {
    throw new Error("No X tokens found in Redis. Visit /api/auth/login first.");
  }

  const isExpiringSoon = !tokens.expires_at || Date.now() > tokens.expires_at - 60_000;

  if (!isExpiringSoon) {
    return tokens.access_token;
  }

  if (!tokens.refresh_token) {
    throw new Error("X access token expired and no refresh_token available.");
  }

  const clientId = process.env.X_CLIENT_ID;
  const clientSecret = process.env.X_CLIENT_SECRET;

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: clientId,
  });

  const headers = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (clientSecret) {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    headers.Authorization = `Basic ${basicAuth}`;
  }

  const refreshRes = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers,
    body: body.toString(),
  });

  const refreshed = await refreshRes.json();
  if (!refreshRes.ok || !refreshed.access_token) {
    throw new Error(`Failed to refresh X token: ${JSON.stringify(refreshed)}`);
  }

  const updatedTokens = {
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token || tokens.refresh_token,
    expires_at: Date.now() + (refreshed.expires_in || 7200) * 1000,
    updated_at: new Date().toISOString(),
  };

  await redis.set("x_oauth_tokens", updatedTokens);
  return updatedTokens.access_token;
}

function extractPosts(feedJson) {
  const entries = feedJson?.feed?.entry || [];
  return entries
    .map((entry) => {
      const id = entry?.id?.$t || "";
      const title = (entry?.title?.$t || "").trim();
      const alternateLink = (entry?.link || []).find((l) => l.rel === "alternate");
      const url = alternateLink?.href || "";
      return { id, title, url };
    })
    .filter((item) => item.id && item.title && item.url)
    .reverse(); // পুরোনো থেকে নতুন ক্রমে পোস্ট করার জন্য
}

function buildTweetText(title, url) {
  const suffix = `\n\n${url}\n\n#Crypto #CryptoNews`;
  const maxTitleLen = 280 - suffix.length;
  const cleanTitle =
    title.length > maxTitleLen ? `${title.slice(0, Math.max(0, maxTitleLen - 1))}…` : title;
  return `${cleanTitle}${suffix}`;
}

async function postTweet(accessToken, text) {
  const res = await fetch("https://api.x.com/2/tweets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`X Tweet API error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

export default async function handler(req, res) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.authorization || "";
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ ok: false, error: "Unauthorized" });
      }
    }

    const feedRes = await fetch(BLOG_FEED_URL);
    if (!feedRes.ok) {
      throw new Error(`Failed to fetch Blogger feed: ${feedRes.status}`);
    }

    const feedJson = await feedRes.json();
    const posts = extractPosts(feedJson);

    if (posts.length === 0) {
      return res.status(200).json({ ok: true, postedCount: 0, message: "No posts found." });
    }

    let accessToken = null;
    const postedResults = [];

    for (const post of posts) {
      const alreadyPosted = await redis.sismember(POSTED_SET_KEY, post.id);
      if (alreadyPosted) continue;

      if (!accessToken) {
        accessToken = await getValidAccessToken();
      }

      const tweetText = buildTweetText(post.title, post.url);
      const tweetRes = await postTweet(accessToken, tweetText);

      await redis.sadd(POSTED_SET_KEY, post.id);
      postedResults.push({
        id: post.id,
        title: post.title,
        tweetId: tweetRes?.data?.id || null,
      });
    }

    return res.status(200).json({
      ok: true,
      postedCount: postedResults.length,
      posted: postedResults,
    });
  } catch (err) {
    console.error("Cron error:", err);
    return res.status(500).json({
      ok: false,
      error: err.message || "Unexpected error",
    });
  }
}
