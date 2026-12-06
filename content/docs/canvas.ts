import type { DocArticle, L } from "../types";

// This article is only shown in the Simplified Chinese desktop guide.
const chinese = (text: string): L => ({ en: text, vi: text });

export const DOC_CANVAS_ZH: DocArticle = {
  slug: "canvas",
  chapter: "studio",
  order: 6,
  title: chinese("使用画布"),
  summary: chinese("在画布上整理素材和生成节点，连线引用素材，并从结果继续 Muse 对话。"),
  before: [chinese("生成前，请准备已登录且有剩余配额的 Muse 账号。可以先搭画布、导入素材。")],
  steps: [
    {
      title: chinese("1. 新建画布"),
      body: chinese("在左侧栏打开**画布**，点击**新建画布**。输入名称，再点**创建画布**。打开画布后，点击顶部的画布名称，可以新建、切换或重命名画布。"),
      shot: "canvas-create",
    },
    {
      title: chinese("2. 导入素材并添加节点"),
      body: chinese("点击底部的**上传素材**，或把 PNG、JPEG、WebP、MP4 文件拖进画布。点击**图片节点**或**视频节点**添加生成节点。拖动节点标题栏可移动节点，拖动画布空白处可平移视图，点击**适应全局**可查看所有节点。"),
    },
    {
      title: chinese("3. 连线并在提示词中引用素材"),
      body: chinese("按住源节点右侧的 **+**，拖到目标节点上。也可以打开源节点的 **+** 菜单，直接创建一个已连线的节点。点击目标节点打开提示词框，输入 **@** 并选择已连接的素材。比如，把山景照片连到视频节点，再在提示词里引用这张图并描述镜头如何运动。"),
      shot: "canvas-reference",
    },
    {
      title: chinese("4. 提交生成并查看进度"),
      body: chinese("点击提示词框里的向上箭头**提交**。节点会显示任务进度，也可以到[队列](/docs/queue)查看详情。如果连线的上游节点还没有结果，请先完成上游生成，再提交下游节点。"),
    },
    {
      title: chinese("5. 查看结果并继续 Muse 对话"),
      body: chinese("用结果上的按钮预览或下载。节点标题栏出现气泡图标时，点击打开 **Muse 会话**。选择**问答**、**生图**或**创建视频**，再发送下一条消息。继续对话需要原生成账号支持 HTTP，且运行方式为**自动**或**仅 HTTP**。"),
      shot: "canvas-result",
    },
  ],
  success: chinese("生成结果会显示在节点上，完成的文件也可以在[素材库](/docs/library)找到。"),
  troubleshoot: [
    {
      q: chinese("为什么素材连不上？"),
      a: chinese("图片节点只接收参考图片。视频节点可以使用图片，也可以用一个 MP4 和最多三张参考图进行视频编辑。要断开连线，把鼠标移到线上，再点剪刀图标。"),
    },
  ],
  related: ["reference-files", "queue", "library"],
  appRoute: "/canvas",
  updated: "2026-12-06",
};

export const CANVAS_SHOTS_ZH: Readonly<Record<string, { w: number; h: number; alt: L }>> = {
  "canvas-create": { w: 2880, h: 1800, alt: chinese("新建画布对话框，已输入项目名称。") },
  "canvas-reference": { w: 2880, h: 1800, alt: chinese("参考图已连到视频节点，并通过 @ 插入提示词。") },
  "canvas-result": { w: 2880, h: 1800, alt: chinese("视频生成结果和右侧打开的 Muse 对话。") },
};
