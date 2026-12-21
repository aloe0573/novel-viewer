# 소설 뷰어 웹앱 (안드로이드 · 아이폰 · PC 공용)

Windows판과 같은 화면과 기능을 가진 웹앱. GitHub Pages(무료)에 올린 뒤 폰 크롬에서 **홈 화면에 추가**하면, 앱 아이콘으로 전체 화면 실행된다.

- 서버가 없다. 로그인·Drive 읽기·캐시를 모두 사용자 폰 안에서 처리한다.
- 원고 사본과 읽기 기록은 각 기기에만 저장된다.
- Google Cloud 프로젝트와 테스트 사용자 목록은 Windows판과 같은 것을 그대로 쓴다.

## 파일

| 파일 | 역할 |
|---|---|
| index.html | 앱 화면 |
| backend.js | Google 로그인, Drive 읽기, 캐시 |
| config.js | **OAuth 클라이언트 ID 넣는 곳** |
| sw.js, manifest.webmanifest, icon-*.png | 설치형 웹앱 구성 |
| privacy.html, terms.html | 개인정보처리방침·이용약관 (나중에 Google 앱 게시할 때 사용) |
| .nojekyll | GitHub Pages 설정용 빈 파일 |

---

## 1단계. GitHub에 올리기 (약 10분)

1. https://github.com 에서 **Sign up**으로 가입한다. 아이디는 주소에 들어간다(예: `morningtree` → `morningtree.github.io`).
2. 오른쪽 위 **+ → New repository**를 누른다.
   - Repository name: `novel-viewer`
   - **Public** 선택 (무료 Pages는 공개 저장소만 됨. 원고가 아니라 앱 코드만 올라감)
   - **Create repository**
3. 생성된 화면의 **uploading an existing file** 링크를 누른다.
   - 압축 푼 폴더 **안의 파일 전부**(폴더 말고 파일들)를 끌어다 놓는다.
   - `.nojekyll`이 안 보이면: 탐색기 → 보기 → 숨긴 항목 체크
   - **Commit changes**
4. 저장소의 **Settings → Pages**로 간다.
   - Source: **Deploy from a branch**
   - Branch: **main**, 폴더 **/(root)** → **Save**
   - 1~2분 뒤 위쪽에 주소가 뜬다: `https://아이디.github.io/novel-viewer/`

## 2단계. Google 웹 클라이언트 만들기 (약 5분)

Windows판의 "데스크톱 앱" 클라이언트와 별개로, 웹앱용 클라이언트를 하나 더 만든다. **같은 프로젝트**에서 만든다.

1. Google Cloud 콘솔 → Google 인증 플랫폼 → **클라이언트 → 클라이언트 만들기**
2. 애플리케이션 유형: **웹 애플리케이션**
3. **승인된 JavaScript 원본 → URI 추가**: `https://아이디.github.io`
   - 경로(`/novel-viewer/`)와 끝의 `/`는 넣지 않는다.
4. 승인된 리디렉션 URI는 비워둔다 → **만들기**
5. 뜨는 창에서 **클라이언트 ID**만 복사한다(`….apps.googleusercontent.com`). 웹앱은 보안 비밀과 JSON이 필요 없다.
6. GitHub 저장소에서 `config.js` 열기 → 연필(편집) 아이콘
   - `clientId: ''` 따옴표 안에 붙여넣기 → **Commit changes**
   - 1~2분 뒤 반영된다.

테스트 사용자 목록은 Windows판에서 등록한 것이 그대로 적용된다. 새 사람은 거기에 Gmail을 추가하면 된다.

## 3단계. 폰에 설치

1. 안드로이드 **크롬**에서 `https://아이디.github.io/novel-viewer/`를 연다.
2. **Google 계정으로 로그인** → 팝업에서 계정 선택 → "확인되지 않은 앱"이면 **계속** → **Drive 파일 보기 권한 체크** → 계속
3. 작품 폴더를 고르고 읽히는지 확인한다.
4. 크롬 메뉴(⋮) → **홈 화면에 추가** 또는 **앱 설치**를 누르면 홈 화면에 소설 뷰어 아이콘이 생긴다.

아이폰은 사파리 → 공유 → **홈 화면에 추가**. PC는 크롬·Edge 주소창 오른쪽의 설치 아이콘을 누르면 된다.

---

## Windows판과 다른 점

- **로그인 유지 시간:** 브라우저용 Google 로그인 토큰은 1시간짜리다. 대신 만료 10분 전부터는 화면을 누르는 순간 자동으로 새 토큰을 받는다(로그인 창이 잠깐 깜빡였다 닫힘). 앱을 오래 닫아뒀다가 열었을 때도 첫 탭에서 갱신된다.
- **오프라인 저장:** 서가 화면의 **오프라인 저장** 버튼을 누르면 그 서가 회차를 기기에 모두 받아둔다. 받아둔 회차는 로그인이나 인터넷 없이 읽힌다. 목록에 "저장됨"이 표시되고, 회차를 열면 다음 5화는 자동으로 미리 받는다.
- **PDF:** 웹앱에서는 읽지 못한다. Google 문서, txt, docx는 된다.
- **링크:** Edge 고정은 없다. 폰 기본 브라우저로 열린다.

## 업데이트

새 버전 파일을 받으면 1단계 3번처럼 다시 업로드해서 덮어쓴다. `config.js`는 올리지 말고 기존 것을 둔다. 앱을 다시 열면 새 버전이 적용된다.

## 나중에 Google 앱 게시(프로덕션)로 바꿀 때

1. `privacy.html`, `terms.html`의 `[연락처 이메일]`을 실제 주소로 바꾼다.
2. 브랜딩 페이지에 아래처럼 넣는다.
   - 애플리케이션 홈페이지: `https://아이디.github.io/novel-viewer/`
   - 개인정보처리방침: `https://아이디.github.io/novel-viewer/privacy.html`
   - 서비스 약관: `https://아이디.github.io/novel-viewer/terms.html`
   - 승인된 도메인: `아이디.github.io`
