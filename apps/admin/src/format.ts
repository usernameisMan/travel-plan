export function formatTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", { hour12: false });
}

export const SHARE_TYPE_LABELS: Record<string, string> = {
  private: "私密",
  free: "免费",
  code_gated: "凭码",
};

export const TX_TYPE_LABELS: Record<string, string> = {
  admin_adjust: "管理员调整",
  batch_code_mint: "生码",
  credit_unification: "旧积分折算",
  credit_pack_purchase: "购买积分",
  ai_exchange: "兑换 AI 点数",
  referral_reward: "邀请奖励",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  credits_adjust: "调整积分",
  route_disable: "下架路线",
  route_enable: "解除下架",
  admin_add: "添加管理员",
  admin_remove: "删除管理员",
  feedback_accept: "受理反馈",
  feedback_resolve: "解决反馈",
  account_migrate: "账号迁移",
  account_bind: "小程序账号并入（用户自己绑定）",
  announcement_publish: "发布公告",
  announcement_withdraw: "撤下公告",
};

export const FEEDBACK_STATUS_LABELS: Record<string, string> = {
  open: "待处理",
  accepted: "已受理",
  resolved: "已解决",
};

export interface Paged<T> {
  success: boolean;
  data: T[];
  total?: number;
  page: number;
  pageSize: number;
}
