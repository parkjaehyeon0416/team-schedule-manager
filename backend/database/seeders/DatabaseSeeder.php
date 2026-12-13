<?php

namespace Database\Seeders;

use App\Models\{Role, Team, User, Site};
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;


class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. roles 기본 데이터 — ★ 보안 점검(EXP-1): 이미 있으면 건너뜀(여러 번 돌려도 안전).
        //    코드가 role_id 1/2/3을 직접 비교하므로 id를 고정해서 넣음(id는 fillable이 아니라 unguarded 안에서 만듦)
        Role::unguarded(function () {
            foreach ([1 => 'superadmin', 2 => 'manager', 3 => 'member'] as $id => $name) {
                Role::firstOrCreate(['id' => $id], ['name' => $name, 'permissions' => null]);
            }
        });

        // 1-1. 공정 기본 데이터(이미 있으면 WorkTypeSeeder가 스스로 건너뜀)
        $this->call(WorkTypeSeeder::class);

        // ★ 보안 점검(EXP-1) — 실서버에서는 기준 데이터(roles·work_types)만 넣고 끝냄.
        //   아래 테스트 계정은 비밀번호가 공개된 값(password123)이라, 실서버에 생기면 누구나 운영자 화면에 들어올 수 있음
        if (app()->environment('production')) {
            $this->command?->warn('production: 기준 데이터(roles·work_types)만 넣고 테스트 팀·계정·현장은 건너뜁니다.');
            return;
        }
        // 이미 넣은 DB에 다시 돌리면 팀만 하나 더 생기고 계정에서 멈추므로 건너뜀
        if (User::withTrashed()->whereIn('email', ['superadmin@test.com', 'manager@test.com', 'member@test.com', 'operator@test.com'])->exists()) {
            $this->command?->info('테스트 팀·계정이 이미 있어서 건너뜁니다.');
            return;
        }

        // 2. 테스트 팀
        $team = Team::create([
            'name'        => '테스트팀A',
            'invite_code' => strtoupper(Str::random(6)),
            'created_by'  => 1,
        ]);

        // 3~5. 사용자 3명
        User::create(['name'=>'슈퍼관리자','email'=>'superadmin@test.com',
            'password'=>Hash::make('password123'),'role_id'=>1,'team_id'=>$team->id]);

        User::create(['name'=>'홍길동팀장','email'=>'manager@test.com',
            'password'=>Hash::make('password123'),'role_id'=>2,'team_id'=>$team->id]);
        User::create(['name'=>'김팀원',    'email'=>'member@test.com',
            'password'=>Hash::make('password123'),'role_id'=>3,'team_id'=>$team->id]);

        // ★ v18.41 — 로컬 개발용 웹 관리자(운영자) 계정. 운영 서버에서는 admin:invite-operator 로 만듦
        User::create(['name'=>'운영자','email'=>'operator@test.com',
            'password'=>Hash::make('password123'),'role_id'=>1,'user_type'=>'operator']);

        // 6. 테스트 현장
        Site::create(['address'=>'서울시 강남구 역삼동','apt_name'=>'테스트아파트',
            'dong'=>'101동','ho'=>'501호','area_m2'=>84.50,'team_id'=>$team->id]);
    }
}
