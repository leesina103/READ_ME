# READ ME v1.0

Read books. Read yourself.

책을 읽고, 나를 읽는 독서모임 READ ME의 웹페이지 초기 프로젝트입니다.

## 기술 스택

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS v4
- Supabase Auth 및 회원 프로필
- Vercel 배포 가능 구조

## 개발 환경

**Windows + Git Bash** 기준으로 설명합니다. Git for Windows를 설치하면 함께 설치되며, 시작 메뉴에서 `Git Bash`로 실행합니다.

macOS / Linux 터미널에서도 아래 명령이 그대로 동작합니다.

> PowerShell을 쓰는 경우 `npm`이 실행 정책 오류(`이 시스템에서 스크립트를 실행할 수 없으므로`)를 낼 수 있습니다. Git Bash에서는 발생하지 않습니다.

### 1. Node.js 확인

```bash
node -v
npm -v
```

Node.js 20 이상을 권장합니다. 설치되어 있지 않다면 https://nodejs.org 에서 LTS 버전을 받으세요. 설치 후에는 Git Bash를 껐다 켜야 `PATH`가 반영됩니다.

### 2. 의존성 설치

프로젝트 폴더에서:

```bash
npm install
```

### 3. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 http://localhost:3000 접속. 파일을 저장하면 브라우저가 자동으로 갱신되므로 새로고침할 필요가 없습니다.

- 서버를 끌 때는 `Ctrl + C`
- 이 터미널은 서버가 점유하므로, git 명령은 **별도의 Git Bash 창**에서 실행하세요
- `EADDRINUSE` 오류가 나면 3000 포트를 이미 쓰고 있다는 뜻입니다. 이전 서버가 남아 있는 것이므로 작업 관리자에서 Node.js 프로세스를 종료하거나, 다른 포트로 실행하세요

```bash
npm run dev -- -p 3001
```

### 4. 배포 전 확인 (중요)

`npm run dev`는 관대해서 그냥 넘어가는 문제를 `npm run build`가 잡아냅니다. 타입 오류나 프로덕션 전용 문제가 대표적입니다.

> `npm run dev`와 `npm run build`는 같은 `.next` 디렉터리를 사용하므로 동시에 실행하지 마세요. 빌드 전에는 개발 서버 터미널에서 `Ctrl + C`를 눌러 서버를 종료합니다.

**push 하기 전에 반드시 아래 두 명령을 통과시키세요.** 이 단계를 건너뛰면 로컬은 멀쩡한데 Vercel 배포만 실패하는 상황이 생깁니다.

```bash
npm run lint
npm run build
```

빌드 결과를 실제로 확인하고 싶다면:

```bash
npm start
```

`npm run build`로 만들어진 프로덕션 빌드가 http://localhost:3000 에서 실행됩니다. 개발 중에는 `npm run dev`만 쓰면 됩니다.

### 일상 작업 흐름

```bash
npm run dev          # 터미널 1: 켜두고 개발
                     # 코드 수정 → 저장 → 브라우저 자동 갱신
```

push 전에는 개발 서버를 `Ctrl + C`로 종료한 뒤 별도 터미널에서 검증합니다.

```bash
npm run lint
npm run build        # push 전 확인
git add .
git commit -m "커밋 메시지"
git push
```

## Git Bash 사용 시 참고

### 경로 표기

Git Bash는 유닉스식 경로를 씁니다.

| Windows | Git Bash |
| --- | --- |
| `C:\Users\fw` | `/c/Users/fw` |
| `C:\Users\fw\Documents` | `~/Documents` |

탐색기에서 복사한 경로(`C:\...`)는 백슬래시 때문에 그대로 붙여넣으면 동작하지 않습니다.

### 폴더 내용 복사

압축을 푼 폴더의 **내용물만** 옮길 때는 끝에 `/.`를 붙입니다. 이게 없으면 폴더째로 한 단계 깊게 복사되고 `.gitignore` 같은 숨김 파일이 빠집니다.

```bash
cp -r ~/Downloads/READ-ME-v1.0/. .
ls -a
```

### 대화형 CLI가 멈출 때

Git Bash(mintty)는 일부 Windows 콘솔 앱과 궁합이 맞지 않아, 방향키로 선택하는 도구(`npx create-next-app` 등)가 멈춘 것처럼 보일 수 있습니다. 이때만 앞에 `winpty`를 붙이세요.

```bash
winpty npx create-next-app@latest
```

