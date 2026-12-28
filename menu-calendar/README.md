# 우리 아이 식단 캘린더

어린이집 월간 식단표 사진을 올리면 Claude가 읽어 월간 캘린더에 채워 주는 웹 페이지입니다. claude.ai 아티팩트로 실행됩니다.

- 여러 장을 한꺼번에 읽고, 이유식 표는 초기·중기·후기로 나눕니다.
- 저장하기 전에 요일 불일치, 빠진 평일, 알레르기 번호가 없는 빨간 글씨를 알려 줍니다.
- 조심할 재료를 고르면 달력에 표시합니다. 번호가 없어도 이름이 의심되면 `?`로 표시합니다.
- 휴대폰·구글 캘린더용 `.ics` 파일로 내보냅니다.

| 파일 | 내용 |
|---|---|
| `index.html` | 화면. 아티팩트 기능 `sample`(이미지), `db`, `user`, `downloads` 사용 |
| `core.js` | 해석, 검사, 알레르기, 캘린더 파일 로직과 읽기 지시문 |
| `core.test.js` | `node --test menu-calendar/core.test.js` |

식단 데이터와 사진은 저장소에 넣지 않습니다. 아티팩트의 데이터베이스에만 있습니다.

## 안드로이드 앱 (`android/`)

같은 화면을 WebView로 띄웁니다. 식단은 휴대폰에만 저장하고, 사진 읽기는 앱에 입력한 사용자의 Claude API 키로 요청합니다. Android 10 이상.

```
cd menu-calendar/android/web && npm ci && npm run build   # Anthropic SDK 묶기
cd .. && MENU_KEYSTORE=/경로/menu.jks MENU_KEYSTORE_PASS=... gradle assembleRelease
```

`app/src/main/assets/seed.json`(`{"menus/<id>": {...}}`)을 두면 첫 실행 때 그 식단이 채워집니다. 서명 키와 이 파일은 커밋하지 않습니다.
