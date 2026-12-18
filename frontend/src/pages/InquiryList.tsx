// ★ v18.43 — 고객 문의 목록 (DESIGN-CANVAS ADMIN_INQUIRY_LIST)
// ★ v18.78 — 디자인 ADMIN_INQUIRY_LIST_REPORTS: "고객 문의 · 신고" — 유형 칩(전체 유형 · 문의 · 신고 N)으로
//   앱에서 들어온 신고(Apple 1.2)를 같은 목록에서 처리. 전체 유형은 디자인 순서대로 신고를 위에, 문의를 아래에 보여 줌
//   (서버 목록이 따로라 같은 페이지 번호로 둘 다 불러 이어 붙임). 유형은 주소(?kind=report)에 남겨서
//   신고 상세의 "목록으로"가 신고 필터로 돌아오게 함. 요약 카드·탭 숫자는 서버 counts/summary(필터와 무관)로 계산.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CATEGORY_LABEL, getInquiries, type InquiryCategory, type InquiryPage } from "../api/operator";
import { TARGET_SHORT, getReports, reportStatus, type ReportPage, type ReportRow } from "../api/reports";
import Icon from "../components/Icon";
import { PageHeader, SearchInput, Segmented, errorMessage, fmtDate, useToast } from "../components/ui";

type Tab = "all" | "pending" | "answered";
type Kind = "all" | "inquiry" | "report";

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = window.setTimeout(() => setV(value), ms); return () => window.clearTimeout(t); }, [value, ms]);
  return v;
}

// 접수 후 지난 시간 ("14시간", "2일")
export function ageText(from: string): string {
  const h = Math.floor((Date.now() - new Date(from).getTime()) / 3_600_000);
  if (h < 1) return "1시간 미만";
  return h < 48 ? `${h}시간` : `${Math.floor(h / 24)}일`;
}