`npm run dev`, `npm run build`, `git` 명령은 해당 없습니다.

## Windows에서 개발할 때 주의사항

### import 경로의 대소문자

Windows는 파일명 대소문자를 구분하지 않지만 Linux는 구분합니다. 아래처럼 실제 파일명과 다르게 써도 Windows에서는 동작하지만, **Vercel 배포 시 `Module not found`로 빌드가 실패합니다.**

```tsx
// 파일이 components/Header.tsx 인 경우
import { Header } from "@/components/header";  // Windows OK, Vercel 실패
import { Header } from "@/components/Header";  // 올바름
```

로컬에서 `npm run build`를 돌려도 이 문제는 Windows에서 잡히지 않습니다. import 경로를 파일명과 정확히 일치시키세요.

### 줄바꿈 문자

`.gitattributes`에서 `eol=lf`로 통일해 두었습니다. Windows와 Linux 양쪽에서 작업해도 diff가 깨지지 않습니다. 별도 설정은 필요 없습니다.

### node_modules

OS별 바이너리가 포함되므로 커밋하지 않습니다. `.gitignore`에 이미 포함되어 있습니다. 다른 PC에서는 `npm install`로 새로 받으세요.

## Supabase

Supabase Auth의 쿠키 기반 세션과 회원 프로필 테이블을 사용합니다.

`.env.example`을 복사해서 `.env.local`을 만들고 다음 값을 입력하면 됩니다.

