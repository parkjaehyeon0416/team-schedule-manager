<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * 명함 연락처 비어 있는 것 한 번 채우기
 *
 *   번호 없이(소셜 가입) 명함을 먼저 만들고 휴대폰 번호를 나중에 등록하면, 예전 PhoneChangeController는
 *   옛 번호가 있을 때만 명함 연락처를 바꿔서 contact_phone이 비어 있는 채로 남았음.
 *   앱 '내 명함'에는 휴대폰 번호가 대신 보이지만 공개 명함 링크(/c/{code})·공유 문구에는 번호가 빠져 있었음.
 *   → 이미 이렇게 된 명함(삭제 안 된 것)에 지금 휴대폰 번호를 넣음. 이후 번호 등록·변경은 컨트롤러가 같이 채움.
 *   MySQL·SQLite 둘 다 되게 UPDATE ... JOIN 대신 조회 후 id로 하나씩 갱신.
 *
 * 되돌리기(down)는 하지 않음 — 어떤 명함이 비어 있었는지 기록이 없고, 다시 비울 이유도 없음.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('business_cards')
            ->join('users', 'users.id', '=', 'business_cards.user_id')
            ->whereNull('business_cards.deleted_at')
            ->whereNull('users.deleted_at')
            ->whereNotNull('users.phone')
            ->where('users.phone', '!=', '')
            ->where(function ($q) {
                $q->whereNull('business_cards.contact_phone')->orWhere('business_cards.contact_phone', '');
            })
            ->select('business_cards.id', 'users.phone')
            ->orderBy('business_cards.id')
            ->get()
            ->each(function ($row) {
                DB::table('business_cards')
                    ->where('id', $row->id)
                    ->where(function ($q) {
                        $q->whereNull('contact_phone')->orWhere('contact_phone', '');
                    })
                    ->update(['contact_phone' => $row->phone]);
            });
    }

    public function down(): void
    {
        // 되돌리지 않음
    }
};
