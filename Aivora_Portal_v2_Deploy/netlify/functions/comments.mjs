import { getStore } from "@netlify/blobs";

function verifyToken(token) {
  try {
    const p = JSON.parse(atob(token));
    if (!p.u) return null;
    if (Date.now() - p.t > 30 * 24 * 60 * 60 * 1000) return null;
    return p.u;
  } catch {
    return null;
  }
}

export default async (req) => {
  const store = getStore({ name: "aivora-comments", consistency: "strong" });
  const method = req.method;

  // ── GET: 获取全部评论 ──
  if (method === "GET") {
    const result = await store.list();
    if (!result.blobs.length) return Response.json([]);
    const comments = await Promise.all(
      result.blobs.map((b) => store.get(b.key, { type: "json" }))
    );
    return Response.json(comments.filter(Boolean).sort((a, b) => a.createdAt - b.createdAt));
  }

  // ── POST: 增删改 ──
  if (method === "POST") {
    const body = await req.json().catch(() => ({}));
    const { token, action, commentId, text, docX, docY, nickname, pageKey } = body;

    const username = verifyToken(token);
    if (!username) return Response.json({ error: "请先登录" }, { status: 401 });

    // 新增评论
    if (action === "add") {
      if (!text?.trim()) return Response.json({ error: "内容不能为空" }, { status: 400 });
      const id = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const comment = {
        id,
        username,
        nickname: nickname || username,
        text: text.trim(),
        docX,   // 位置 x（相对文档左边，px）
        docY,   // 位置 y（相对文档顶部，px）
        pageKey: pageKey || "main",
        replies: [],
        collapsed: false,
        createdAt: Date.now(),
      };
      await store.setJSON(id, comment);
      return Response.json(comment);
    }

    // 回复评论
    if (action === "reply") {
      if (!commentId || !text?.trim()) return Response.json({ error: "参数缺失" }, { status: 400 });
      const comment = await store.get(commentId, { type: "json" });
      if (!comment) return Response.json({ error: "评论不存在" }, { status: 404 });
      comment.replies.push({
        id: `r_${Date.now()}`,
        username,
        nickname: nickname || username,
        text: text.trim(),
        createdAt: Date.now(),
      });
      await store.setJSON(commentId, comment);
      return Response.json(comment);
    }

    // 删除评论
    if (action === "delete") {
      if (!commentId) return Response.json({ error: "缺少 commentId" }, { status: 400 });
      const comment = await store.get(commentId, { type: "json" });
      if (!comment) return Response.json({ error: "评论不存在" }, { status: 404 });
      if (comment.username !== username) return Response.json({ error: "无权删除" }, { status: 403 });
      await store.delete(commentId);
      return Response.json({ ok: true });
    }

    // 折叠/展开
    if (action === "toggle") {
      if (!commentId) return Response.json({ error: "缺少 commentId" }, { status: 400 });
      const comment = await store.get(commentId, { type: "json" });
      if (!comment) return Response.json({ error: "评论不存在" }, { status: 404 });
      comment.collapsed = !comment.collapsed;
      await store.setJSON(commentId, comment);
      return Response.json(comment);
    }
  }

  return Response.json({ error: "不支持的请求方式" }, { status: 405 });
};

export const config = { path: "/api/comments" };
