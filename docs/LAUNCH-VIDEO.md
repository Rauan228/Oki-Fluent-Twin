# Launch-видео «Hear yourself fluent»

24 с, 9:16 (TikTok/Reels) + версия 16:9 (X). Актёры — ИИ, но голоса и экраны настоящие, из продукта.

## Конвейер

1. На каждый «живой» кадр генерим **фото** через Codex image по промптам ниже.
2. Из фото через **WaveSpeed image-to-video** делаем движущийся кадр (5 с).
3. Кадры 2, 3, 6, 7 — **запись экрана** работающего сайта; ИИ-актёра с фото кадра 1 подаём в сайт вместо камеры (fake camera).
4. Голос с акцентом и двойник — наш конвейер (Piper + клон WaveSpeed).
5. Монтаж, кинетические титры в бит, музыка с дропом на раскрытии двойника — Remotion.

## Кадры

| # | Время | Содержание | Титр (RU) | Титр (EN) | Источник |
|---|---|---|---|---|---|
| 1 | 0,0–2,0 | Селфи, парень ~20, худи, комната с гирляндой, вечер. Говорит с акцентом: «Vow, vat a vonderful view» | 11 лет английского в школе | 11 years of English classes | фото→видео + наш голос + липсинк |
| 2 | 2,0–4,0 | Палец жмёт «Записать 15 секунд», по губам сетка, на W красные вспышки | Oki слышит каждый звук | Oki hears every sound | запись экрана |
| 3 | 4,0–5,0 | «Голос двойника готов», палец на Play, пауза | — | — | запись экрана |
| 4 | 5,0–9,0 | Тот же парень, тот же голос, чисто: «Wow, what a wonderful view…». Снимает наушник, шок: «wait… that's ME?» | Твой голос. Без акцента. | Your voice. Zero accent. | фото→видео + клон голоса + липсинк |
| 5 | 9,0–13,0 | Нарезка по 1 с: 4 человека (кафе/кухня/библиотека/метро), у каждого до→вспышка→после; последняя переключает на ES | Your voice. Zero accent. | — | фото→видео + наш голос |
| 6 | 13,0–16,0 | Тренировка: «ты / двойник», шкала 58%→81%, кот «Ещё раз!» | Догони себя | Catch up with yourself | запись экрана |
| 7 | 16,0–19,0 | Карточка Speaking Type переворачивается (РЭПЕР), улетает другу в Telegram «Я — Рэпер. А ты кто?» | Узнай свой тип | What's your speaking type? | запись экрана + мокап чата |
| 8 | 19,0–21,0 | Друг открывает ссылку-вызов «82 из 100», жмёт «Принять» | Брось вызов другу | Challenge a friend | фото→видео + запись экрана |
| 9 | 21,0–24,0 | Кот Oki у зеркала, отражение «Wow!». Лого, «Hear yourself fluent.», QR | Hear yourself fluent. | Hear yourself fluent. | 3D-кот + графика |

## Промпты для Codex image (англ., 9:16, фотореализм, вертикаль)

- **Кадр 1 и 4 (один и тот же парень):** `vertical 9:16 selfie photo, 20-year-old guy in a grey hoodie, cozy dorm room with warm fairy lights at night, holding phone at arm's length, white earbuds, looking into the front camera, natural skin texture, soft warm lighting, shot on iPhone front camera, shallow depth of field, photorealistic`
  - Кадр 4 — то же лицо, но выражение: `same guy, one earbud pulled out, eyes wide in surprise, mouth slightly open, about to smile, looking straight into lens`
- **Кадр 5 (4 разных):**
  - `vertical selfie photo, young Kazakh woman, bright café, window light, earbuds, looking at phone`
  - `vertical selfie photo, elderly woman in a kitchen with a teapot, soft morning light`
  - `vertical selfie photo, male student in a university library, bookshelves behind`
  - `vertical selfie photo, young woman in a metro car, earbuds, evening`
- **Кадр 8:** `vertical photo, young guy on a sofa looking at his phone, smirking, evening room light`

Ко всем: один и тот же парень в 1/4 — критично (одно лицо). Для WaveSpeed image-to-video к промпту видео добавляем движение: «talking to camera, subtle head movement, handheld micro-shake».

## Открытые решения

- Титры: RU / EN / обе версии.
- Главные крупные планы (1, 4) — качество лица решает: локально (Wan 2.2 5B) черново, финал — облако (WaveSpeed/Kling), ~$2–5.
- Нужен API-ключ другой видео-модели — только если пользователь даст его в чат.
