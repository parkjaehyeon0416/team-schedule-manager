// ★ v18.40~41 — 현장메이트 운영자 전용 웹 관리자 (http://서버/admin, DESIGN-CANVAS ADMIN_*)
//   웹 로그인은 운영자 계정만 가능(서버 정책). 팀장용 화면은 모바일 앱으로 일원화.
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import AdminLayout from "./components/Layout/AdminLayout";
import { ToastProvider } from "./components/ui";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import NoticeList from "./pages/NoticeList";
import NoticeEdit from "./pages/NoticeEdit";
import EventList from "./pages/EventList";
import EventEdit from "./pages/EventEdit";
import Operators from "./pages/Operators";
import Members from "./pages/Members";
import ComingSoon from "./pages/ComingSoon";
import InquiryList from "./pages/InquiryList";
import InquiryDetail from "./pages/InquiryDetail";
import ReportDetail from "./pages/ReportDetail";
import SmsSend from "./pages/SmsSend";
import SmsTemplates from "./pages/SmsTemplates";
import SmsTemplateEdit from "./pages/SmsTemplateEdit";
import Stats from "./pages/Stats";
import SetPassword from "./pages/SetPassword";
import { useAuthStore } from "./store/authStore";

// ★ v18.78 새 신고 알림 메일(ContentReportMail, v18.72)의 "운영자 웹에서 확인하기" 링크는 /admin/reports/{id} —
//   신고 상세 주소(inquiries/reports/:id)로 넘겨 줌(이미 보낸 메일 링크도 그대로 열리게)
function ReportMailLink() {
  const { id } = useParams();
  return <Navigate replace to={`/inquiries/reports/${id}`} />;
}

export default function App() {
  const { isLoggedIn } = useAuthStore();
  return (
    <ToastProvider>
      <BrowserRouter basename="/admin">
        <Routes>
          <Route path="/login" element={isLoggedIn ? <Navigate to="/" /> : <Login />} />
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/" element={isLoggedIn ? <AdminLayout /> : <Navigate to="/login" />}>
            <Route index element={<Dashboard />} />
            <Route path="notices" element={<NoticeList />} />
            <Route path="notices/new" element={<NoticeEdit />} />
            <Route path="notices/:id" element={<NoticeEdit />} />
            <Route path="events" element={<EventList />} />
            <Route path="events/new" element={<EventEdit />} />
            <Route path="events/:id" element={<EventEdit />} />
            <Route path="members" element={<Members />} />
            <Route path="operators" element={<Operators />} />
            {/* ★ v18.43 운영 메뉴 */}
            <Route path="inquiries" element={<InquiryList />} />
            <Route path="inquiries/:id" element={<InquiryDetail />} />
            {/* ★ v18.78 신고 상세 — 목록은 고객 문의 · 신고(?kind=report). 주소를 inquiries 아래에 둬서 왼쪽 메뉴 "고객 문의"가 켜진 채로 */}
            <Route path="inquiries/reports/:id" element={<ReportDetail />} />
            <Route path="reports/:id" element={<ReportMailLink />} />
            <Route path="sms" element={<SmsSend />} />
            <Route path="sms-templates" element={<SmsTemplates />} />
            <Route path="sms-templates/new" element={<SmsTemplateEdit />} />
            <Route path="sms-templates/:id" element={<SmsTemplateEdit />} />
            <Route path="stats" element={<Stats />} />
            <Route path="payments" element={<ComingSoon menu="payments" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