```bash
cp .env.example .env.local
```

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
ADMIN_LOGIN_EMAIL=
```

기존 Supabase 프로젝트의 anon key를 사용한다면 `NEXT_PUBLIC_SUPABASE_ANON_KEY`에 입력해도 됩니다. `.env.local`은 `.gitignore`에 포함되어 있어 커밋되지 않습니다.

`ADMIN_LOGIN_EMAIL`에는 관리자 계정의 실제 이메일을 입력합니다. 로그인 화면에서 `admin`을 입력하면 서버가 이 이메일로 변환하며, 비밀번호 검증은 기존과 동일하게 Supabase Auth가 담당합니다. 이 값은 브라우저에 노출되지 않도록 `NEXT_PUBLIC_` 접두사를 사용하지 않습니다.

Supabase GitHub Integration을 연결하면 `supabase/migrations/`의 SQL이 파일명 순서대로 배포되어 테이블, 트리거와 RLS 정책을 생성·갱신합니다. 수동으로 적용할 때도 해당 폴더의 마이그레이션을 순서대로 실행해야 합니다. 이메일 인증을 사용할 때는 Authentication의 Redirect URLs에 다음 주소도 등록합니다.

```text
http://localhost:3000/auth/callback
https://readmebook.kr/auth/callback
```

관리자 계정은 Supabase의 `app_metadata.role` 값이 `admin`인 사용자만 `/admin`에 접근할 수 있습니다. 이 값은 서비스 역할이 있는 안전한 서버나 Dashboard에서만 설정해야 합니다.

### 가입 허용 명단

회원가입 전에 Supabase Table Editor에서 다음 순서로 등록합니다.

1. `cohorts` 테이블에 `name`(기수명), `starts_at`(기수 시작 시각)을 등록합니다. `starts_at`은 온라인 대화방 1주차 공개 시각으로도 쓰이므로, 매주 열고 싶은 요일과 시각(예: 월요일 0시)으로 맞춰 넣습니다.
2. `member_invitations` 테이블에 `name`, `email`, `cohort`를 등록합니다. `cohort`에는 앞에서 만든 기수명을 선택합니다.

`claimed_at`, `claimed_by`는 가입 성공 시 자동 기록되므로 직접 입력하지 않습니다. 같은 이메일을 다시 등록하려면 기존 가입 상태를 먼저 확인해야 합니다.

회원가입 폼의 이름과 이메일이 사용되지 않은 명단 행과 일치해야 계정이 생성됩니다. 이메일은 대소문자를 구분하지 않고, 이름은 앞뒤 공백을 제거한 뒤 정확히 비교합니다. 일치하지 않으면 `인터뷰 합격 승인 후에 회원가입 가능합니다.`라는 안내를 표시합니다. 허용 명단은 RLS와 권한 회수로 일반 사용자에게 공개되지 않으며, 공개 RPC는 일치 여부만 반환합니다.

이메일 인증을 마친 회원은 `/onboarding`에서 닉네임, 자기소개와 같은 기수 동료들에게 전할 말을 작성한 뒤 `/my`로 이동합니다. `cohorts.starts_at`이 지난 뒤에는 화면과 데이터베이스 양쪽에서 닉네임 변경을 차단합니다. 기수 시작 전에는 마이페이지의 `변경` 버튼으로 닉네임을 수정할 수 있습니다.

멤버 소개(`/membership/members`)는 회원이 참여한 기수의 동료 소개를 모아 보여줍니다. `/onboarding`에서 받은 자기소개와 동료들에게 하고 싶은 말을 기수별로 묶어 내보내며, 현재 기수를 맨 위에 두고 참여했던 지난 기수를 이어 붙입니다. 프로필 표는 여전히 본인 행만 조회할 수 있고, 공유가 필요한 항목만 `list_member_directory()` 함수로 내보냅니다. 이 함수는 활성 멤버십과 참여 기수를 확인하므로 다른 기수의 소개는 반환하지 않습니다. 회원은 `/my`에서 두 글을 언제든 고칠 수 있습니다.

온라인 대화방(`/membership/talk`)은 `cohorts.starts_at`을 1주차 공개 시각으로 삼아 매주 같은 요일·시각에 다음 주차를 엽니다. 그룹마다 오프라인 모임 요일이 달라도 대화방은 기수 단위로 같은 시각에 열립니다. 아직 열리지 않은 주차는 목록에 잠금과 공개 날짜로 표시되고, 주소로 직접 들어가면 목록으로 돌려보내며, 데이터베이스의 답변 저장 함수도 거절합니다. 지난 기수 대화방은 읽기 전용이라 모든 주차를 열어둡니다. 시작 시각을 바꾸면 이후 주차 공개일도 함께 바뀝니다.

## Git 설정

처음 사용하는 PC라면 한 번만 설정합니다. `user.email`은 GitHub 계정에 등록된 주소여야 커밋이 계정에 연결됩니다.

```bash
git config --global user.name "이름"
git config --global user.email "GitHub에_등록된_이메일"
```

## GitHub

이미 원격 저장소가 연결되어 있다면 아래 세 명령이 전부입니다.

```bash
git add .
git commit -m "커밋 메시지"
git push
```

새 PC에서 처음 받아올 때:

```bash
git clone https://github.com/USERNAME/REPOSITORY.git
cd REPOSITORY
npm install
```

HTTPS로 clone하면 Git Credential Manager가 브라우저 로그인 창을 띄웁니다. 한 번 인증하면 이후로는 자동입니다.

빈 저장소에 처음 연결하는 경우:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

## Vercel

GitHub에 올린 뒤 Vercel에서 해당 저장소를 Import하면 배포됩니다. 이후 `main` 브랜치에 push할 때마다 자동 배포됩니다.

Supabase를 연결한 뒤에는 Vercel Project Settings > Environment Variables에 `.env.local`과 같은 값을 등록해야 합니다.

## 페이지 구성

| 경로 | 파일 | 설명 |
| --- | --- | --- |
| `/` | `app/page.tsx` | 메인 |
| `/about` | `app/about/page.tsx` | 소개 |
| `/interview` | `app/interview/page.tsx` | 인터뷰 목적과 진행 안내 |
| `/meeting` | `app/meeting/page.tsx` | 모임 목록 |
| `/my` | `app/my/page.tsx` | 회원 프로필과 나의 서재 |
| `/login` | `app/login/page.tsx` | 이메일 로그인 |
| `/signup` | `app/signup/page.tsx` | 이메일 회원가입 |
| `/onboarding` | `app/onboarding/page.tsx` | 가입 승인 후 첫 회원 정보 작성 |
| `/auth/callback` | `app/auth/callback/route.ts` | 이메일 인증 콜백 |

## 다음 개발 단계

1. Google 로그인 추가
2. 기수 및 모임 데이터베이스
3. 모임 신청
4. 관리자용 회원·기수 관리 기능
5. 카카오톡 채널 연동

### 알려진 개선 필요 항목

- 실제 Supabase 프로젝트 키와 프로필 마이그레이션을 적용해야 인증 기능을 사용할 수 있음
- 기수와 회차 데이터는 공통 모듈을 사용하며, 실제 서비스에서는 Supabase 데이터로 전환 필요
- Noto Sans KR·Noto Serif KR 웹폰트와 Open Graph 메타데이터를 적용함
- 운영 환경의 `NEXT_PUBLIC_SITE_URL`은 `https://readmebook.kr`로 설정합니다.
