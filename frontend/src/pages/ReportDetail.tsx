// ★ v18.78 — 신고 상세 · 처리 (DESIGN-CANVAS ADMIN_REPORT_DETAIL · _PHOTO · _USER · _M)
//   앱에서 들어온 신고(팀 공지 · 팀 앨범 사진 · 팀원)를 확인하고 콘텐츠 숨기기/숨김 해제 · 사용자 이용 정지 · 처리 완료 · 기각.
//   서버 규칙(AdminReportController v18.72):
//   - 숨기기: 같은 대상의 대기 신고까지 바로 "처리 완료(숨김)"로 바뀜. 숨김 해제: 같은 대상 신고가 다시 "대기"로.
//   - 이용 정지: 회원 정지(/admin/members/{id}/suspend, 바로 로그아웃) 후 resolve { action: 'suspended' }.
//     ★ 단, 아직 숨길 수 있는 공지·사진이면 신고는 "처리 중"으로 둠(디자인 — 숨기기·처리 완료를 이어서), 숨김으로 닫힌 신고는 숨김 그대로.
//   - 처리 완료: 지금 상태로 조치를 정함(숨겨져 있으면 숨김, 대상 회원이 정지돼 있으면 정지, 아니면 조치 없음) + 처리 메모.
//   처리 기록은 서버에 따로 없어서 신고·숨김·정지·처리 시각으로 만들어 보여 줌(숨김 해제는 이 화면에서 한 것만 "방금"으로).
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { suspendMember } from "../api/admin";
import {
  ACTION_LABEL, PHOTO_CATEGORY_LABEL, TARGET_SHORT, dismissReport, getReport, hideReportTarget, reportStatus,
  resolveReport, unhideReportTarget, type ReportAction, type ReportDetail as Detail, type ReportSnapshot,
} from "../api/reports";
import Icon from "../components/Icon";
import { PageHeader, errorMessage, fmtDate, useToast } from "../components/ui";

const LIST = "/inquiries?kind=report"; // 디자인: 목록은 신고 필터(ADMIN_INQUIRY_LIST_REPORTS)
const NOTE_MAX = 500;   // 서버 resolve/dismiss note max:500
const REASON_MAX = 255; // 서버 members suspend reason max:255
// 회원 관리와 같은 아바타 색
const AVB = ["#FFE3C2", "#D6ECFF", "#D9F6F1", "#ECE5FF", "#FFE0E6"];
const AVT = ["#B95E00", "#0A6CE0", "#0B8574", "#6B4FD8", "#C23A5A"];

type Ask = null | "hide" | "unhide" | "sus" | "done" | "dismiss";
type Log = { at: string; m: string; by?: string | null };

