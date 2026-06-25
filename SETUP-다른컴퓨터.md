# 다른 컴퓨터에서 그대로 재현하기

이 프로젝트 = 네이버 카페 여행글 + Figma 디자인을 매니페스트/CSV 기준으로 자동 동기화.

> ⚠️ **Figma 리네임은 이미 클라우드(figma.com)에 반영돼 있음** → 새 PC에서 다시 할 필요 없음.
> 새 PC에서 필요한 건 "코드 가져오기 + 의존성 설치 + 로그인 재연결"뿐.

---

## 0. 무엇이 옮겨지고, 무엇을 다시 해야 하나

| 항목 | git에 포함? | 새 PC에서 |
|---|---|---|
| 스크립트·CSV·매니페스트·`lib/`·`figma-6여-작업/`·문서 | ✅ 포함 | 그대로 옴 |
| `node_modules/` | ❌ (.gitignore) | `npm install`로 재생성 |
| `.auth/naver-storage.json` (네이버 로그인 세션) | ❌ (.gitignore, 비밀) | **다시 로그인** |
| `logs/`, `exports/` 이미지 | ❌ | 실행/export 시 생성 |
| **Figma 파일(클라우드)** | — | 이미 리네임됨, 손댈 것 없음 |
| **Figma MCP 연결** | — | Claude Code 클라이언트에서 **재연결** |

---

## 1. 코드 가져오기 (둘 중 하나)

이 저장소는 git이지만 **원격(remote)이 없음**. 그래서:

**방법 A — 깃 원격 통해 (권장, 여러 PC 동기화에 좋음)**
```bash
# 현재 PC에서: 비공개 원격 만들고 푸시
gh repo create andersen-naver-figma --private --source=. --remote=origin --push
# 새 PC에서: 클론
git clone <원격URL>
```

**방법 B — 폴더 통째 복사**
폴더를 USB/클라우드로 옮기되 **`node_modules/`, `.auth/`, `logs/` 는 빼고** 복사 (용량·비밀 때문).

---

## 2. 의존성 설치 (새 PC)

Node.js 18+ 필요.
```bash
cd "프로젝트폴더"
npm install
npm run install:browsers   # = npx playwright install chromium
```

---

## 3. 로그인 재연결 (새 PC, git에 없음)

### 3-1. 네이버 세션 (`.auth/naver-storage.json`)
비밀이라 안 옮겨짐 → 새 PC에서 다시 만들어야 함.
- 자동화 브라우저(headful)로 **네이버에 1회 로그인**하면 세션이 `.auth/naver-storage.json`으로 저장됨.
- 2단계 인증·보안문자는 **사람이 직접** 통과(자동 우회 안 함).
- (정확한 로그인 절차는 `README.md` / `update-naver-cafe.js`의 storageState 생성 부분 참고)

### 3-2. Figma MCP
- Claude Code 클라이언트에서 **Figma 커넥터 연결** (`/mcp`).
- **편집 권한** 계정으로 로그인: `hangyeoulwinter123@gmail.com` (View 좌석이면 읽기조차 막힘 → `whoami`로 확인).

---

## 4. 주요 파일 (git에 포함, 그대로 옴)

| 파일 | 용도 |
|---|---|
| `naver-update-manifest.csv` | 글별 **교체 이미지 위치/개수/건너뜀** |
| `naver-cafe-figma-price-rules-v3-template.csv` | 가격/마감 **SSOT** |
| `lib/csv-rules.js` | 가격룰·새 제목 계산 엔진 |
| `update-naver-post-selective-images.js` | 선택 이미지 교체 (수정→제목→순서교체) |
| `gen-manifest.js` | figma N맵 → 매니페스트 생성 |
| `figma-6여-작업/allfiles-nmaps.json` 등 | 파일별 N위치·매칭 데이터 |
| `figma-이름변경-설명서.md` | 리네임 규칙·진행상황·다음단계 |

---

## 5. 동작 확인 (새 PC)

```bash
# 선택 이미지 교체 — 먼저 dry-run으로 편집화면 요소 탐지
node update-naver-post-selective-images.js <글번호> --dry-run
```
정상이면 dry-run이 제목 필드 값·이미지 수·버튼 후보를 출력함.

---

## 6. 메모

- `package-lock.json`이 `.gitignore`에 들어가 있음 → 완전히 같은 버전을 고정하려면 **gitignore에서 빼고 커밋**하는 걸 권장(재현성↑).
- 교체할 이미지(`exports/{id}-N.png`)는 아직 없음 → **export 파이프라인**(figma `{id}-N` 프레임 → png)을 만들어야 실제 교체 가능.
- 자동화 대상 글번호·교체위치는 전부 `naver-update-manifest.csv`에 있음(528개).