function minutesText(m: number | null): string {
  if (m === null) return "-";
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`;
}

// 표 한 줄 (문의·신고 공통)
type Row = {
  key: string; isReport: boolean; no: string; type: string; title: string; member: string;
  created_at: string; label: string; tone: string; wait: boolean; to: string; act: string;
};

function reportRow(r: ReportRow): Row {
  const st = reportStatus({ status: r.status, suspended: r.target_user?.suspended });
  const reporter = r.reporter ? `${r.reporter.name}${r.reporter.withdrawn ? " (탈퇴)" : ""}` : "탈퇴 회원";
  return {
    key: `r${r.id}`, isReport: true, no: r.no, type: "신고",
    title: `[${TARGET_SHORT[r.target_type]}] ${r.reason_label} — ${r.target_user?.name ?? "알 수 없음"}`,
    member: reporter, created_at: r.created_at, label: st.label, tone: st.tone, wait: r.status === "pending",
    to: `/inquiries/reports/${r.id}`, act: r.status === "pending" ? "처리하기" : "보기",
  };
}

export default function InquiryList() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("kind") === "report" ? "report" : params.get("kind") === "inquiry" ? "inquiry" : "all";
  const [tab, setTab] = useState<Tab>("all");
  const [category, setCategory] = useState<"" | InquiryCategory>("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InquiryPage | null>(null);
  const [reports, setReports] = useState<ReportPage | null>(null);
  const [loading, setLoading] = useState(true);
  const query = useDebounced(q);

  // 요약 카드·칩 숫자는 두 목록 모두 필요해서 유형과 상관없이 둘 다 불러옴(문의 유형 필터는 문의에만)
  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      getInquiries({ status: tab === "all" ? undefined : tab, category: category || undefined, q: query || undefined, page })
        .then(setData)
        .catch(e => toast(errorMessage(e, "문의 목록을 불러오지 못했어요."), true)),
      getReports({ status: tab === "all" ? undefined : tab === "pending" ? "pending" : "done", q: query || undefined, page })
        .then(setReports)
        .catch(e => toast(errorMessage(e, "신고 목록을 불러오지 못했어요."), true)),
    ]).finally(() => setLoading(false));
  }, [tab, category, query, page, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [tab, category, query, kind]);

  const pickKind = (k: Kind) => {
    if (k !== "inquiry") setCategory("");
    setParams(k === "all" ? {} : { kind: k }, { replace: true });
  };

  const s = data?.summary;
  const rs = reports?.summary;
  const topCats = s ? Object.entries(s.month_by_category).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 2)
    .map(([k, v]) => `${CATEGORY_LABEL[k as InquiryCategory]} ${v}`).join(" · ") : "";
  const showInq = kind !== "report";
  const showRep = kind !== "inquiry";

  // 탭 숫자 — 선택한 유형 기준(전체 유형은 문의+신고). 신고 "완료" = 처리 완료 + 기각
  const rc = reports?.counts;
  const cnt = {
    all: (showInq ? data?.counts.all ?? 0 : 0) + (showRep ? rc?.all ?? 0 : 0),
    pending: (showInq ? data?.counts.pending ?? 0 : 0) + (showRep ? rc?.pending ?? 0 : 0),
    done: (showInq ? data?.counts.answered ?? 0 : 0) + (showRep ? (rc?.resolved ?? 0) + (rc?.dismissed ?? 0) : 0),
  };
  const ready = data !== null || reports !== null;

  const rows: Row[] = [
    ...(showRep ? (reports?.items ?? []).map(reportRow) : []),
    ...(showInq ? (data?.items ?? []).map((r): Row => {
      const wait = r.status === "pending";
      return {
        key: `q${r.id}`, isReport: false, no: r.no, type: CATEGORY_LABEL[r.category], title: r.title, member: r.user?.name ?? "탈퇴 회원",
        created_at: r.created_at, label: wait ? "대기" : "답변 완료", tone: wait ? "orange" : "ok", wait,
        to: `/inquiries/${r.id}`, act: wait ? "답변하기" : "보기",
      };
    }) : []),
  ];
  const pages = Math.max(showInq ? data?.pages ?? 1 : 1, showRep ? reports?.pages ?? 1 : 1);
  const total = (showInq ? data?.total ?? 0 : 0) + (showRep ? reports?.total ?? 0 : 0);

  // 이번 달 접수 — 서버에 신고 month가 있으면(v18.78) "문의 N · 신고 N", 없으면 예전처럼 문의 유형 상위 2개
  const monthRep = rs?.month;
  const monthTotal = s ? s.month + (monthRep ?? 0) : null;
  const repPendingSub = !rs ? "-" : rs.pending === 0 ? "대기 중인 신고 없음"
    : rs.oldest_pending_hours != null && rs.oldest_pending_hours >= 24 ? `가장 오래된 신고 ${rs.oldest_pending_hours}시간 · 기한 지남`
    : "24시간 안에 확인해야 해요";

  const kinds: { k: Kind; label: string }[] = [
    { k: "all", label: "전체 유형" },
    { k: "inquiry", label: "문의" },
    { k: "report", label: `신고${rs ? ` ${rs.pending}` : ""}` },
  ];

  return (
    <>
      <PageHeader crumbs={[{ label: "운영" }, { label: "고객 문의" }]} title="고객 문의 · 신고" />

      <div className="adm-minis">
        <div className="adm-mini">
          <span className="adm-mini-label">신고 처리 대기</span>
          <span className="adm-mini-value" style={{ color: "#E5484D" }}>{rs?.pending ?? "-"}건</span>
          <span className="adm-mini-sub">{repPendingSub}</span>
        </div>
        <div className="adm-mini">
          <span className="adm-mini-label">답변 대기</span>
          <span className="adm-mini-value" style={{ color: "#B95E00" }}>{s?.pending ?? "-"}건</span>
          <span className="adm-mini-sub">{s?.oldest_pending_hours != null ? `가장 오래된 문의 ${s.oldest_pending_hours}시간` : "대기 중인 문의 없음"}</span>
        </div>
        <div className="adm-mini">
          <span className="adm-mini-label">오늘 접수</span>
          <span className="adm-mini-value" style={{ color: "#0A6CE0" }}>{s || rs ? (s?.today ?? 0) + (rs?.today ?? 0) : "-"}건</span>
          <span className="adm-mini-sub">{new Date().getMonth() + 1}월 {new Date().getDate()}일 기준</span>
        </div>
        <div className="adm-mini">
          <span className="adm-mini-label">이번 주 답변</span>
          <span className="adm-mini-value" style={{ color: "#0B8574" }}>{s?.answered_week ?? "-"}건</span>
          <span className="adm-mini-sub">평균 첫 답변 {minutesText(s?.avg_first_answer_minutes ?? null)}</span>
        </div>
        <div className="adm-mini">
          <span className="adm-mini-label">이번 달 접수</span>
          <span className="adm-mini-value">{monthTotal ?? "-"}건</span>
          <span className="adm-mini-sub">{s && monthRep !== undefined ? `문의 ${s.month} · 신고 ${monthRep}` : topCats || "-"}</span>
        </div>
      </div>

      <section className="adm-card">
        <div className="adm-toolbar">
          <Segmented<Tab> width={340} value={tab} onChange={setTab} items={[
            { label: `전체 ${ready ? cnt.all : ""}`, value: "all" },
            { label: `대기 ${ready ? cnt.pending : ""}`, value: "pending" },
            { label: `완료 ${ready ? cnt.done : ""}`, value: "answered" },
          ]} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div role="group" aria-label="유형 필터" style={{ display: "flex", gap: 6 }}>
              {kinds.map(it => (
                <button key={it.k} type="button" aria-pressed={kind === it.k} onClick={() => pickKind(it.k)}
                  className={`rp-kind${it.k === "report" ? " rep" : ""}${kind === it.k ? " on" : ""}`}>
                  {it.label}
                </button>
              ))}
            </div>
            {/* 문의 유형(이용 방법·오류 신고 …)은 "문의"만 볼 때 */}
            {kind === "inquiry" && (
              <select className="adm-select" aria-label="문의 유형" value={category} onChange={e => setCategory(e.target.value as "" | InquiryCategory)}>
                <option value="">모든 문의 유형</option>
                {(Object.keys(CATEGORY_LABEL) as InquiryCategory[]).map(k => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}
              </select>
            )}
            <SearchInput label="문의 검색" placeholder="제목 · 회원명 · 휴대폰 번호 검색" value={q} onChange={setQ} />
          </div>
        </div>

        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr><th>번호</th><th>유형</th><th>제목 · 신고 대상</th><th>회원 · 신고자</th><th className="adm-hide-m">접수 일시</th><th>상태</th><th className="adm-hide-m">대기 시간</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key} className="clickable" onClick={() => navigate(r.to)}>
                  <td className="muted nowrap">{r.no}</td>
                  <td className="nowrap">
                    {r.isReport ? <span className="rp-tag"><Icon name="alert" size={13} color="#E5484D" width={2.2} />신고</span> : r.type}
                  </td>
                  <td><Link to={r.to} style={{ color: "#102A56", textDecoration: "none", fontWeight: 600 }} onClick={e => e.stopPropagation()}>{r.title}</Link></td>
                  <td className="nowrap">{r.member}</td>
                  <td className="muted nowrap adm-hide-m">{fmtDate(r.created_at, true)}</td>
                  <td><span className={`adm-badge ${r.tone}`}>{r.label}</span></td>
                  <td className="nowrap adm-hide-m">{r.wait && <span style={{ fontSize: 12, fontWeight: 700, color: "#B95E00" }}>{ageText(r.created_at)} 경과</span>}</td>
                  <td><Link to={r.to} style={{ fontSize: 13, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }} onClick={e => e.stopPropagation()}>{r.act}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && ready && rows.length === 0 && (
          <div className="adm-empty">{q ? "검색 결과가 없어요." : kind === "report" ? "해당 상태의 신고가 없어요." : "해당 상태의 문의가 없어요."}</div>
        )}
        {ready && pages > 1 && (
          <div className="adm-pager">
            <button type="button" className="adm-btn sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>이전</button>
            <span style={{ fontSize: 13, color: "#5F7290", alignSelf: "center" }}>{page} / {pages} · 총 {total}건</span>
            <button type="button" className="adm-btn sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>다음</button>
          </div>
        )}
      </section>
    </>
  );
}
