<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ScheduleController;
use App\Http\Controllers\Api\SiteController;
use App\Http\Controllers\Api\AttendanceController;
use App\Http\Controllers\Api\TeamController;
use App\Http\Controllers\Api\CalculateController;
use App\Http\Controllers\Api\PhotoController;
use App\Http\Controllers\Api\SiteReportController;               // ★ v12
use App\Http\Controllers\Api\BusinessCardController;              // ★ v14
use App\Http\Controllers\Api\WorkTypeController;                // ★ v10.1
use App\Http\Controllers\Api\UserWageSettingController;         // ★ v10.1
use App\Http\Controllers\Api\WageProfileController;              // ★ DESIGN-CANVAS(MY_RATES) 추가
use App\Http\Controllers\Api\MonthlySummaryController;          // ★ v10.1
use App\Http\Controllers\Api\TaxSummaryController;              // ★ v17
use App\Http\Controllers\Api\QuoteController;                   // ★ v12~v13
use App\Http\Controllers\Api\UserMaterialController;            // ★ v12
use App\Http\Controllers\Api\NotificationSettingController;     // ★ v18.1
use App\Http\Controllers\Api\ProfileController;                 // ★ v18.23
use App\Http\Controllers\Api\NotificationController;            // ★ DESIGN-CANVAS(NOTIFICATIONS) 추가
use App\Http\Controllers\Api\NoticeController;                  // ★ DESIGN-CANVAS(NOTICE_LIST) 추가
use Illuminate\Support\Facades\Route;

