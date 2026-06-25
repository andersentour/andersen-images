# 인수인계 — 안데르센 여행 사이트 (Cloudflare R2 + Pages + Worker)

> 받는 사람용. **이 문서를 Claude Code에게 그대로 읽히고 순서대로 진행**하면 됩니다.
> 목표: 넘겨받은 코드를 **당신(받는 사람)의 Cloudflare 계정**에 다시 세워서 사이트를 띄우는 것.

---

## 0. 이게 뭔가 (구성 한눈에)

이 프로젝트는 정적 여행상품 카탈로그 사이트 + 이미지 저장소 + 업로드 도구로 이뤄져 있습니다.

| 구성요소 | 위치 | 역할 | 식별자(원래 주인 것) |
|---|---|---|---|
| **Pages 사이트** | `site/dist/` (← `site/build.js`가 생성) | 공개 웹사이트(정적 HTML) | `andersen-trip.pages.dev` |
| **R2 버킷** | (Cloudflare) | 상품 이미지(webp) 저장·공개 | 버킷 `andersen-images` → `pub-4887….r2.dev` |
| **Worker** | `price-update/upload-worker/` | 로컬→R2 업로드 프록시(S3 차단 우회) | `andersen-upload.*.workers.dev` |
| **로컬 스크립트** | 루트 + `price-update/` | 데이터 가공·이미지 업로드·사이트 빌드 | `.env` 사용 |

> ⚠️ **핵심:** `*.r2.dev`, `*.workers.dev`, `*.pages.dev` 이 세 주소는 **계정마다 고유하게 새로 생성**됩니다. 옛 주소를 그대로 못 씁니다. 대신 사이트가 `build.js`로 자동 생성되므로 **설정 몇 줄만 새 주소로 바꾸고 다시 빌드**하면 됩니다.

> ℹ️ 네이버 카페 자동화(루트의 `update-naver-*.js`, Playwright)는 사이트 운영과 별개입니다. 사이트만 띄울 거면 **1~6단계만** 하면 되고, 자동화까지 쓸 거면 7단계를 보세요.

---

## 1. 사전 준비

- **Node.js 18+**, **Cloudflare 계정**(R2 사용하려면 결제수단 등록 필요 — 무료 등급 있음).
- Wrangler 로그인:
  ```bash
  cd "이 프로젝트 폴더"
  npm install
  npx wrangler login        # 브라우저에서 당신 계정으로 인증
  npx wrangler whoami       # 당신 계정으로 로그인됐는지 확인
  ```

---

## 2. R2 버킷 만들기 + 데이터 받기 + 공개 켜기

원래 주인이 R2 데이터를 당신 계정으로 마이그레이션해 줍니다(rclone 등). 버킷이 이미 옮겨졌다면 이름만 확인하세요.

1. **버킷 생성**(새로 만들 경우):
   ```bash
   npx wrangler r2 bucket create andersen-images
   ```
   이름은 그대로 `andersen-images`를 쓰는 걸 권장(설정 변경 최소화). 다른 이름을 쓰면 4단계 `R2_BUCKET`과 `wrangler.toml`도 맞춰 바꿔야 합니다.

2. **공개 접근(Public r2.dev) 켜기**: Cloudflare 대시보드 → R2 → 버킷 → Settings → **Public Development URL** 활성화.
   → `https://pub-XXXXXXXX.r2.dev` 형태의 **새 공개 주소**가 나옵니다. **이 주소를 적어두세요.** (3단계에서 씀)

3. 이미지가 들어있는지 확인:
   ```bash
   npx wrangler r2 object get andersen-images/trips/  # 또는 대시보드에서 trips/ 폴더 확인
   ```
   이미지 경로 규칙: `trips/{글번호}/{n}.webp`

---

## 3. 사이트 설정 바꾸고 빌드하기

`site/build.js` 맨 위 `CONFIG`를 **당신의 새 주소**로 바꿉니다:

```js
const CONFIG = {
  siteName: '안데르센 여행',
  r2Base: 'https://pub-XXXXXXXX.r2.dev/',   // ← 2단계에서 나온 당신 R2 공개주소 (끝에 / 유지)
  googleForm: 'https://pf.kakao.com/_xbhxcNT/chat',  // 상담 링크 (원하면 교체)
  kakaoUrl: 'https://pf.kakao.com/_xbhxcNT/chat',    // 카카오 채널 (원하면 교체)
  origin: 'https://YOUR-PROJECT.pages.dev',  // ← 5단계에서 정할 당신 Pages 주소
};
```

> `origin`은 sitemap/메타태그용입니다. 5단계에서 Pages 프로젝트 이름이 정해지면 그 주소로 맞추세요. 먼저 빌드→배포해서 실제 주소 확인 후, `origin`만 고치고 한 번 더 빌드·배포해도 됩니다.

빌드:
```bash
node site/build.js     # site/dist/ 새로 생성됨
```

---

## 4. `.env` 만들기 (비밀값은 직접 입력)

`.env.example`를 복사해서 `.env`를 만들고 **당신 계정 값**으로 채웁니다. (원래 주인의 키는 절대 재사용 금지)

