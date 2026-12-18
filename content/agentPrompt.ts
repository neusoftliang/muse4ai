import { SITE_URL } from "./site";
import { localizedPath } from "./i18n";
import type { Locale } from "./types";

/**
 * "Copy instructions for your agent" (R3-SKILL.7, AC-SKILL-07): a short note
 * the user pastes into any agent. It carries this PC's real local MCP address
 * and never an API key — the user adds the key in the agent's own settings.
 */
export function agentInstructions(locale: Locale | "zh-CN", mcpUrl: string): string {
  const guide = `${SITE_URL}${localizedPath("/docs/agent-skill", locale === "vi" ? "vi" : "en")}`;
  if (locale === "zh-CN") {
    return [
      "请使用 Muse4AI，通过我的 Muse 账号生成图片、短视频和问答回复。",
      `- MCP 服务器：${mcpUrl}（HTTP。请在 Authorization 标头中使用我另行提供的 Muse4AI 密钥，切勿把密钥写入聊天）。`,
      "- 先调用 muse_status，查看可用的任务类型和剩余配额。",
      "- 为每个新请求分配独立的 request_id，并通过 muse_get_job 的 wait_seconds 参数等待结果。",
      "- 请勿重复提交运行中或待确认的任务，也不要循环生成。每次生成都会消耗我的 Muse 配额。",
      `- 完整指南：${guide}`,
    ].join("\n");
  }
  if (locale === "vi") {
    return [
      "Hãy dùng Muse4AI để tạo ảnh, video ngắn và câu trả lời bằng tài khoản Muse của tôi, và giao việc cho các nhân viên AI của tôi.",
      `- Máy chủ MCP: ${mcpUrl} (HTTP, cần header Authorization với khoá Muse4AI tôi đưa riêng — không ghi khoá vào chat).`,
      "- Gọi muse_status trước để xem loại việc nào đang bật và hạn mức còn lại.",
      "- Mỗi yêu cầu mới có một request_id riêng; chờ kết quả bằng muse_get_job với wait_seconds.",
      "- Không gửi lại việc đang chạy hoặc đang cần xem lại; không tạo lặp vô hạn vì mỗi lượt dùng hạn mức Muse của tôi.",
      "- Nếu trong công cụ của bạn có employee_list thì tôi có nhân viên AI: chọn nhân viên theo mô tả, gọi bằng tên (handle), giao việc bằng task_create kèm request_id riêng, chờ bằng task_wait rồi đọc kết quả. Không tự giao lại hay chạy lại một việc đang chậm hoặc bị lỗi — hãy hỏi tôi trước.",
      `- Hướng dẫn đầy đủ: ${guide}`,
    ].join("\n");
  }
  return [
    "Use Muse4AI to create images, short videos and answers with my Muse account, and to give tasks to my AI employees.",
    `- MCP server: ${mcpUrl} (HTTP; it needs an Authorization header with the Muse4AI key I give you separately — never put the key in chat).`,
    "- Call muse_status first to see which kinds are on and how much usage is left.",
    "- Give every new request its own request_id and wait for results with muse_get_job and wait_seconds.",
    "- Never resend a job that is running or needs review, and do not loop generations: each one uses my Muse usage limit.",
    "- If employee_list is among your tools, I have AI employees: pick one by its description, address it by its handle, assign work with task_create and its own request_id, wait with task_wait, then read the result. Never re-assign or rerun a task that is slow or failed on your own — ask me first.",
    `- Full guide: ${guide}`,
  ].join("\n");
}