const p2 = (n: number) => String(n).padStart(2, "0");
// "10월 15일 21:58"
function fmtMD(d?: string | null): string {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getMonth() + 1}월 ${x.getDate()}일 ${p2(x.getHours())}:${p2(x.getMinutes())}`;
}
function fmtPhone(p?: string | null): string | null {
  if (!p) return null;
  const d = p.replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return p;
}
// 확인 기한(접수 후 24시간) — "13시간 남음" / 넘기면 "3시간 지남"
function deadline(created: string): { text: string; over: boolean } {
  const ms = new Date(created).getTime() + 86_400_000 - Date.now();
  if (ms > 0) {
    const h = Math.floor(ms / 3_600_000);
    return { text: h < 1 ? "1시간 미만 남음" : `${h}시간 남음`, over: false };
  }
  const h = Math.floor(-ms / 3_600_000);
  return { text: h < 1 ? "지남" : `${h}시간 지남`, over: true };
}

function Avatar({ id, name, size }: { id: number; name: string; size: number }) {
  return (
    <div className="adm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.37), background: AVB[id % 5], color: AVT[id % 5] }}>
      {name.charAt(0)}
    </div>
  );
}

function Kv({ label, width = 80, children }: { label: string; width?: number; children: ReactNode }) {
  return (
    <div className="adm-kv" style={{ alignItems: "baseline" }}>
      <span style={{ width }}>{label}</span>
      <span style={{ fontWeight: 500, minWidth: 0, wordBreak: "break-word" }}>{children}</span>
    </div>
  );
}

function HiddenTag() {
  return <span className="rp-hidden"><Icon name="eye" size={13} color="#FFFFFF" width={2} />숨김 처리됨</span>;
}

// 디자인의 확인 창(아이콘 색·버튼 모양이 동작마다 달라서 공용 ConfirmModal 대신)
function ActionModal({ icon, tone, title, body, confirmLabel, confirmClass, busy, onCancel, onConfirm, children }: {
  icon: string; tone: [string, string]; title: string; body: string; confirmLabel: string; confirmClass: string;
  busy: boolean; onCancel: () => void; onConfirm: () => void; children?: ReactNode;
}) {
  return (
    <div className="adm-modal-bg" onClick={() => { if (!busy) onCancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-label={title} className="adm-modal" style={{ maxWidth: 440, padding: 26 }} onClick={e => e.stopPropagation()}>
        <div className="adm-modal-icon" style={{ background: tone[0], color: tone[1] }}><Icon name={icon} size={24} /></div>
        <h2>{title}</h2>
        <p>{body}</p>
        {children}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
          <button type="button" className="adm-btn" disabled={busy} onClick={onCancel}>취소</button>
          <button type="button" className={`adm-btn ${confirmClass}`} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export default function ReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [item, setItem] = useState<Detail | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const [memo, setMemo] = useState("");
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState(false);
  const [local, setLocal] = useState<Log[]>([]); // 서버에 흔적이 안 남는 동작(숨김 해제)만

  const load = useCallback(() => {
    getReport(Number(id))
      .then(setItem)
      .catch(e => { toast(errorMessage(e, "신고를 불러오지 못했어요."), true); navigate(LIST, { replace: true }); });
  }, [id, navigate, toast]);
  useEffect(() => { setItem(null); setLocal([]); setAsk(null); load(); }, [load]);

  if (!item) return <div className="adm-empty">불러오는 중…</div>;

  const t = item.target;
  const tm = item.target_member;
  const snap: ReportSnapshot = item.snapshot ?? {};
  const pending = item.status === "pending";
  const hideable = item.target_type !== "user";
  const st = reportStatus({ status: item.status, hidden: !!t?.hidden_at, suspended: !!tm?.suspended_at });
  const left = pending ? deadline(item.created_at) : null;
  const sameTotal = item.same_target_count + 1; // 이 신고 포함
  const targetName = item.target_user?.name ?? snap.author_name ?? snap.uploader_name ?? snap.name ?? "알 수 없음";
  const teamName = item.team?.name ?? snap.team_name ?? null;
  const reporterName = item.reporter ? `${item.reporter.name}${item.reporter.withdrawn ? " (탈퇴)" : ""}` : "탈퇴 회원";
  const reporterTeam = [teamName, item.reporter_role].filter(Boolean).join(" · ");
  const targetTeam = [teamName, item.target_user_role].filter(Boolean).join(" · ");

  // 버튼 상태 (디자인: 처리 완료·기각된 신고는 숨기기·정지·완료 모두 막음)
  //   ★ v18.78 디자인은 숨기기·정지 뒤에도 "처리 중"으로 두고 다른 조치를 더 할 수 있게 함. 서버 /hide는 신고를 바로
  //   "처리 완료(숨김)"로 닫으므로, 숨김으로 닫힌 신고는 정지까지는 할 수 있게(조치는 숨김 그대로 — doSuspend 참고)
  const hiddenDone = item.status === "resolved" && item.action === "hidden";
  const canHide = hideable && !!t?.can_hide && pending;
  const canUnhide = hideable && !!t?.can_unhide;
  const suspendable = !!item.target_user && !item.target_user.withdrawn && !tm?.suspended_at;
  const canSus = suspendable && (pending || hiddenDone);
  const hideNote = !hideable ? "사용자 신고는 숨길 콘텐츠가 없어요"
    : t?.hidden_at ? "숨김 처리됨"
    : t?.deleted ? "작성자가 이미 지운 내용이에요"
    : !pending ? "처리가 끝난 신고라 숨길 수 없어요" : ""; // ★ v18.78 상태 때문에 막힌 버튼도 이유를 보여 줌
  const susNote = !item.target_user ? "대상 회원 정보가 없어요"
    : item.target_user.withdrawn ? "탈퇴한 회원이에요"
    : tm?.suspended_at ? "이미 정지된 계정이에요 · 회원 관리에서 풀 수 있어요"
    : !canSus ? "처리가 끝난 신고예요 · 정지는 회원 관리에서 할 수 있어요" : "";

  // 처리 기록
  const noteText = item.note ? ` · ${item.note}` : "";
  const logs: Log[] = [{ at: item.created_at, m: `${reporterName}님이 신고했어요 (${item.reason_label})` }];
  if (t?.hidden_at) logs.push({ at: t.hidden_at, m: "콘텐츠를 숨겼어요 (팀원 모두에게 안 보임)", by: t.hidden_by });
  if (tm?.suspended_at) logs.push({ at: tm.suspended_at, m: `${tm.name}님 계정을 정지했어요${tm.suspended_reason ? ` · ${tm.suspended_reason}` : ""}` });
  if (!pending && item.handled_at) {
    logs.push({
      at: item.handled_at, by: item.handled_by?.name,
      m: item.status === "dismissed" ? `기각했어요${noteText}` : `처리 완료 (${ACTION_LABEL[item.action ?? "none"]})${noteText}`,
    });
  }
  logs.push(...local);
  logs.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const open = (a: Ask) => {
    if (a === "done" || a === "dismiss") setMemo("");
    if (a === "sus") { setReason(`신고 접수: ${item.reason_label}`); setReasonErr(false); }
    setAsk(a);
  };

  // 실행 공통 — 실패하면 서버 문구, 성공하면 최신 상세로 바꿈
  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await fn();
      setAsk(null);
    } catch (e) {
      toast(errorMessage(e, fallback), true);
    } finally {
      setBusy(false);
    }
  };

  const doHide = () => run(async () => {
    const res = await hideReportTarget(item.id);
    setItem(res.data);
    toast(res.message || "콘텐츠를 숨겼어요");
  }, "콘텐츠를 숨기지 못했어요.");

  const doUnhide = () => run(async () => {
    const res = await unhideReportTarget(item.id);
    setItem(res.data);
    setLocal(l => [...l, { at: new Date().toISOString(), m: "숨김을 풀었어요 · 이 대상 신고는 다시 처리 대기로 바뀌었어요" }]);
    toast(res.message || "숨김을 풀었어요");
  }, "숨김을 풀지 못했어요.");

  const doSuspend = async () => {
    const r = reason.trim();
    if (!r) { setReasonErr(true); return; }
    if (!item.target_user) return;
    const name = item.target_user.name;
    setBusy(true);
    try {
      await suspendMember(item.target_user.id, r);
    } catch (e) {
      toast(errorMessage(e, "계정을 정지하지 못했어요."), true);
      setBusy(false);
      return;
    }
    // ★ v18.78 디자인대로 정지만으로 신고를 닫지 않음 — 아직 숨길 수 있는 공지·사진이면 "처리 중"(대기)으로 두고
    //   숨기기나 처리 완료(메모, 조치 "정지")를 이어서 할 수 있게. 숨김으로 이미 닫힌 신고도 조치(숨김)를 그대로 둠.
    //   숨길 게 없을 때(팀원 신고·작성자가 지운 글)만 바로 처리 완료(정지)로.
    if (hiddenDone || canHide) {
      setAsk(null);
      toast(`${name}님 계정을 정지했어요`);
      try { setItem(await getReport(item.id)); } catch { load(); }
      setBusy(false);
      return;
    }
    try {
      setItem(await resolveReport(item.id, "suspended"));
      setAsk(null);
      toast(`${name}님 계정을 정지했어요`);
    } catch {
      // 정지는 됐는데 신고 처리만 실패 — 화면을 최신으로 다시 불러오고 알려 줌(처리 완료를 다시 누르면 "정지"로 기록됨)
      setAsk(null);
      load();
      toast(`${name}님 계정은 정지했지만 신고를 처리 완료로 바꾸지 못했어요. 처리 완료를 다시 눌러주세요.`, true);
    } finally {
      setBusy(false);
    }
  };

  const doneAction: ReportAction = t?.hidden_at ? "hidden" : tm?.suspended_at ? "suspended" : "none";
  const doDone = () => run(async () => {
    setItem(await resolveReport(item.id, doneAction, memo.trim() || undefined));
    toast("처리 완료로 바꿨어요");
  }, "처리 완료로 바꾸지 못했어요.");

  const doDismiss = () => run(async () => {
    setItem(await dismissReport(item.id, memo.trim() || undefined));
    toast("기각했어요");
  }, "기각하지 못했어요.");

  const memoField = (
    <>
      <label htmlFor="rp-memo" className="adm-label">처리 메모 <span style={{ fontWeight: 500, color: "#8FA3BF" }}>(선택 · 운영자만 보여요)</span></label>
      <textarea id="rp-memo" className="adm-textarea rp-modal-ta" rows={3} maxLength={NOTE_MAX} value={memo} onChange={e => setMemo(e.target.value)}
        placeholder="예: 광고 글 숨김, 1차 경고" />
    </>
  );

  return (
    <>
      <PageHeader
        crumbs={[{ label: "운영" }, { label: "고객 문의 · 신고", to: LIST }, { label: item.no }]}
        title="신고 상세"
        actions={<Link to={LIST} className="adm-btn" style={{ color: "#0A6CE0", borderColor: "#BFDBFB" }}><Icon name="chevronLeft" size={18} />목록으로</Link>}
      />

      <div className="adm-cols">
        <div className="adm-col-main">
          {/* 신고 내용 */}
          <section className="adm-card" style={{ padding: 22, gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="rp-tag lg"><Icon name="alert" size={14} color="#E5484D" width={2.2} />신고</span>
              <span className={`adm-badge ${st.tone}`} style={{ height: 26 }}>{st.label}</span>
              <span style={{ fontSize: 12, color: "#5F7290" }}>{item.no} · {fmtDate(item.created_at, true)} 접수</span>
              {left && <span style={{ fontSize: 12, fontWeight: 700, color: left.over ? "#E5484D" : "#B95E00" }}>확인 기한 {left.text}</span>}
            </div>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>{TARGET_SHORT[item.target_type]} 신고 · {item.reason_label}</h2>
            <div>
              <Kv label="신고 사유">{item.reason_label}</Kv>
              <Kv label="상세 내용"><span style={{ whiteSpace: "pre-line" }}>{item.detail || "(상세 내용 없음)"}</span></Kv>
              <Kv label="신고자">
                {reporterName}
                {reporterTeam && <span style={{ color: "#5F7290", fontWeight: 500 }}> · {reporterTeam}</span>}
              </Kv>
            </div>
            {sameTotal > 1 && (
              <div className="rp-same">
                <Icon name="info" size={15} color="#B95E00" width={2} />
                같은 대상 신고 {sameTotal}건 · 여러 사람이 같은 대상을 신고했어요
              </div>
            )}
            <span style={{ fontSize: 12, color: "#8FA3BF" }}>신고자 정보는 운영자에게만 보여요. 상대에게는 알리지 않아요.</span>
          </section>

          {/* 신고 대상 */}
          <section className="adm-card" style={{ padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <h2 className="adm-sec-title">신고 대상</h2>
              <span style={{ fontSize: 13, color: "#5F7290" }}>{targetName}님</span>
            </div>

            {item.target_type === "team_notice" && (
              <>
                <div style={{ position: "relative", border: "1px solid #E6F0FA", borderRadius: 14, padding: 16, display: "flex", flexDirection: "column", gap: 10, background: "#FFFFFF" }}>
                  {t?.hidden_at && <HiddenTag />}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Avatar id={item.target_user?.id ?? 0} name={targetName} size={38} />
                    <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>
                        {targetName}
                        {item.target_user_role && <span className="rp-role">{item.target_user_role}</span>}
                      </span>
                      <span style={{ fontSize: 12, color: "#5F7290" }}>
                        {[teamName, "팀 공지", fmtMD(snap.created_at)].filter(Boolean).join(" · ")}{snap.pinned ? " · 맨 위 고정" : ""}
                      </span>
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-line", wordBreak: "break-word" }}>{snap.body || "(내용 없음)"}</p>
                </div>
                {t?.deleted && <span className="adm-hint">작성자가 이미 지운 공지예요. 신고 때 남긴 내용을 보여 드려요.</span>}
                {t?.exists && !t.deleted && t.body !== undefined && snap.body !== undefined && t.body !== snap.body && (
                  <div style={{ padding: "12px 14px", borderRadius: 10, background: "#F7FAFD", display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#5F7290" }}>신고 후 수정된 지금 내용</span>
                    <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-line", wordBreak: "break-word" }}>{t.body}</p>
                  </div>
                )}
              </>
            )}

            {item.target_type === "photo" && (
              <>
                <div style={{ position: "relative", display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
                  {t?.hidden_at && <HiddenTag />}
                  {item.photo_url ? (
                    <a href={item.photo_url} target="_blank" rel="noreferrer" className="rp-photo" aria-label="신고된 사진 크게 보기">
                      <img src={item.photo_url} alt="신고된 사진" />
                    </a>
                  ) : (
                    <div role="img" aria-label="신고된 사진" className="rp-photo">
                      <Icon name="image" size={40} color="#6E82A3" />
                      사진 파일을 찾을 수 없어요
                    </div>
                  )}
                  <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                    <div>
                      <Kv label="올린 사람" width={70}>{targetName}{targetTeam && ` (${targetTeam})`}</Kv>
                      <Kv label="현장" width={70}>{t?.site?.name ?? snap.site_name ?? "-"}{t?.site?.deleted ? " (삭제된 현장)" : ""}</Kv>
                      <Kv label="구분" width={70}>{(() => { const c = t?.category ?? snap.category; return c ? PHOTO_CATEGORY_LABEL[c] ?? c : "-"; })()}</Kv>
                      <Kv label="올린 날짜" width={70}>{fmtDate(snap.created_at, true)}</Kv>
                      {(t?.description ?? snap.description) && <Kv label="설명" width={70}>{t?.description ?? snap.description}</Kv>}
                    </div>
                  </div>
                </div>
                {t?.deleted && <span className="adm-hint">작성자가 이미 지운 사진이에요. 신고 때 남긴 사본을 보여 드려요.</span>}
              </>
            )}

            {item.target_type === "user" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <Avatar id={tm?.id ?? item.target_user?.id ?? 0} name={targetName} size={48} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                    <b style={{ fontSize: 17 }}>{targetName}</b>
                    <span style={{ fontSize: 12, color: "#5F7290", wordBreak: "break-all" }}>{[tm?.email, fmtPhone(tm?.phone)].filter(Boolean).join(" · ") || "-"}</span>
                  </span>
                  {tm?.suspended_at && <span className="adm-badge red" style={{ marginLeft: "auto" }}>정지된 계정</span>}
                  {!tm?.suspended_at && tm?.withdrawn && <span className="adm-badge" style={{ marginLeft: "auto" }}>탈퇴한 회원</span>}
                </div>
                {tm && (
                  <div>
                    <Kv label="가입일" width={70}>{fmtDate(tm.joined_at)}</Kv>
                    <Kv label="소속 팀" width={70}>{tm.teams.map(x => `${x.name} (${x.role ?? (x.is_leader ? "팀장" : "팀원")})`).join(", ") || "없음"}</Kv>
                    <Kv label="받은 신고" width={70}>
                      {item.target_reports_30d !== undefined ? `${item.target_reports_30d}건 (최근 30일)` : `${item.other_reports_count + 1}건 (전체)`}
                    </Kv>
                    <Kv label="이전 조치" width={70}>
                      {(() => {
                        const pa = item.previous_actions;
                        // ★ v18.78 suspended는 정지 횟수가 아니라 "정지로 처리한 다른 신고 수"(정지 한 번에 여러 신고를 닫을 수 있음)
                        const parts = [pa?.hidden ? `콘텐츠 숨김 ${pa.hidden}건` : "", pa?.suspended ? `정지로 처리한 신고 ${pa.suspended}건` : ""].filter(Boolean);
                        return pa ? parts.join(" · ") || "없음" : "-";
                      })()}
                    </Kv>
                    {tm.suspended_at && <Kv label="정지 사유" width={70}>{tm.suspended_reason || "-"} <span style={{ color: "#5F7290" }}>({fmtDate(tm.suspended_at)})</span></Kv>}
                  </div>
                )}
                {tm && !tm.withdrawn && (
                  <Link to={`/members?open=${tm.id}`} style={{ alignSelf: "flex-start", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>회원 관리에서 보기 ›</Link>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="adm-col-side">
          {/* 처리 */}
          <section className="adm-card" style={{ gap: 12 }}>
            <h2 className="adm-sec-title">처리</h2>
            <button type="button" className="rp-act" disabled={!canHide || busy} aria-disabled={!canHide} onClick={() => open("hide")}>
              <Icon name="eye" size={18} />콘텐츠 숨기기
            </button>
            {(hideNote || canUnhide) && (
              <span className="rp-note">
                {hideNote}
                {canUnhide && <button type="button" className="adm-link-btn" disabled={busy} onClick={() => open("unhide")}>숨김 해제</button>}
              </span>
            )}
            <button type="button" className="rp-act danger" disabled={!canSus || busy} aria-disabled={!canSus} onClick={() => open("sus")}>
              <Icon name="suspend" size={18} />사용자 이용 정지
            </button>
            {susNote && <span className="rp-note">{susNote}</span>}
            <button type="button" className="rp-act primary" disabled={!pending || busy} aria-disabled={!pending} onClick={() => open("done")}>
              <Icon name="check" size={18} />처리 완료
            </button>
            {pending && (
              <button type="button" className="rp-act text" disabled={busy} onClick={() => open("dismiss")}>
                문제없음 · 신고 기각
              </button>
            )}
            <span style={{ fontSize: 12, color: "#5F7290", lineHeight: 1.6 }}>
              숨긴 콘텐츠는 팀원 모두에게 보이지 않아요. 이용 정지하면 바로 로그아웃되고 회원 관리에서 풀 수 있어요.
            </span>
          </section>

          {/* 처리 기록 */}
          <section className="adm-card" style={{ gap: 4 }}>
            <h2 className="adm-sec-title">처리 기록</h2>
            {logs.map((l, i) => (
              <div key={i} className="rp-log">
                <span className="dot" />
                <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, wordBreak: "break-word" }}>{l.m}</span>
                  <span style={{ fontSize: 12, color: "#5F7290" }}>{fmtDate(l.at, true)}{l.by ? ` · ${l.by}` : ""}</span>
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>

      {ask === "hide" && (
        <ActionModal icon="eye" tone={["#EAF4FF", "#0A6CE0"]} title="이 콘텐츠를 숨길까요?"
          body="숨기면 팀원 모두에게 보이지 않아요. 처리 기록에 남고, 필요하면 다시 보이게 할 수 있어요."
          confirmLabel="숨기기" confirmClass="primary" busy={busy} onCancel={() => setAsk(null)} onConfirm={doHide} />
      )}
      {ask === "unhide" && (
        <ActionModal icon="eye" tone={["#EAF4FF", "#0A6CE0"]} title="숨김을 풀까요?"
          body="다시 팀원 모두에게 보여요. 이 대상의 신고는 다시 처리 대기로 바뀌어요."
          confirmLabel="숨김 해제" confirmClass="primary" busy={busy} onCancel={() => setAsk(null)} onConfirm={doUnhide} />
      )}
      {ask === "sus" && (
        <ActionModal icon="suspend" tone={["#FFECEC", "#E5484D"]} title={`${item.target_user?.name ?? targetName}님 계정을 정지할까요?`}
          body="정지하면 바로 로그아웃되고, 해제할 때까지 앱에 로그인할 수 없어요."
          confirmLabel="정지" confirmClass="danger" busy={busy} onCancel={() => setAsk(null)} onConfirm={doSuspend}>
          <label htmlFor="rp-sus-reason" className="adm-label">정지 사유</label>
          <textarea id="rp-sus-reason" className="adm-textarea rp-modal-ta" rows={3} maxLength={REASON_MAX} value={reason}
            onChange={e => { setReason(e.target.value); setReasonErr(false); }} placeholder="정지 사유를 입력해주세요" />
          {reasonErr && <span role="alert" style={{ fontSize: 12, fontWeight: 600, color: "#E5484D" }}>정지 사유를 입력해주세요.</span>}
        </ActionModal>
      )}
      {ask === "done" && (
        <ActionModal icon="check" tone={["#E2F8F4", "#0B8574"]} title="처리 완료로 바꿀까요?"
          body={`완료로 바꾸면 신고 목록의 완료 탭으로 옮겨져요. 조치: ${ACTION_LABEL[doneAction]}`}
          confirmLabel="처리 완료" confirmClass="primary" busy={busy} onCancel={() => setAsk(null)} onConfirm={doDone}>
          {memoField}
        </ActionModal>
      )}
      {ask === "dismiss" && (
        <ActionModal icon="info" tone={["#EEF2F7", "#5F7290"]} title="이 신고를 기각할까요?"
          body="문제가 없다고 보고 조치 없이 닫아요. 신고 목록의 완료 탭으로 옮겨져요."
          confirmLabel="기각" confirmClass="primary" busy={busy} onCancel={() => setAsk(null)} onConfirm={doDismiss}>
          {memoField}
        </ActionModal>
      )}
    </>
  );
}