```bash
cp .env.example .env
```

| 변수 | 어디서 얻나 |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare 대시보드 우측 Account ID |
| `R2_ACCESS_KEY` / `R2_SECRET_KEY` | R2 → Manage API Tokens → **Create API Token**(R2 읽기/쓰기) |
| `R2_BUCKET` | `andersen-images` (다른 이름 썼으면 그 이름) |
| `UPLOAD_WORKER_URL` | 5단계에서 Worker 배포 후 나오는 `https://andersen-upload.xxx.workers.dev` |
| `UPLOAD_SECRET` | 당신이 정하는 임의 문자열 (Worker와 **동일하게** 맞춰야 함) |
| `SHEET_CSV_URL` | 가격 시트 CSV 공개 URL (시트 운영 시) |

> ⚠️ `price-update/upload-r2.js`에 **옛 Account ID 기본값이 하드코딩**돼 있습니다. `.env`에 `R2_ACCOUNT_ID`를 꼭 채워서 그 기본값이 안 쓰이게 하세요. (확실히 하려면 `upload-r2.js:8`의 기본값도 당신 것으로 교체)

---

## 5. Worker 배포 + Pages 배포

### 5-1. 업로드 Worker (이미지 올릴 때만 필요)
```bash
cd price-update/upload-worker
# wrangler.toml: name="andersen-upload", bucket_name="andersen-images" — 이름 다르게 쓸 거면 여기도 수정
npx wrangler secret put UPLOAD_SECRET     # .env의 UPLOAD_SECRET과 같은 값 입력
npx wrangler deploy
```
→ 출력된 `https://andersen-upload.xxx.workers.dev`를 `.env`의 `UPLOAD_WORKER_URL`에 넣기.

### 5-2. Pages 사이트
```bash
cd "프로젝트 루트"
npx wrangler pages deploy site/dist --project-name=andersen-trip
```
- 처음 실행하면 프로젝트를 새로 만들지 묻습니다 → 생성.
- **`andersen-trip` 이름이 이미 전역에서 사용 중이면**(원래 주인 사이트가 살아있으면) 다른 이름을 쓰세요(예: `andersen-trip-new`). 그 경우 주소가 바뀌므로 3단계 `origin`을 그 주소로 고치고 `node site/build.js` → 다시 `pages deploy`.
- 배포 후 나오는 `https://....pages.dev`가 최종 사이트 주소입니다.

---

## 6. 동작 확인

- 사이트 주소(`*.pages.dev`) 열기 → 상품 목록·상세가 보이고 **이미지가 깨지지 않으면** 성공.
- 이미지가 깨지면: `site/build.js`의 `r2Base`가 당신 R2 공개주소와 정확히 일치하는지, R2 Public 접근이 켜졌는지 확인.

> 📦 **이 ZIP에는 `site/real/`(원본 webp 4.3GB)이 빠져 있습니다.** 그 이미지는 **R2 마이그레이션으로 이미 당신 버킷에 들어옵니다**(중복이라 ZIP에서 제외). 사이트는 R2에서 이미지를 불러오므로 `site/real`이 없어도 정상 동작합니다. 만약 로컬에서 이미지를 다시 가공·재업로드해야 하면, 원래 주인에게 `site/real/` 폴더를 따로(USB·대용량 전송) 받거나 R2에서 내려받으세요.

### (이미지를 새로 올려야 할 때)
로컬 `site/real/{id}/*.webp` → R2 업로드:
```bash
# 방법 A: S3 직결 (보통 됨)
node -r dotenv/config price-update/upload-r2.js
# 방법 B: 회사망 등에서 S3가 막히면 Worker 경유
node -r dotenv/config price-update/upload-via-worker.js
```

---

## 7. (선택) 네이버 카페 자동화까지 쓸 경우

사이트와 별개입니다. 자세한 건 `README.md`, `SETUP-다른컴퓨터.md` 참고. 요약:
```bash
npm install
npm run install:browsers       # Playwright Chromium
node update-naver-cafe.js      # headful 브라우저, 로그인/2단계인증은 사람이 직접
```
- 네이버 로그인 세션(`.auth/`)·Figma MCP 연결은 **새로 해야** 합니다(비밀이라 안 넘어옴).

---

## 8. 바뀌는 값 체크리스트 (요약)

| 바꿀 곳 | 원래 값 → | 당신 값 |
|---|---|---|
| `site/build.js` `r2Base` | `pub-4887….r2.dev` | 당신 R2 공개주소 |
| `site/build.js` `origin` | `andersen-trip.pages.dev` | 당신 Pages 주소 |
| `price-update/upload-worker/wrangler.toml` | `andersen-images`/`andersen-upload` | (이름 바꿀 때만) |
| `price-update/upload-r2.js:8` 기본 Account ID | `914479…` | `.env`로 덮거나 직접 교체 |
| `.env` 전체 | 원래 주인 키 | **당신 계정 키로 전부 새로** |
| Worker `UPLOAD_SECRET` | — | `.env`와 동일하게 |

문제가 생기면 이 문서를 Claude Code에게 보여주고 "어느 단계에서 막혔다"고 말하면 됩니다.
