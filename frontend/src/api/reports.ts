// ★ v18.78 — 신고 처리 API (서버 AdminReportController, v18.72) — 디자인 ADMIN_INQUIRY_LIST_REPORTS / ADMIN_REPORT_DETAIL*
//   계정 정지는 신고 API에 따로 없음: 회원 관리의 suspendMember(/admin/members/{id}/suspend)를 부른 뒤 resolve { action: 'suspended' }.
import axiosInstance from "./axiosInstance";
import type { ApiResponse } from "../types";

export type ReportTarget = "team_notice" | "photo" | "user";
export type ReportStatus = "pending" | "resolved" | "dismissed";
export type ReportAction = "none" | "hidden" | "suspended";

// 목록 제목 앞 "[공지]" · 상세 제목 "공지 신고 · 사유" (디자인 표기)
export const TARGET_SHORT: Record<ReportTarget, string> = { team_notice: "공지", photo: "사진", user: "사용자" };
export const ACTION_LABEL: Record<ReportAction, string> = { none: "조치 없음", hidden: "콘텐츠 숨김", suspended: "계정 정지" };
// 신고 상태 표시 — 디자인 상태 4가지(대기·처리 중·처리 완료·기각). 대기인데 대상이 이미 숨겨졌거나
//   대상 회원이 이미 정지돼 있으면(다른 신고로 조치됨 등) "처리 중". tone은 adm-badge 색 클래스
export function reportStatus(r: { status: ReportStatus; suspended?: boolean; hidden?: boolean }): { label: string; tone: string } {
  if (r.status === "resolved") return { label: "처리 완료", tone: "ok" };
  if (r.status === "dismissed") return { label: "기각", tone: "" };
  return r.suspended || r.hidden ? { label: "처리 중", tone: "blue" } : { label: "대기", tone: "orange" };
}

// 현장 사진 구분 (앱 PhotoCategoryTabs와 같은 이름)
export const PHOTO_CATEGORY_LABEL: Record<string, string> = { before: "시공 전", during: "시공 중", after: "시공 후", other: "기타" };

export interface ReportRow {
  id: number;
  no: string; // R-1012
  target_type: ReportTarget;
  target_label: string;
  reason: string;
  reason_label: string;
  status: ReportStatus;
  action: ReportAction | null;
  reporter: { id: number; name: string; withdrawn: boolean } | null;
  target_user: { id: number; name: string; suspended: boolean; withdrawn: boolean } | null;
  team: { id: number | null; name: string | null } | null;
  excerpt: string;
  created_at: string;
  handled_at: string | null;
}

export interface ReportPage {
  items: ReportRow[];
  total: number;
  page: number;
  pages: number;
  counts: { all: number; pending: number; resolved: number; dismissed: number };
  summary: { pending: number; today: number; oldest_pending_hours: number | null; hidden_total: number; month?: number };
}

// 신고 시점 내용(작성자가 먼저 지워도 남음)
export interface ReportSnapshot {
  body?: string;
  pinned?: boolean;
  author_name?: string | null;
  team_name?: string | null;
  created_at?: string | null;
  file_path?: string;
  category?: string | null;
  description?: string | null;
  site_name?: string | null;
  uploader_name?: string | null;
  name?: string;
}

// 신고 대상(공지·사진)의 지금 상태 — 팀원 신고는 null
export interface ReportTargetState {
  exists: boolean;
  deleted: boolean; // 작성자가 지움
  hidden_at: string | null;
  hidden_reason: string | null;
  hidden_by?: string | null;
  can_hide: boolean;
  can_unhide: boolean;
  body?: string;
  pinned?: boolean;
  author?: { id: number; name: string } | null;
  category?: string | null;
  description?: string | null;
  site?: { id: number; name: string; deleted: boolean } | null;
  uploader?: { id: number; name: string } | null;
}

export interface ReportDetail extends ReportRow {
  detail: string | null;
  note: string | null;
  handled_by: { id: number; name: string } | null;
  snapshot: ReportSnapshot | null;
  target: ReportTargetState | null;
  photo_url: string | null; // 30분짜리 서명 링크
  target_member: {
    id: number;
    name: string;
    email: string; // 가려진 이메일
    phone: string | null;
    joined_at: string | null;
    teams: { id: number; name: string; is_leader: boolean; role?: string }[];
    suspended_at: string | null;
    suspended_reason: string | null;
    withdrawn: boolean;
  } | null;
  other_reports_count: number;
  same_target_reports: { id: number; no: string; reason: string; reason_label: string; status: ReportStatus; reporter: { id: number; name: string } | null; created_at: string }[];
  same_target_count: number; // 이 신고를 뺀 같은 대상 신고 수
  // ★ v18.78 서버에 덧붙인 필드(배포 전 서버면 없음 → 화면은 빈 값으로 처리)
  reporter_role?: string | null;
  target_user_role?: string | null;
  target_reports_30d?: number;
  previous_actions?: { hidden: number; suspended: number };
}

type WithResult = ReportDetail & { result?: Record<string, unknown> };

// status: pending | done(처리 완료+기각) | 없으면 전체
export const getReports = async (params: { status?: string; type?: string; q?: string; page?: number }) =>
  (await axiosInstance.get<ApiResponse<ReportPage>>("/api/admin/content-reports", { params })).data.data;

export const getReport = async (id: number) =>
  (await axiosInstance.get<ApiResponse<ReportDetail>>(`/api/admin/content-reports/${id}`)).data.data;

// 숨기기·숨김 풀기는 서버 안내 문구(이미 지운 글, 파일 이동 실패 등)를 그대로 보여 주려고 message까지 돌려줌
export const hideReportTarget = async (id: number, reason?: string) =>
  (await axiosInstance.post<ApiResponse<WithResult>>(`/api/admin/content-reports/${id}/hide`, reason ? { reason } : {})).data;

export const unhideReportTarget = async (id: number) =>
  (await axiosInstance.post<ApiResponse<WithResult>>(`/api/admin/content-reports/${id}/unhide`)).data;

export const resolveReport = async (id: number, action: ReportAction, note?: string) =>
  (await axiosInstance.post<ApiResponse<ReportDetail>>(`/api/admin/content-reports/${id}/resolve`, note !== undefined ? { action, note } : { action })).data.data;

export const dismissReport = async (id: number, note?: string) =>
  (await axiosInstance.post<ApiResponse<ReportDetail>>(`/api/admin/content-reports/${id}/dismiss`, note !== undefined ? { note } : {})).data.data;
