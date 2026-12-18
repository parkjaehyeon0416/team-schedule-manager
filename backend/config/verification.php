<?php

/*
|--------------------------------------------------------------------------
| ★ v18.67 — 인증번호(문자·이메일) 발송 제한 (App\Services\SmsGuard)
|--------------------------------------------------------------------------
| 아이디 찾기·비밀번호 재설정·본인 확인(탈퇴·비밀번호 설정·번호 변경)·새 번호 인증 문자를
| 보내기 전에 모두 여기 값으로 막음. 문자 폭탄·문자 요금 소진·Gmail 하루 한도(500통) 소진 방지.
| 숫자를 바꾼 뒤 실서버에서는 `php artisan config:cache` 다시 실행.
*/

return [
    // 같은 대상(번호·이메일)+같은 용도로 다시 받기까지 기다리는 시간(초)
    'resend_seconds' => (int) env('VERIFY_RESEND_SECONDS', 60),

    // 대상+용도별 하루 발송 수 (예: 한 번호로 하루 아이디 찾기 문자 5통)
    'per_target_purpose_daily' => (int) env('VERIFY_PER_TARGET_PURPOSE_DAILY', 5),

    // 대상별 하루 발송 수(모든 용도 합산) — 한 번호로 가는 인증 문자 총량
    'per_target_daily' => (int) env('VERIFY_PER_TARGET_DAILY', 10),

    // 로그인한 계정별 하루 발송 수(모든 용도 합산)
    'per_user_daily' => (int) env('VERIFY_PER_USER_DAILY', 10),

    // IP별 하루 요청 수(발송 요청 기준, 모든 용도 합산)
    'per_ip_daily' => (int) env('VERIFY_PER_IP_DAILY', 20),

    // 서비스 전체 하루 발송 상한 — 넘으면 429 + 경고 로그
    'global_sms_daily'   => (int) env('VERIFY_GLOBAL_SMS_DAILY', 500),
    'global_email_daily' => (int) env('VERIFY_GLOBAL_EMAIL_DAILY', 400), // Gmail SMTP 하루 500통보다 낮게

    // 용도별 서비스 전체 하루 상한 — 아무 번호로나 보낼 수 있는 새 번호 인증이
    // 전체 상한을 다 써 버려서 아이디·비밀번호 찾기 문자까지 막히는 일이 없게 따로 묶음
    'global_purpose_daily' => [
        // ★ v18.76 200 → 100: 아래 '처음 온 IP' 추가분 자리(문자 총상한·비용은 500 그대로)
        'new_phone' => (int) env('VERIFY_GLOBAL_NEW_PHONE_DAILY', 100),
        // ★ v18.68 회원가입 휴대폰 인증 — 로그인 없이 아무 번호로나 보낼 수 있어서 따로 묶음(가입이 몰리는 날은 env로 올림)
        'signup'    => (int) env('VERIFY_GLOBAL_SIGNUP_DAILY', 200),
    ],
    // ★ 보안 점검(AUTHN-2) 위 용도별 상한이 차도 '오늘 처음 요청한 IP'(앞서 0~1번)는 상한의 2배까지 받음(SmsGuard).
    //   공격에 쓴 IP만 막히고 처음 온 정상 가입자는 계속 인증번호를 받음. 아래 서비스 전체 문자 상한(예약분 제외)은 그대로 적용
    //   추가분은 (전체 문자 상한 − 예약분 − 용도별 상한 합계)까지만이라 다른 용도의 기본 몫은 안 먹음(기본: 가입 200 + 처음 온 IP 추가 100까지)

    // ★ v18.68 위 용도별 상한이 있는 용도(새 번호·회원가입)는 서비스 전체 문자 상한에서 이만큼 뺀 데까지만 씀(SmsGuard가 강제)
    //   → 둘이 다 차도 아이디 찾기·비밀번호 재설정·본인 확인 문자 몫으로 하루 이만큼은 항상 남음.
    //   규칙: new_phone + signup ≤ global_sms_daily − global_reserved_daily (기본 100 + 200 ≤ 500 − 100, 남는 100이 처음 온 IP 추가분)
    //   가입이 몰리는 날 VERIFY_GLOBAL_SIGNUP_DAILY를 올리면 VERIFY_GLOBAL_SMS_DAILY도 같이 올릴 것
    //   (안 올려도 찾기 몫은 지켜지지만, 새 번호 인증 남용분만큼 가입 문자가 먼저 막힘)
    'global_reserved_daily' => (int) env('VERIFY_GLOBAL_RESERVED_DAILY', 100),

    // 서비스 전체 사용량이 이 비율을 넘으면 하루 한 번 경고 로그
    'warn_ratio' => 0.8,
];