// ═══════════════════════════════════════════════════════════════
// ─── 공개 라우트 (인증 불필요) ──
// ═══════════════════════════════════════════════════════════════
// ★ 브루트포스 방지 — IP당 분당 제한 (기존엔 rate limit이 전혀 없었음)
// ★ v18.67 — 예전엔 auth 전체가 이름 없는 throttle:5,1 하나라서 IP 하나가 가입·로그인·찾기를 합쳐 분당 5번을 나눠 씀
//   (같은 와이파이·통신사 공용 IP 사용자끼리 서로 막힘). 이제 기능별로 횟수 묶음 이름(세 번째 값)을 따로 둠 — 여전히 IP당 엄격.
//   계정 단위 제한은 따로: 로그인 = 이메일별 15분 10번 실패 잠금(AuthController), 인증번호 = 대상별 대기·하루 상한(SmsGuard)
//   ※ 실서버는 route:cache를 써서 RateLimiter::for(이름 붙인 limiter)를 routes 파일에 두면 안 됨 → 문자열 throttle만 사용
Route::prefix('auth')->group(function () {
    Route::post('/register',           [AuthController::class, 'register'])
        ->middleware(['throttle:5,1,auth-register', 'throttle:20,1440,auth-register-day']); // 분당 5개 + IP당 하루 20개(계정 무한 생성 방지)
    Route::post('/login',              [AuthController::class, 'login'])->middleware('throttle:10,1,auth-login');
    // ★ v18.77 — 로그인·가입이 분당 10번을 같이 써서, 2026-12-03 비공개 테스트에서 같은 와이파이 기기들이 한꺼번에 가입하다 20번 거절됨(14대 중 5대는 다음 날 가입)
    //   → 묶음을 나누고 각각 분당 30번. 로그인은 매번 구글·카카오·애플 토큰을 확인하고, 가입은 그때 서버가 준 15분짜리 암호화 티켓이 있어야 하므로 횟수만으로 뚫리지 않음
    Route::post('/social-login',       [AuthController::class, 'socialLogin'])->middleware('throttle:30,1,auth-social-login');
    Route::post('/social-signup',      [AuthController::class, 'socialSignup'])->middleware('throttle:30,1,auth-social-signup'); // ★ v18.51
    Route::post('/find-email/request', [AuthController::class, 'findEmailRequest'])->middleware('throttle:5,1,auth-find');
    Route::post('/forgot-password',    [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1,auth-forgot');
    // 인증번호 확인 — 맞혀 보기 횟수는 VerificationCode가 대상별로 막음(1시간 10번), 여기선 IP당 분당 10번
    Route::post('/find-email/verify',  [AuthController::class, 'findEmailVerify'])->middleware('throttle:10,1,auth-verify');
    Route::post('/reset-password',     [AuthController::class, 'resetPassword'])->middleware('throttle:10,1,auth-verify');
    // ★ v18.68 회원가입 휴대폰 인증 — 발송 제한은 SmsGuard(번호별 대기·하루 상한, IP별 하루 20번, 서비스 전체 상한), 여기선 IP당 분당
    Route::post('/signup/phone/send',   [AuthController::class, 'signupPhoneSend'])->middleware('throttle:5,1,auth-signup-send');
    Route::post('/signup/phone/verify', [AuthController::class, 'signupPhoneVerify'])->middleware('throttle:10,1,auth-signup-verify');
});

// ★ v18.69 — 앱 업데이트 확인(로그인 불필요). 최소 버전 강제(RequireMinAppVersion)에서도 빠져 있어 옛 앱도 항상 받음
Route::get('/app/version', [\App\Http\Controllers\Api\AppVersionController::class, 'show'])->middleware('throttle:60,1,app-version');

// ★ v13 — 공유 링크(비로그인 고객 열람). 인증 불필요, share_token 자체가 접근 키 역할.
Route::get('/report/{token}', [SiteReportController::class, 'publicView']);

// ★ v18.40 — 운영자 비밀번호 설정(문자로 받은 1회용 링크에서 호출, 로그인 불필요)
Route::post('/operator/set-password', [\App\Http\Controllers\Api\Admin\OperatorPasswordController::class, 'store'])
    ->middleware('throttle:10,1');

// ★ v18.36 — 앱에서 PDF 다운로드용 10분짜리 서명 링크(인증 대신 서명 검증). 링크는 로그인 라우트의 pdf-link에서 발급.
Route::middleware('signed:relative')->group(function () {
    Route::get('/files/quotes/{id}/pdf', [QuoteController::class, 'signedPdf'])->name('quotes.pdf.signed');
    Route::get('/files/tax/{user}/{year}/pdf', [TaxSummaryController::class, 'signedPdf'])->name('tax.pdf.signed');
    // ★ v18.40 — 진짜 엑셀(.xlsx)
    Route::get('/files/quotes/{id}/xlsx', [QuoteController::class, 'signedXlsx'])->name('quotes.xlsx.signed');
    Route::get('/files/tax/{user}/xlsx', [TaxSummaryController::class, 'signedXlsx'])->name('tax.xlsx.signed');
    // ★ v18.47 — 팀원 정산표 엑셀
    Route::get('/files/teams/{id}/settlements/{month}/xlsx', [\App\Http\Controllers\Api\TeamSettlementController::class, 'signedXlsx'])->name('teams.settlements.xlsx.signed');
    // ★ v18.72 — 운영자 웹 신고 상세의 사진(<img>엔 토큰이 안 붙어서 30분 서명 링크). 숨긴 사진·증거 사본은 여기로만 열림
    Route::get('/files/content-reports/{id}/photo', [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'signedPhoto'])->name('content-reports.photo.signed');
});

// ═══════════════════════════════════════════════════════════════
// ─── 로그인 필수 라우트 ──
// ═══════════════════════════════════════════════════════════════
Route::middleware('auth:sanctum')->group(function () {

    // ── 내 정보 + 로그아웃 ──
    Route::get('/me',           [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::delete('/account',   [AuthController::class, 'withdraw'])->middleware('throttle:10,1'); // ★ DESIGN-CANVAS(APP_INFO) 회원 탈퇴
    Route::post('/account/withdraw-request', [AuthController::class, 'withdrawRequest'])->middleware('throttle:5,1'); // ★ v18.63 탈퇴 본인 확인(이메일 인증번호·소셜 재로그인)
    // ★ v18.51 — 로그인 연결 관리(카카오·구글 연결/해제)
    Route::get('/me/login-links',               [\App\Http\Controllers\Api\LoginLinkController::class, 'index']);
    Route::post('/me/login-links',              [\App\Http\Controllers\Api\LoginLinkController::class, 'link']);
    Route::delete('/me/login-links/{provider}', [\App\Http\Controllers\Api\LoginLinkController::class, 'unlink']);
    // ★ v18.68 — 로그인 연결·해제 전 본인 확인(비밀번호 | 문자·이메일 인증번호 | 소셜 다시 로그인) → reauth_token(10분, 한 번)
    Route::post('/me/reauth/send', [\App\Http\Controllers\Api\LoginLinkController::class, 'reauthSend'])
        ->middleware([\App\Http\Middleware\BlockOperatorFromApp::class, 'throttle:5,1,me-reauth-send']);
    Route::post('/me/reauth',      [\App\Http\Controllers\Api\LoginLinkController::class, 'reauth'])
        ->middleware([\App\Http\Middleware\BlockOperatorFromApp::class, 'throttle:10,1,me-reauth']);
    Route::put('/me/password',                  [\App\Http\Controllers\Api\LoginLinkController::class, 'setPassword'])->middleware('throttle:10,1'); // ★ v18.52
    Route::post('/me/password/verify',          [\App\Http\Controllers\Api\LoginLinkController::class, 'verifyRequest'])->middleware('throttle:5,1'); // ★ v18.63 처음 설정 전 본인 확인

    // ★ v18.40 — 웹 관리자(운영자 전용) 공지·이벤트 관리
    Route::middleware('operator')->prefix('admin')->group(function () {
        Route::get('/dashboard',       [\App\Http\Controllers\Api\Admin\AdminDashboardController::class, 'index']);
        // ★ v18.56 운영자 관리
        Route::get('/operators',               [\App\Http\Controllers\Api\Admin\AdminOperatorController::class, 'index']);
        Route::post('/operators',              [\App\Http\Controllers\Api\Admin\AdminOperatorController::class, 'store'])->middleware('throttle:10,1');
        Route::post('/operators/{id}/resend',  [\App\Http\Controllers\Api\Admin\AdminOperatorController::class, 'resend'])->middleware('throttle:10,1');
        Route::delete('/operators/{id}',       [\App\Http\Controllers\Api\Admin\AdminOperatorController::class, 'destroy']);
        Route::get('/notices',         [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'index']);
        Route::get('/notices/{id}',    [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'show']);
        Route::patch('/notices/{id}/pin', [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'togglePin']);
        Route::post('/notices',        [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'store']);
        // ★ v18.41 회원 관리
        Route::get('/members',                  [\App\Http\Controllers\Api\Admin\AdminMemberController::class, 'index']);
        Route::get('/members/{id}',             [\App\Http\Controllers\Api\Admin\AdminMemberController::class, 'show']);
        Route::post('/members/{id}/suspend',    [\App\Http\Controllers\Api\Admin\AdminMemberController::class, 'suspend']);
        Route::post('/members/{id}/unsuspend',  [\App\Http\Controllers\Api\Admin\AdminMemberController::class, 'unsuspend']);
        Route::post('/notices/{id}',   [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'update']);
        Route::delete('/notices/{id}', [\App\Http\Controllers\Api\Admin\AdminNoticeController::class, 'destroy']);
        // ★ v18.43 고객 문의
        Route::get('/inquiries',               [\App\Http\Controllers\Api\Admin\AdminInquiryController::class, 'index']);
        Route::get('/inquiries/{id}',          [\App\Http\Controllers\Api\Admin\AdminInquiryController::class, 'show']);
        Route::post('/inquiries/{id}/answer',  [\App\Http\Controllers\Api\Admin\AdminInquiryController::class, 'answer']);
        // ★ v18.72 신고 관리 (Apple 1.2) — 계정 정지는 위 /members/{id}/suspend를 부른 뒤 resolve { action: 'suspended' }
        Route::get('/content-reports',               [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'index']);
        Route::get('/content-reports/{id}',          [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'show']);
        Route::post('/content-reports/{id}/hide',    [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'hide']);    // { reason? }
        Route::post('/content-reports/{id}/unhide',  [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'unhide']);
        Route::post('/content-reports/{id}/resolve', [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'resolve']); // { action: none|hidden|suspended, note? }
        Route::post('/content-reports/{id}/dismiss', [\App\Http\Controllers\Api\Admin\AdminReportController::class, 'dismiss']); // { note? }
        // ★ v18.43 문자 템플릿·발송
        Route::get('/sms/templates',           [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'templates']);
        Route::post('/sms/templates',          [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'storeTemplate']);
        Route::get('/sms/templates/{id}',      [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'showTemplate']);
        // ★ v18.67 테스트 발송은 운영자별 1시간 10번(아무 번호로나 갈 수 있어서) — 보낼 때마다 발송 기록에도 남김
        Route::post('/sms/test',               [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'test'])->middleware('throttle:10,60,sms-test');
        Route::get('/sms/config',              [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'config']);
        Route::put('/sms/templates/{id}',      [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'updateTemplate']);
        Route::delete('/sms/templates/{id}',   [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'destroyTemplate']);
        Route::post('/sms/preview',            [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'preview']);
        Route::post('/sms/send',               [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'send'])->middleware('throttle:5,1,sms-send'); // ★ v18.67 운영자별 분당 5번(연속 대량 발송 제한)
        Route::get('/sms/campaigns',           [\App\Http\Controllers\Api\Admin\AdminSmsController::class, 'campaigns']);
        // ★ v18.43 통계
        Route::get('/stats',                   [\App\Http\Controllers\Api\Admin\AdminStatsController::class, 'index']);
    });

    // ★ v18.67 보안 — 여기부터 끝까지는 앱 전용. 운영자 계정(user_type=operator)은 403
    //   (운영자 웹은 /me·/auth/logout·/admin/*만 씀. 예전엔 웹 토큰으로 팀·정산·공지 API에 들어올 수 있었음)
    Route::middleware(\App\Http\Middleware\BlockOperatorFromApp::class)->group(function () {

    // ★ v18.43 — 고객 문의 (앱)
    Route::get('/inquiries',         [\App\Http\Controllers\Api\InquiryController::class, 'index']);
    Route::post('/inquiries',        [\App\Http\Controllers\Api\InquiryController::class, 'store'])->middleware('throttle:10,1');
    Route::get('/inquiries/{id}',    [\App\Http\Controllers\Api\InquiryController::class, 'show']);
    Route::post('/inquiries/{id}/feedback', [\App\Http\Controllers\Api\InquiryController::class, 'feedback']);
    Route::delete('/inquiries/{id}', [\App\Http\Controllers\Api\InquiryController::class, 'destroy']);

    // ★ v18.38 — 홈 팀 활동
    Route::get('/team-activities', [\App\Http\Controllers\Api\TeamActivityController::class, 'index']);

    // ★ v18.38 — 휴대폰 푸시 기기 토큰
    Route::post('/device-tokens',   [\App\Http\Controllers\Api\DeviceTokenController::class, 'store']);
    Route::delete('/device-tokens', [\App\Http\Controllers\Api\DeviceTokenController::class, 'destroy']);

    Route::get('/notifications',             [NotificationController::class, 'index']);
    Route::patch('/notifications/read-all',  [NotificationController::class, 'markAllRead']);
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markRead']);

    Route::get('/notices',        [NoticeController::class, 'index']);
    Route::get('/notices/latest', [NoticeController::class, 'latest']);
    Route::get('/notices/latest-event', [NoticeController::class, 'latestEvent']); // ★ v18.36
    Route::get('/notices/{id}',   [NoticeController::class, 'show']);

    // ★ v18.23 — 내 프로필 설정(연락처/카카오톡 아이디/아바타)
    Route::put('/profile',          [ProfileController::class, 'update']);
    Route::post('/profile/avatar',  [ProfileController::class, 'uploadAvatar']);
    Route::delete('/profile/avatar', [ProfileController::class, 'deleteAvatar']);
    // ★ v18.66 — 휴대폰 번호 변경(등록)은 ① 본인 확인 + ② 새 번호 문자 인증 (PUT /profile로는 못 바꿈)
    //   throttle 세 번째 값은 횟수 묶음 이름 — 안 주면 같은 사용자의 throttle 라우트끼리 횟수를 같이 셈
    Route::post('/profile/phone/reauth', [\App\Http\Controllers\Api\PhoneChangeController::class, 'reauth'])->middleware('throttle:5,1,phone-reauth');
    Route::post('/profile/phone/code',   [\App\Http\Controllers\Api\PhoneChangeController::class, 'sendCode'])->middleware('throttle:5,1,phone-code');
    Route::put('/profile/phone',         [\App\Http\Controllers\Api\PhoneChangeController::class, 'update'])->middleware('throttle:10,1,phone-save');

    // ═══════════════════════════════════════════════════════════
    // ── 조회 (member 이상 모두 가능) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('/schedules',       [ScheduleController::class, 'index']);
    Route::get('/schedules/{id}',  [ScheduleController::class, 'show']);
    Route::get('/sites',           [SiteController::class, 'index']);
    Route::get('/sites/{id}',      [SiteController::class, 'show']);
    Route::get('/sites/{id}/photos', [PhotoController::class, 'siteIndex']); // ★ DESIGN-CANVAS 추가

    // ★ 추가 — 내 팀 멤버 목록 조회 (일정 등록 시 투입 인원 선택용)
    Route::get('/team/members',    [TeamController::class, 'members']);

    // 팀 조회/가입/생성 (아직 팀이 없는 사용자도 자기 팀 여부를 확인해야 하므로 member 이상 전체 허용.
    // index/show는 컨트롤러 내부에서 본인 team_id로 스코프 처리, superadmin만 전체 조회)
    Route::get('/teams',           [TeamController::class, 'index']);
    Route::get('/teams/{id}',      [TeamController::class, 'show']);
    Route::post('/teams/join',     [TeamController::class, 'join'])->middleware('throttle:10,1'); // ★ v18.62 초대코드 맞히기 방지
    Route::post('/teams/preview',  [TeamController::class, 'preview'])->middleware('throttle:10,1'); // ★ DESIGN-CANVAS(TEAM_JOIN) 추가
    Route::get('/teams/{id}/invite', [TeamController::class, 'invite']); // ★ v18.43 초대 코드·링크(7일 만료, 만료 시 재발급)
    Route::post('/teams',          [TeamController::class, 'store']);
    Route::post('/teams/leave',    [TeamController::class, 'leave']);
    // ★ v18.21 — 여러 팀 동시 소속 중 "지금 활동할 팀" 전환
    Route::post('/teams/switch-active', [TeamController::class, 'switchActive']);

    // ★ v18.47 — 팀 요금제 기능(부팀장·팀 공지·팀원 정산표·팀 현장 앨범) + 요금제 안내
    Route::get('/plans', [\App\Http\Controllers\Api\PlanController::class, 'index']);
    Route::put('/teams/{id}/members/{userId}/sub-leader', [TeamController::class, 'setSubLeader']);
    // ★ v18.68 — 팀원 내보내기(그 팀 팀장만) · 초대 코드 새로 만들기(팀장·부팀장, 옛 코드·링크 즉시 막힘)
    Route::delete('/teams/{id}/members/{userId}',        [TeamController::class, 'kickMember'])->middleware('throttle:20,1,team-kick');
    Route::post('/teams/{id}/invite/regenerate',         [TeamController::class, 'regenerateInvite'])->middleware('throttle:5,1,team-invite-regen');
    Route::get('/teams/{id}/notices',                    [\App\Http\Controllers\Api\TeamNoticeController::class, 'index']);
    Route::post('/teams/{id}/notices',                   [\App\Http\Controllers\Api\TeamNoticeController::class, 'store'])->middleware('throttle:20,1');
    Route::patch('/teams/{id}/notices/{noticeId}/pin',   [\App\Http\Controllers\Api\TeamNoticeController::class, 'togglePin']);
    Route::delete('/teams/{id}/notices/{noticeId}',      [\App\Http\Controllers\Api\TeamNoticeController::class, 'destroy']);
    Route::get('/teams/{id}/settlements',                [\App\Http\Controllers\Api\TeamSettlementController::class, 'index']);
    Route::get('/teams/{id}/settlements/xlsx-link',      [\App\Http\Controllers\Api\TeamSettlementController::class, 'xlsxLink']);
    Route::post('/teams/{id}/settlements/{userId}',      [\App\Http\Controllers\Api\TeamSettlementController::class, 'mark']);
    Route::get('/teams/{id}/album',                      [\App\Http\Controllers\Api\TeamAlbumController::class, 'index']);
    Route::get('/teams/{id}/album/photos',               [\App\Http\Controllers\Api\TeamAlbumController::class, 'photos']);
    // ★ v18.78 — 팀 앨범 사진 보기에서 바로 삭제(팀장·부팀장은 누구 사진이든, 팀원은 자기 사진만)
    Route::delete('/teams/{id}/album/photos/{photoId}', [\App\Http\Controllers\Api\TeamAlbumController::class, 'destroyPhoto'])->middleware('throttle:30,1,team-album-delete');

    // ★ v18.72 — 신고·차단 (Apple 1.2). 신고는 사용자별 하루 30건(컨트롤러), 여기선 분당 횟수(묶음 이름 따로)
    Route::post('/content-reports',   [\App\Http\Controllers\Api\ContentReportController::class, 'store'])->middleware('throttle:10,1,content-report');
    Route::get('/blocks',             [\App\Http\Controllers\Api\UserBlockController::class, 'index']);
    Route::post('/blocks',            [\App\Http\Controllers\Api\UserBlockController::class, 'store'])->middleware('throttle:30,1,user-block');
    Route::delete('/blocks/{userId}', [\App\Http\Controllers\Api\UserBlockController::class, 'destroy'])->middleware('throttle:30,1,user-unblock');

    // 평수 계산
    Route::post('calculate/area',  [CalculateController::class, 'area']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v11 현장 사진 (member 이상 — 작업자도 업로드 가능) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('schedules/{scheduleId}/photos',                [PhotoController::class, 'index']);   // ★ v11 신규
    Route::post('schedules/{scheduleId}/photos',               [PhotoController::class, 'store']);   // ★ v11 권한 변경 (manager → member)
    Route::delete('schedules/{scheduleId}/photos/{photoId}',   [PhotoController::class, 'destroy']); // ★ v11 권한 변경 (manager → member)

    // ★ v11.1.1 추가 — 사진 부분 수정 (현재는 paired_with_id만 지원)
    Route::patch('schedules/{scheduleId}/photos/{photoId}',    [PhotoController::class, 'update']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v12 자동 보고서 (PDF) — member 이상 (작업자 본인도 보고서 작성 가능) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('schedules/{scheduleId}/reports',   [SiteReportController::class, 'index']);
    Route::post('schedules/{scheduleId}/reports',  [SiteReportController::class, 'store']);
    Route::get('reports/{id}',                     [SiteReportController::class, 'show']);
    Route::get('reports/{id}/download',            [SiteReportController::class, 'download']);
    Route::post('reports/{id}/share',              [SiteReportController::class, 'share']); // ★ v18.63 공유 링크 3일
    Route::delete('reports/{id}',                  [SiteReportController::class, 'destroy']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v12~v13 견적서 (member 이상 — 작업자 본인도 견적 작성 가능) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('/quotes',              [QuoteController::class, 'index']);
    Route::post('/quotes',             [QuoteController::class, 'store']);
    Route::get('/quotes/{id}',         [QuoteController::class, 'show']);
    Route::put('/quotes/{id}',         [QuoteController::class, 'update']);
    Route::patch('/quotes/{id}/status', [QuoteController::class, 'updateStatus']);
    Route::post('/quotes/{id}/approve', [QuoteController::class, 'approve']);
    Route::get('/quotes/{id}/pdf',     [QuoteController::class, 'downloadPdf']);
    Route::get('/quotes/{id}/pdf-link', [QuoteController::class, 'pdfLink']); // ★ v18.36
    Route::get('/quotes/{id}/xlsx-link', [QuoteController::class, 'xlsxLink']); // ★ v18.40 엑셀
    Route::get('/quotes/{id}/share-link', [QuoteController::class, 'shareLink']); // ★ v18.38 고객 발송용 30일 링크
    Route::delete('/quotes/{id}',      [QuoteController::class, 'destroy']);

    // 내 자재 목록 (견적 라인 자동완성용)
    Route::get('/materials',      [UserMaterialController::class, 'index']);
    Route::delete('/materials/{id}', [UserMaterialController::class, 'destroy']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v14 모바일 명함 (member 이상, 공개 열람은 web.php의 /c/{code}) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('/business-card',    [BusinessCardController::class, 'show']);
    Route::put('/business-card',    [BusinessCardController::class, 'store']);
    Route::delete('/business-card', [BusinessCardController::class, 'destroy']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v10.1 공수·급여 자동 계산 API (member 이상) ──
    // ═══════════════════════════════════════════════════════════

    // 공정 목록 조회
    Route::get('/work-types',           [WorkTypeController::class, 'index']);
    // ★ 커스텀 공정 추가/수정/삭제 — 개인용은 누구나, 팀 공용은 컨트롤러 내부에서 manager 이상으로 제한
    Route::post('/work-types',          [WorkTypeController::class, 'store']);
    Route::put('/work-types/{id}',      [WorkTypeController::class, 'update']);
    Route::delete('/work-types/{id}',   [WorkTypeController::class, 'destroy']);

    // 내 단가 프로파일 CRUD
    Route::get('/wage-settings',         [UserWageSettingController::class, 'index']);
    Route::post('/wage-settings',        [UserWageSettingController::class, 'store']);
    Route::delete('/wage-settings/{id}', [UserWageSettingController::class, 'destroy']);
    Route::get('/wage-profile',          [WageProfileController::class, 'show']);   // ★ DESIGN-CANVAS(MY_RATES)
    Route::put('/wage-profile',          [WageProfileController::class, 'update']); // ★ DESIGN-CANVAS(MY_RATES)

    // ★ v18.1 — 내 알림 설정 조회/수정
    Route::get('/notification-settings', [NotificationSettingController::class, 'show']);
    Route::put('/notification-settings', [NotificationSettingController::class, 'update']);

    // 월별 수입 집계 조회
    Route::get('/monthly-summary', [MonthlySummaryController::class, 'show']);

    // ═══════════════════════════════════════════════════════════
    // ── ★ v17 수입·경비 정리 (세무사용, member 이상 — 본인 자료 조회) ──
    // ═══════════════════════════════════════════════════════════
    Route::get('/tax-summary',     [TaxSummaryController::class, 'show']);
    Route::get('/tax-summary/pdf', [TaxSummaryController::class, 'downloadPdf']);
    Route::get('/tax-summary/export-link', [TaxSummaryController::class, 'exportLink']); // ★ v18.40 엑셀
    Route::get('/tax-summary/pdf-link', [TaxSummaryController::class, 'pdfLink']); // ★ v18.36
    Route::get('/tax-summary/export', [TaxSummaryController::class, 'exportCsv']); // ★ DESIGN-CANVAS(TAX_EXPORT) 추가

    // ═══════════════════════════════════════════════════════════
    // ── 등록·수정·삭제 ──
    //   ★ v18.44 — 전역 역할(role:manager, =활성 팀 역할) 검사를 없애고 컨트롤러에서
    //   "그 데이터가 속한 팀에서의 역할"로 판단: 개인 일정/현장은 누구나, 팀 것은 그 팀 팀장만.
    //   (A팀 팀장·B팀 팀원이 팀을 바꾸지 않고도 A팀 일을 하고, 팀원도 개인 일을 등록할 수 있게)
    // ═══════════════════════════════════════════════════════════
    Route::group([], function () {
        // 일정 CUD
        Route::post('/schedules',        [ScheduleController::class, 'store']);
        Route::put('/schedules/{id}',    [ScheduleController::class, 'update']);
        Route::delete('/schedules/{id}', [ScheduleController::class, 'destroy']);

        // 현장 CUD
        Route::post('/sites',        [SiteController::class, 'store']);
        Route::put('/sites/{id}',    [SiteController::class, 'update']);
        Route::delete('/sites/{id}', [SiteController::class, 'destroy']);
        Route::post('/sites/{id}/photos',               [PhotoController::class, 'siteStore']);   // ★ DESIGN-CANVAS 추가
        Route::delete('/sites/{id}/photos/{photoId}',    [PhotoController::class, 'siteDestroy']); // ★ DESIGN-CANVAS 추가

        // 팀 관리 — 수정/삭제/사진은 그 팀 팀장만 (TeamController::ledTeam)
        Route::put('/teams/{id}',    [TeamController::class, 'update']);
        Route::delete('/teams/{id}', [TeamController::class, 'destroy']);
        Route::post('/teams/{id}/photo',   [TeamController::class, 'uploadPhoto']); // ★ DESIGN-CANVAS(TEAM_CREATE) 추가
        Route::delete('/teams/{id}/photo', [TeamController::class, 'deletePhoto']); // ★ DESIGN-CANVAS(TEAM_CREATE) 추가

        // ★ 근태 현황 — 팀장이 팀원들의 그 달 출근일(=일정 배정일)을 조회. ?team_id=로 팀 지정(그 팀 팀장만).
        //   팀원 개인은 본인 근무일을 이미 MySummaryScreen에서 보므로 접근 불필요.
        Route::get('/attendance', [AttendanceController::class, 'index']);

        // ★ v11 변경: 사진 라우트는 member 그룹으로 이동됨 (위)
    });

    }); // ★ v18.67 BlockOperatorFromApp 그룹 끝
});
