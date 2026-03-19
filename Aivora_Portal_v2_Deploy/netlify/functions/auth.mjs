import { getStore } from "@netlify/blobs";

// Simple password hash using Web Crypto
async function hashPwd(password) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(password + "aivora2025salt"));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Generate a session token
function makeToken(username, pwdHash) {
  return btoa(JSON.stringify({ u: username, h: pwdHash.slice(0, 12), t: Date.now() }));
}

// Verify token and return username, or null
export function verifyToken(token) {
  try {
    const p = JSON.parse(atob(token));
    if (!p.u) return null;
    // Token valid for 30 days
    if (Date.now() - p.t > 30 * 24 * 60 * 60 * 1000) return null;
    return p.u;
  } catch {
    return null;
  }
}

export default async (req) => {
  const body = await req.json().catch(() => ({}));
  const { username, password, nickname, action } = body;

  if (!username || !password) {
    return Response.json({ error: "用户名和密码不能为空" }, { status: 400 });
  }

  const store = getStore({ name: "aivora-users", consistency: "strong" });
  const pwdHash = await hashPwd(password);

  // ── 注册 ──
  if (action === "register") {
    if (!nickname?.trim()) return Response.json({ error: "请输入昵称" }, { status: 400 });
    const existing = await store.get(username.toLowerCase());
    if (existing) return Response.json({ error: "用户名已被占用，请换一个" }, { status: 409 });
    await store.setJSON(username.toLowerCase(), {
      username: username.toLowerCase(),
      nickname: nickname.trim(),
      pwdHash,
      createdAt: Date.now(),
    });
    return Response.json({
      ok: true,
      token: makeToken(username.toLowerCase(), pwdHash),
      nickname: nickname.trim(),
      username: username.toLowerCase(),
    });
  }

  // ── 登录 ──
  if (action === "login") {
    const user = await store.get(username.toLowerCase(), { type: "json" });
    if (!user) return Response.json({ error: "用户不存在，请先注册" }, { status: 401 });
    if (user.pwdHash !== pwdHash) return Response.json({ error: "密码错误" }, { status: 401 });
    return Response.json({
      ok: true,
      token: makeToken(username.toLowerCase(), pwdHash),
      nickname: user.nickname,
      username: username.toLowerCase(),
    });
  }

  return Response.json({ error: "未知操作" }, { status: 400 });
};

export const config = { path: "/api/auth" };
