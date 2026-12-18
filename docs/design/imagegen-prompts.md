# Промпты для макетов Oki Fluent Twin

Макеты сгенерированы встроенным инструментом imagegen. Для экранов 02–10 использованы утверждённый лендинг и [иллюстрация кота с сайта Oki](https://okilang.app/landing/cat-phone.webp).

## Лендинг

```text
Use case: ui-mockup. Generate a single polished screenshot of a mobile landing page for the proposed feature Oki Fluent Twin, a web pronunciation experience. Portrait 390×844 mobile viewport, edge-to-edge website screenshot, no phone frame, status bar, scrollbar, outer canvas or UI annotations. It must feel like a real campaign page from the current Oki language learning brand. Image 1 is the actual Oki Russian landing page, a style reference for colors, sky and illustration treatment. Image 2 is an Oki mascot reference, to guide the recognizable coloring, shape and character design. Create a new composition for the Fluent Twin feature with fresh mascot poses and original feature UI. Do not reproduce the source layout or source illustration pose.

ART DIRECTION: match the sunny, very bright, charming game-like feel of the reference: rich clear azure blue #159AE6, soft cyan lower in the frame, a couple of naturally placed cotton-white clouds and a narrow curved green meadow at the bottom, the saturated tangerine-orange cat with pale mango tabby head stripes and dark brown expressive eyes. Soft dimensional cel-shaded storybook rendering, rounded readable silhouettes, saturated warm orange large beveled action button, cloud-white panels. Strong legibility. Absolutely no black page background, muted luxury, glowing tech gradients, glassmorphism, realistic human face or dark overlay. Slightly asymmetric illustration details within a calm and orderly centered layout.

LAYOUT (one complete first screen, 20px visual horizontal margins, all buttons visible with generous bottom padding):
1. Near top, a compact floating off-white pill header without links. Center a two-part, single-line wordmark using exact visible text “Oki” in orange and “Fluent Twin” in warm charcoal, divided by a little neutral line.
2. Center headline on open blue sky with big friendly white web typography. Exactly two lines: “Hear yourself” then “fluent.” The second line can be a larger heavier italic cream display. Add only this Russian body, clear white, centered on two or three lines: “Запиши 15 секунд на английском и услышь свой голос с более чётким произношением.”
3. An original interactive-looking illustrated comparison card, a single cohesive 2D web component with rounded cream frame and two equal panes; preserve the art style of the Oki reference. Left pane is mint-aqua sky; right pane is pale sunny yellow. In each pane show the same bright orange Oki cat from chest up, large enough to read as a pair, expression open and curious. Left cat pronounces a rounded “oo” with a light, sparse 6-point cream lip-tracking outline hugging just its tiny mouth. Right cat pronounces the sound with a slightly different mouth shape and two small drawn sound-wave arcs beside its cheek. Use big cute ears, matching three cream stripes, round orange face, simple dark eyes. No phones needed. Connect the two sides visually with a single small centered white play disc in the bottom third between the cats, clear of either face. Inside the card, below each cat, legible labels exactly “Ты” and “Твой двойник”, in dark brown over pale cream. Use the art and only the functional controls here, without additional tags.
4. Directly underneath, one wide pill-shaped saturated orange primary CTA with dark burnt-orange pressed lower edge, white mic icon, and exact large white text “Услышать себя fluent”.
5. Beneath the primary CTA a smaller cream text-button or subtly outlined cream pill with a tiny play icon, exact text “Посмотреть на примере”. Keep it fully visible. The page has a narrow meadow and cloud accents at the lower corners or behind the card as part of the whimsical scene, without competing with either button.

Precise readable letterforms in Cyrillic and Latin, crisp pixel-aligned UI like a real screenshot. No additional text or numerals.
```

## Общий промпт для экранов 02–10

```text
Generate ONE polished, buildable high-fidelity mobile web screenshot for Oki Fluent Twin, portrait 390×844 aspect ratio, edge-to-edge screenshot. Image 1 is the approved landing and exact visual reference for this feature. Image 2 is the reference for Oki’s saturated orange tabby mascot. The product screens must look designed by the same team and retain the same color and component language. Use Oki's azure blue sky with soft white clouds and restrained sunny green meadow visible at the very bottom, warm milk-white cards with clear rounded corners, espresso brown text on pale surfaces, white titles against the deeper blue background, an orange rounded primary button with a burnt-orange lower edge and white type. Saturated, cheerful, softly dimensional cel-shaded illustrations of Oki with three pale stripes and big brown eyes, clean accessible UI typography and practical spacing. Keep controls crisp, mostly flat high contrast, very little decoration. Consistent small header: cream pill, subtle back arrow on the left within it, centered exact text “Oki | Fluent Twin” with the Oki word orange. 20px outer margins. Use clear 44px minimum interaction areas and an obvious visual hierarchy. All scene elements and actions must fit uncropped. No phone frame, OS status bar, browser UI, posters, titles outside the page, invented decoration text, or English besides supplied exact Latin copy. Treat supplied Cyrillic copy as typesetting, render accurately. Do not include any layout elements from the sample landing except the style, wordmark, mascot, and background palette.
```

## Промпты отдельных экранов

Каждый промпт добавлялся к общему.

### 02-consent

```text
Screen 2, consent and camera/microphone permissions. After the common header, headline “Разреши запись”. A friendly smaller Oki (upper body) demonstrating holding a camera, with two simple drawn icon shapes for camera and microphone beside it; its own compact illustration zone, ample space for the actual screen controls. Cream card containing the one required checkbox, shown checked in orange and with generously readable exact text “Согласен на обработку голоса и видео для создания двойника.” One separately spaced small lock-icon line in the same card “Запись удалится через 24 часа”. Full-width orange primary button with exact label “Включить камеру и микрофон”. Below it a quiet cream text action “Посмотреть на примере”. This is the consent screen before OS permissions, with only these labels. No native dialog. Use a restrained sky and meadow so the content is prominent.
```

### 03-record

```text
Screen 3, recording in progress. After the common header, white heading “Прочитай вслух”. Near top a small but highly readable cream phrase card with two lines of exact English prompt “Wow, what a wonderful view.” and “We were very well.”. Highlight only the first “Wow” in dark orange text. Below is a large rounded camera feed with small red dot and compact dark-on-white elapsed timer “00:06 / 00:15” pinned to the top left. Camera subject in this mockup is the SAME Oki orange cat, front-facing with muzzle visible, mouth in mid-speech, on a mint backdrop. Camera presents like a normal video component with no framing gimmicks: overlay a tiny precisely aligned track around the mouth using mint-bright small points and thin lines. Near bottom of feed add a small readable horizontal mint audio level meter with a microphone icon and a dark brown translucent backing so it reads clearly. Directly beneath feed use one full-width raised orange CTA with white stop icon and exact text “Остановить запись”. Show the active recording state only; the timer tells the viewer they are already past the countdown. All UI fits before a narrow meadow footer.
```

### 04-processing

```text
Screen 4, analyzing the recording. After the common header, white headline “Разбираем произношение” in two centered lines. Large illustrated Oki orange cat wearing friendly cream over-ear headphones against the blue sky, with one clear mint scan line and a few tracking points over the muzzle; focus on the same lovable character and original pose. A warm white card with exactly three compact status rows: green check icon plus “Слушаем звуки”; orange circular in-progress icon plus “Смотрим на губы”; subdued pending ring plus “Готовим двойника”. A simple slim orange progress track sits below these rows inside the same card, without arbitrary percentage. No buttons or dummy actions on this short processing screen. The card and mascot fill the screen comfortably, with the flower meadow visible at the lower edge. Clean mobile product design, not a busy loading illustration.
```

### 05-analysis

```text
Screen 5, pronunciation breakdown. After the common header, white heading “Разбор произношения”. Make a full but uncluttered functional screen. A compact rounded Replay player at top (roughly 100 CSS pixels tall) shows the face of the SAME front-facing orange Oki cat with a clearly localized thin coral mouth tracking outline, mint camera background and small film play button and “0.5×” controls. Beneath it a one-line pale caption strip “Wow, what a wonderful view.” with “Wow” highlighted in dark red on light coral, “wonderful” in amber, “view” in green, other words dark on cream. Next card has a compact orange chip “/w/” and heading “Звук /w/ в слове Wow”. Body line “Округли губы и слегка вытяни их вперёд.” Use one simple icon drawing of rounded lips on the right. Below, a soft lilac-accent cream “Accent DNA” card with the exact text “Казахстан 60% · Россия 40%”, “Главный вызов — /w/” and smaller “Развлекательная оценка”. Clear separation between helpful feedback and the Accent DNA collectible. Bottom one full-width orange CTA “Услышать двойника”. Vertical rhythm optimized for mobile; use only the copy listed.
```

### 06-twin

```text
Screen 6, the voice reveal, the main product moment. After the header use white title “Твой двойник готов” and compact supporting white line “Послушай, как звучит твой голос.”. Show a large, functional Before/After player inside one cream card, visually consistent with Image 1: two large facing views of precisely the same orange Oki character on mint and soft yellow backgrounds, classic cream play button with orange triangle at bottom center, readable paired switching tabs directly underneath the illustration with the exact labels “Оригинал” and “Двойник”; right tab orange-selected, left natural cream. The following single-line cream status pill should say “Видео ещё готовится”, with small orange spinner because the underlying audio is already playable. Add compact label “Язык двойника” and language buttons “EN”, “ES”, “TR”, “RU” in one row; EN selected in orange. Bottom main orange CTA with white text “Потренировать /w/” and a quieter cream secondary button “Поделиться”. Avoid extra technical text, progress percentages and redundant captions. All controls fully visible.
```

### 07-coach

```text
Screen 7, pronunciation coach after completing the second attempt. After header, centered heading “Потренируй /w/”. A small cream word panel with bold “Wow” and a speaker icon button beside exact text “Послушать”. Main cream comparison panel split in equal columns as on the landing, camera left (“Ты”), reference right (“Двойник · 0.5×”), the same large orange Oki face on mint/soft yellow backgrounds. Clear thin translucent ghost guide around the left lips, actual simple small rounded mouth shape shown on right. Immediately below it, a single cream result panel: big “82%” paired with “Близость к двойнику”, and a slim orange progress bar. In the same panel two equal mini-metrics, “Звук 84” and “Губы 76”. Action area has one large orange microphone button “Повторить” and one unobtrusive cream button “Завершить тренировку”. Balanced typography, never crowd the CTA, preserve one cohesive comparison, exactly the stated copy.
```

### 08-share

```text
Screen 8, sharing the vertical clip. After header add white title “Твой ролик готов”. The centerpiece is a genuine narrow 9:16 ROUNDED CLIP THUMBNAIL centered in the page, approximately 174px wide x 309px tall at 390 CSS-px total page width. Keep it large enough to convey video while leaving room for all actions. In the clip miniature show the Oki orange tabby before and the same Oki after in STACKED frames within the one vertical video (mint top with label “До”, butter-yellow bottom with label “После”). One simple cream play icon, discreet “Oki” watermark in clip upper right, and the legible small exact label “AI-generated” at the foot of the clip. Bottom link associated with clip is unnecessary on this screenshot. Beneath the clip, three compact actual action controls centered in a vertical stack: dominant full-width orange share icon button “Поделиться роликом”, quieter cream link-icon button “Бросить вызов другу”, and a small cream card with “Сохрани двойника и тренируйся каждый день” and short orange plain text action “Открыть Oki”. Do not invent social app buttons or mock a system share sheet. Fit everything on the page; if necessary slightly shrink the preview without changing its vertical proportion.
```

### 09-challenge

```text
Screen 9, a friend opens a challenge link before taking it. After header, big welcoming white title “Аружан бросает вызов!” over two centered lines. Main big cream invitation card: at its top a medium horizontal playable video thumbnail, showing the original orange Oki on a playful pastel mint backdrop with one small central cream/orange play button. Below within the card fit the actual visible info in hierarchy: “Аружан”, “72 из 100” accompanied by small label “Произношение”, then pale lilac Accent DNA strip with exact “Accent DNA”, “Казахстан 60% · Россия 40%”, and discreet “Развлекательная оценка”. Below the card a friendly but brief white instruction “Прочитай ту же фразу и сравни результат.”, and one full-width orange “Принять вызов” button. Use white cloud accents only outside cards, keep controls readable and consistent with the approved landing.
```

### 10-challenge-result

```text
Result state of Screen 9, friend has completed the challenge. After header, large white heading “Результаты челленджа”. Central cream comparison with two equal profile cards, mint left and soft yellow right, each containing a head portrait and same font. Left orange Oki tabby like reference with the labels “Аружан”, “72 из 100”, “Сложный звук /w/”. Right a distinguishable cream-colored tabby wearing a little lilac scarf in the same Oki cartoon style, with the labels “Ты”, “78 из 100”, “Сложный звук /v/”. Shared exact section label “Произношение” just above the two cards. The cards should celebrate both participants equally, without award, crown or ranking podium. Add a small cream quote card under the scores, optional simple mouth/sound icon, showing the exact shared phrase “Wow, what a wonderful view.”. One big full-width orange button with share icon, “Поделиться результатом”. Below it a quiet cream pill link “На главную”. Everything fits with a sunny meadow at the foot; no extra text.
```

## Правки после генерации

Референсом для каждой правки служил первоначальный макет соответствующего экрана.

### 02-consent

```text
Precisely edit this existing mobile UI screenshot in place. Preserve every element, positioning, fonts, proportions, colors, image, selected checkbox and all other text. Change only the three/four lines of consent copy beside the checked checkbox, with clean exact Cyrillic: “Согласен на обработку голоса и видео с помощью ИИ для создания двойника.” Reflow within the same card, keeping comfortable spacing. Do not add or change anything else. Portrait full-bleed original framing.
```

### 05-analysis

```text
Precisely edit this existing mobile UI mockup. Keep all visual design, layout, header, mascot, sizing, score-colored subtitle, Accent DNA and button preserved. Make just two content fixes. Change the lip tracking outline and its dots in the preview from white to deep coral red, and draw the cat's speaking mouth as a slightly open /v/ with top teeth against the lower lip, an approximation for the cat mockup. In the /w/ feedback card only, under the heading, replace the current sentence with exactly these two short sentences in Russian, legibly set on 3 lines and keeping the small lip illustration on the right: “Губа коснулась зубов — вышло /v/. Для /w/ округли губы.” Preserve original portrait framing and all other text. Do not change anything else.
```

### 06-twin

```text
Precisely edit this existing complete mobile UI screenshot in place. Change ONLY the top headline to exactly “Голос двойника готов” in clean Russian Cyrillic, with the same white typography centered on one single line. This makes it clear that the audio is ready even though the “Видео ещё готовится” status remains. Preserve every other word, graphic, shape, color, and alignment. Keep the screenshot framing, exact same aspect ratio and all page content.
```

## Дополнения после сверки с ТЗ

### 03a-countdown

Референс — `03-record.png`.

```text
Create a matching variant of this Oki Fluent Twin mobile web mockup. This is the second just BEFORE recording. Preserve the exact clean 852×1846 portrait frame, blue sky meadow, common header, illustrated orange Oki cat, mint camera, cream surfaces and font. Keep the exact existing English phrase card. Change heading to “Приготовься”. Remove the red recording dot and elapsed timer from the camera corner, since recording has not started. In the small center-lower area over the cat’s upper chest, clear of its mouth, add a large cream round countdown overlay containing just the bold orange numeral “3”. Retain the tiny mint face tracking outline on the lips and remove the live activity meter for this pre-record state. Replace bottom CTA with a cream secondary pill “Отмена” in dark brown. Preserve the layout, leave no black bars, no other new copy, no frame outside the app. Spell the exact Russian text correctly.
```

### 03b-record-review

Референс — `03-record.png`.

```text
Create a matching variant of this Oki Fluent Twin mobile web mockup. This screen appears after the 15-second recording is finished, with playback and a retry option. Preserve the same blue sky meadow, cream header, matching font and art and exact 852×1846 portrait format. Change heading to “Запись готова”. Preserve the two English lines in the existing phrase card. Reduce the height of the mint video preview enough to fit both buttons below, always keeping the orange Oki face and subtle mouth outline visible. Remove the red live dot and live audio meter. Inside camera video at bottom use simple compact cream video controls with orange play triangle, a thin progress line and exact label “0:00 / 0:15”. Primary orange button “К разбору” immediately below video. Secondary cream button “Перезаписать” underneath with curved replay arrow. Both fit comfortably above the illustrated meadow footer. No extra text, same original typography and color palette.
```

### 05-analysis-v2

Референс — `05-analysis.png`.

```text
Precisely edit this existing high fidelity Oki Fluent Twin screenshot in place. Preserve every other element, position, typography, dimensions, illustration, video controls, header, CTA and all other text. Add the brief playful exact Russian sentence “Губы любят /v/.” inside the lilac Accent DNA card between the line “Главный вызов — /w/” and the slightly smaller “Развлекательная оценка”. Gently tighten the vertical line spacing of this one card to fit all its lines without moving other sections. Do not add any icons, captions or decorative text and do not alter any other Cyrillic. Keep the same edge-to-edge tall portrait screenshot.
```

### 06a-audio-fallback

Референс — `06-twin.png`.

```text
Create the exact same tall mobile Oki Fluent Twin page shown, a minimal pixel-level edit. Preserve the same original canvas, header, title “Голос двойника готов”, subtitle, player, same orange Oki faces, same tabs, same language row, same buttons, colors, spellings and positions. Change only the one cream status pill below the player: replace the orange spinning icon with an equally sized orange headphones icon and replace its text with exactly “Доступна аудиоверсия”. It should read as a calm resolved state. No other changes. Same full bleed 852×1846-like portrait interface screenshot.
```

### 08a-download

Референс — `08-share.png`.

```text
Precisely edit only the main action on this Oki Fluent Twin mobile screenshot to show the direct download fallback when native file sharing is unavailable. Preserve absolutely every other element, typography, cartoon style, vertical cover thumbnail, header, texts and links, bright sky, bottom landscape and original full-bleed portrait framing. In the ORANGE primary button only, change the current share icon to a white downward arrow into a tray and change its text to exactly “Скачать ролик”. Keep the exact same button dimensions and typography. Do not add text, system UI or browser frame. Make the exact replacement easy to read.
```

### 08b-clip-storyboard

Референс — `08-share.png`.

```text
Create a single wide landscape product-design storyboard, three equally sized 9:16 vertical frames side by side with even gutters on a clean warm white neutral canvas, showing the exact video export output for Oki Fluent Twin. Use the Oki web mockup image as illustration reference ONLY. Do not show or copy web buttons or the play icon. Three sequential frames of the SAME social clip in left-to-right order. Left frame: mint-cyan background, same recognizable cheerful dimensional orange Oki tabby seen from chest up with small mint-white AR dots around mouth, upper-left cream label “До”, tiny white “Oki” watermark in upper-right, and readable lower caption exactly “Wow, what a wonderful view.” with dark brown text on a warm opaque cream caption background. Middle frame: pale sunny yellow background, same cat with a different rounded speaking mouth, upper-left cream label “После”, same small white “Oki” watermark on upper-right, same whole subtitle “Wow, what a wonderful view.”, and a small correctly spelled “AI-generated” label separate from captions. Right frame: vivid blue sky, small clouds, daisies and low meadow from reference, Oki happily pointing toward a large central readable warm cream title “Услышь своего двойника” with a white pill directly below with exact example address “fluent-twin.example”. Place orange “Oki” wordmark near the top in cream pill. No QR, extra text, arrows between frames, surrounding labels, arbitrary footer, or buttons. All three upright frames entirely visible in one flat presentation, each about 9:16 aspect ratio. Precise typography and consistent playful Oki art.
```

### 07a-demo-coach

Референс — `07-coach.png`.

```text
Edit this exact portable mobile interface screenshot as a defined DEMO MODE using prerecorded examples. Preserve the 852×1846-like full bleed portrait framing, same sky/meadow, Oki artwork, header, /w/ heading, rest of text and scores, typography, comparison panes and buttons. Between the header and page title, insert a small centered readable cream pill badge with text exactly “Демо без камеры”. Within the left comparison pane, change the short label “Ты” to “Пример”. In the bottom orange button, replace “Повторить” with “Следующая попытка” and change its icon from a microphone to a white play/next triangle; same button style, clear text. Keep other words as written. Slightly tighten the whitespace above the page title so that the added demo pill fits comfortably without cutting off any existing content, and keep clean touch spacing.
```
