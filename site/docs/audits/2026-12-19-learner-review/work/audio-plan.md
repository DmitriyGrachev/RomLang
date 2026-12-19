# R4 · Озвучка RomLang, волна 0 · 19.12.2026

База и HEAD `2a7704511b1026d700ca80ac3cf6ab8d441ac6f0`. [Бриф R4 и D2](../README.md#r4--звук). Новый коммит не создавался.

| Что | Результат |
|---|---|
| Только `work/audio-plan.md` | Опись, расчёт, проект для SPEC-AUDIO и I8, проверка B8 для владельца |
| Исходники, Git, инфраструктура | Без изменений. Аудио не создавал, запросов к синтезаторам не отправлял |

**Предложение.** До D2 собрать манифест без записей и проверить проигрыватель на подставных данных. После D2 сравнить 20 фраз вслепую. Начать с первого урока A0 v2, затем покрыть A0–A2 одним файлом на вариант произношения. Ориентир по нынешним данным **6 917 кандидатов, 186 559 знаков, 54,9–73,3 МБ**. Объём новых 12 уроков уточнить после I4–I6.

## Опись

Строки уникальны внутри каждого столбца и уровня. Суммарные строки пересчитаны через объединение множеств. Знаки Unicode включают пробелы и пунктуацию. Оценка для моно при 24–32 кбит/с в десятичных МБ. Допущение для планирования — 12 знаков/с плюс 0,4 с на клип, объём = (знаки / 12 + 0,4 × клипы) × кбит/с / 8000. Контейнер, другие голоса, повторная генерация и сетевые расходы сверх этого. После пилота измерить длительность, байты и фактическую стоимость отдельно для слов, фраз и монологов.

| Уровень | База §3.5, строки / знаки | D | S → C | P | L | M | X | Пакет, строки / знаки | МБ |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A0 | 285 / 4 177 | 269 | 16 → 24 | 15 | 0 | 0 | 601 | 835 / 12 083 | 4,0–5,4 |
| A1 | 1 444 / 29 602 | 1 392 | 52 → 52 | 83 | 345 | 0 | 1 367 | 2 837 / 55 444 | 17,3–23,0 |
| A2 | 1 873 / 73 096 | 1 803 | 70 → 70 | 3 | 175 | 144 | 1 765 | 3 838 / 122 422 | 35,2–46,9 |
| B1 | 1 933 / 91 525 | 1 863 | 70 → 282 | 10 | 171 | 180 | 2 209 | 4 598 / 162 790 | 46,2–61,6 |
| B2 | 2 733 / 145 213 | 2 653 | 80 → 127 | 54 | 138 | 144 | 2 158 | 5 068 / 231 456 | 63,9–85,3 |
| **A0–A2** | **3 134 / 104 281** | | | | | | | **6 917 / 186 559** | **54,9–73,3** |
| **A0–B2** | **6 817 / 334 537** | | | | | | | **15 335 / 572 413** | **161,5–215,3** |

- База = D (примеры, словарь глав, обе стороны сравнений) ∪ S (оба сценария каждой главы). Пакет = D ∪ C ∪ P ∪ L ∪ M ∪ X. Вместо озвучивания подписей «Ana:», «Dan:» брать C из `deep/listening-cues.json`, 288 сценариев, 555 реплик с ролями и темпом. Идентификаторы реплик сохранять.
- P — `audio` либо [speakablePrompt](../../../../lib/course/lesson-chrome.ts) для deep, дополнительно та же эвристика для life. В одном deep по уровням 15 / 79 / 1 / 10 / 37. **Условия требуют проверки до любого ▶**, включая браузер. Проходят `Mariaesteaici`, `Ea este douăzeci de ani.`, списки через «/». Проверить также варианты вроде `vecin / vecină`, числа, омографы и буквы. Без P остаются 6 834 / 185 241 для A0–A2 и 15 191 / 568 796 для всех уровней.
- L — life, слова, фразы, примеры обеих теорий, исправленные образцы, тексты и модели переноса. M — фразы поддержки миссий. X — все 4 053 словарные записи, включая `cards-*`, по `entry.level`, леммы, `cardForms`, примеры и варианты значений. Отдельная опция F добавляет формы существительных, глаголов и прилагательных. С F пакет вырастет до 10 033 / 209 915 для A0–A2 и 22 577 / 632 856 для всего курса.
- Граница описи — действующие учебные поля R4. Архивы `editions`, `recovery`, ошибочные варианты, ударения `stress`, свободная смешанная теория, ответы и экзамены исключены. Для полного покрытия кнопок отдельно сопоставить вычисляемые `gapWord`, решения после проверки и словарь экрана с манифестом. Не отправлять ввод ученика, имена из профиля или микрофон поставщику.

## Как собрать и доставить

1. В `scripts/build-audio-manifest.mjs` собрать происхождение каждой строки (уровень, ID, поле, позиция, cue ID, редакция), исходное написание и проверенный `spokenText`. Общая функция в `lib/course/audio-manifest.ts` применяет NFC, замену последовательностей пробельных символов одним пробелом и trim. Сохранять регистр, диакритику, дефисы и знаки вопроса. Блокировать седили, пропуски и кириллицу. Исправления произношения утверждать отдельно. Привязка по месту использования исключает случайное чтение ошибочной фразы, даже если такой текст есть в другом уроке.
2. `textHash = SHA-256(UTF-8(normalizedText))`. Ключ файла — полный SHA-256 от фиксированного JSON-массива `[schema, "ro-RO", spokenText, provider, modelVersion, voice, styleVersion, pace, synthesisRate, format, encoderVersion]`. Хранить также `bytes, durationMs, fileSha256, mime, url, status`. Один ключ на совпадающие параметры, повторные ссылки на него сохраняют порядок диалога. Базовый темп 1×, `pace` реплики учитывать один раз. Переключатель 0,75× не создаёт дублей. Публиковать только проверенные файлы со статусом `ready`. Клиенту отдавать небольшой индекс текущей главы или раздела по требованию, без полного списка текстов и ответов.
3. Для открытых материалов пилота — `site/public/audio/v1/<префикс>/<ключ>.ogg` и версионированный индекс. Подготовить файлы до сборки, включить их в передаваемые владельцу материалы релиза. [Vite](https://vite.dev/guide/assets.html#the-public-directory) копирует public. При сведении проверить путь `dist/client/audio/` и совпадение хешей. В `wrangler.local.json` эта папка клиента служит корнем статики. [Cloudflare](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) по умолчанию отдаёт совпавшую статику до Worker. Не полагаться на авторизацию Worker для таких URL.
4. [Лимиты Cloudflare](https://developers.cloudflare.com/workers/platform/limits/) на версию — 20 000 файлов Free или 100 000 Paid, до 25 МиБ каждый. Считать всё дерево сборки, включая остальные ресурсы (сейчас 520 файлов в public). С F даже один голос A0–B2 превышает Free. [ChatGPT Sites](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) не указывает фиксированного предела файлового хранилища на сайт. Лимит пакета публикации и тариф Worker из этого не следуют. До тиражирования подтвердить вместимость у владельца.
5. Если доступ закрытый или статика не помещается, использовать существующий [R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/). Отдельно загрузить проверенные объекты в `BUCKET/course-audio/v1/` разрешённым владельцем способом, сверить размер и хеш, затем переключить индекс. Сборка сама R2 не наполняет. В `app/api/course-audio/[hash]/route.ts` через текущий Vinext Worker проверять доступ, формат ключа и наличие в опубликованном индексе, поддержать GET/HEAD, Range, 206/416, MIME, ETag и приватный кеш. Сохранить предыдущий индекс для отката. Не менять `.openai/hosting.json`, DB, BUCKET и `worker/index.ts`. Не смешивать с `AudioRecorder` и `/api/recordings`.

## ▶ и проверка B8

**Сейчас, на каждом устройстве владельца.** В Windows открыть Edge с интернетом и курс в песочнице на порту 5174. В аудировании выбрать «Румынский голос» и прослушать реплику. Затем нажать ▶ у первого примера урока. Записать устройство, ОС, браузер и версию, имя голоса, слышимость и правильность румынского в обеих точках. [Edge допускает онлайн-голоса](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/configureonlinetexttospeech), их может ограничить политика. Наличие голоса в «Чтении вслух» само по себе ничего не подтверждает для сайта.

Если список пуст, в Windows нажать Win+Ctrl+N → «Добавить устаревшие голоса» → параметры речи → «Управление голосами» → «Добавить голоса» → Romanian (Romania), **Andrei** по [списку Microsoft](https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-a-supported-languages-and-voices). После установки перезапустить браузер и повторить проверку. В другом браузере проверить заново. Решает его [getVoices() после voiceschanged](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices) и успешное прослушивание. Сейчас выбор в студии не управляет `SayButton`, который берёт первый ro-* и темп 0,9. Если голос не слышен, зафиксировать сбой. **B8 остаётся открытым** до проверки владельцем именно браузерного голоса.

**Для I8.** Один проигрыватель, одна активная последовательность. В первом уроке показать ▶ у «Bună ziua!» сразу, подгрузить индекс с уроком. Цель — первый звук за 30 с от входа по нажатию. Без автозапуска.

- Для разрешённой фразы выбрать готовый поддерживаемый файл. Проверить `canPlayType`, обработать 404, зависание, неверный MIME и ошибку декодирования. При блокировке [play()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play) предложить повторное нажатие. [playbackRate](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playbackRate) 1 или 0,75, сохранять высоту. Существующие темпы студии оставить. После начала подгружать только следующую доступную реплику, без проигрывания, при экономии трафика пропускать.
- Нет файла или он не запустился → выбранный доступный `voiceURI`, затем ro-RO, затем другой `/^ro(?:[-_]|$)/i`. Пустой список перепроверить по `voiceschanged` с ограничением ожидания, например 2 с. Установить `utterance.voice`, язык и `rate`. Не пускать голос по умолчанию вслепую. Ошибка или нет голоса → «Румынский голос недоступен. Откройте Edge или добавьте голос Andrei в Windows». Без раскрытия задания. Передавать через `onFallback` или `role=status`. При старте показывать фактический источник, например «Синтез речи · файл · Alina · 0,75×» или «Синтез речи · Edge · Andrei · ro-RO · локально/онлайн» по `localService`.
- Новый клик, смена урока, стоп или включение микрофона отменяют старую последовательность, включая загрузку. Поздние события игнорировать. После частичного проигрывания предлагать повтор текущей реплики. В `StudyStudio.RomanianAudio` убрать зависимость доступности кнопки исключительно от списка голосов. Передавать сценарий и проверенную последовательность C. Сохранить `disabled`, один `onPlay` на попытку с правом отказа, без повторного списания в `ExamLab` при откате, `onComplete` только после конца всех реплик. Открытие расшифровки остаётся подсказкой. Прослушивание не даёт освоения.

## D2 · Сведения проверены через web 19.12.2026

**Для каждого из трёх сервисов нужно решение владельца.** Браузер остаётся вариантом без пакетной генерации и ключа. Смета в USD для A0–A2 / A0–B2, один проход, без налогов и повторов. Перед оплатой проверить регион, оставшуюся квоту, ставку и права для конкретного аккаунта.

| Вариант | Интерфейс и ограничения | Смета |
|---|---|---|
| Google Cloud TTS — нужно решение владельца | [ro-RO-Wavenet-B](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types), [REST text:synthesize](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize), plain text, OGG_OPUS из base64. [Лимит 5 000 байт](https://docs.cloud.google.com/text-to-speech/quotas), максимум описи 1 640. [Токен](https://docs.cloud.google.com/text-to-speech/docs/authentication) `GOOGLE_ACCESS_TOKEN`, проект `GOOGLE_CLOUD_PROJECT`. | [WaveNet](https://cloud.google.com/text-to-speech/pricing) до 4 млн знаков/мес. бесплатно с подключённым биллингом. При свободной квоте $0, при исчерпанной $4/млн ≈ $0,75 / $2,29. |
| Azure Speech — нужно решение владельца | [ro-RO-AlinaNeural или EmilNeural](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support), [региональный REST](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech), экранированный SSML, `ogg-24khz-16bit-mono-opus`. `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`. | [F0 — 500 тыс. знаков/мес.](https://azure.microsoft.com/en-us/pricing/details/speech/). Для размещения записей закладывать платный тариф согласно [условиям Microsoft](https://www.microsoft.com/licensing/terms/productoffering/MicrosoftAzureServices/EAEAS/GeneralServiceTerms). Цена S0 на странице показана как «$–». При ставке P за млн — 0,186559 P / 0,572413 P. До подтверждения P платный запуск блокировать. |
| OpenAI — только справочный расчёт для исключённой модели. Генерация заблокирована до выбора разрешённой модели, подтверждения цены и D2 | [Отключение tts-1, tts-1-hd, gpt-4o-mini-tts 06.01.2027](https://developers.openai.com/api/docs/guides/text-to-speech). Для новой реализации [Realtime WebSocket](https://developers.openai.com/api/docs/guides/voice-websockets?voice-api=realtime), `OPENAI_API_KEY`, `gpt-realtime-2.1-mini`, marin, отдельный контекст на фразу. Собрать [аудиофрагменты PCM](https://developers.openai.com/api/docs/guides/realtime-conversations), проверить завершение, дословность и румынское произношение на пилоте. Поддержку ro-RO для этой модели отдельно не подтвердил. Явно сообщать об ИИ-озвучке. | [Бесплатного уровня нет, $20/млн выходных аудиотокенов](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini). При [50 мс/токен](https://developers.openai.com/api/docs/guides/voice-latency-cost?voice-api=realtime) ≈ $7,33 / $21,53 только за звук. Плюс инструкции, текст и прочие токены. Полный курс превышает порог. |

**Слепой пилот после D2.** Одинаковые тексты, 1×, выровненная громкость, случайный порядок и скрытые имена для каждой фразы. По одному голосу каждого доступного сервиса и браузер как контроль. Слушатель со знанием румынского отмечает пропуски и подмены слов, ударения, ă/â/î/ș/ț, конечное i, интонацию и числа. Владелец оценивает разборчивость и естественность от 1 до 5, повторяет на 0,75×. Ошибка текста или произношения требует исправления до выпуска. Среди прошедших сравнить средние оценки, затем цену и поддержку устройств. Раскрыть имена после оценки.

| № | Фраза | № | Фраза |
|---|---|---|---|
| 1 | Bună ziua! | 11 | Atât, mulțumesc. |
| 2 | Mulțumesc! | 12 | Doi lei cincizeci. |
| 3 | Cu plăcere! | 13 | Alo, bună ziua! Sunt curierul. |
| 4 | Scuzați! | 14 | Apartamentul 25, scara B, etajul 4. |
| 5 | Nu înțeleg. | 15 | Îmi pare bine! |
| 6 | Vorbiți mai rar, vă rog. | 16 | La ce stație cobor? |
| 7 | Puteți să repetați? | 17 | O apă plată. |
| 8 | Învăț română. | 18 | E trei și jumătate. |
| 9 | Doriți o pungă? | 19 | Ne vedem mâine la zece. |
| 10 | Plătesc cu cardul. | 20 | Nu avem apă caldă. |

### Контракт будущих команд из site/

```text
node --experimental-strip-types scripts/build-audio-manifest.mjs --levels A0,A1,A2 --check
node scripts/generate-audio.mjs --provider google --voice ro-RO-Wavenet-B --sample 20 --dry-run
node scripts/generate-audio.mjs --provider azure --voice ro-RO-AlinaNeural --sample 20 --dry-run
# OpenAI исключён из запуска до подтверждения допустимой модели и тарифа.
```

- Без `--check` построить манифест. По умолчанию генератор только считает пропуски, байты и расходы без сети. `--sample 20` берёт фиксированную таблицу. Для партии указать `--levels A0,A1,A2 --resume --execute --max-usd 20` после D2. Суммировать пилот, все сервисы, партии и повторы. При неизвестной цене или прогнозе свыше $20 остановиться до ответа владельца. Ключ только из окружения локального процесса, без CLI, журналов, клиента и сборки.
- Пропускать проверенный файл по ключу, размеру и контрольной сумме. Новое писать во временный файл, проверять формат и длительность, атомарно переименовывать и отмечать в журнале затрат. Ограничить параллелизм, для 429 соблюдать Retry-After, для 5xx ограничить повторы с задержкой. При неопределённом списании сверить расход до повтора. Хранить отклонённые варианты отдельно. Дополнительные инструменты для OpenAI — `ws` для авторизованного WebSocket и FFmpeg для кодирования PCM в Opus, **для каждого нужно решение владельца**. Для REST достаточно fetch в Node. Фактический битрейт поставщиков может отличаться от расчётного.
- Координатору согласовать правки вне I8 в `StudyStudio.tsx`, вызовах из `LessonFlow.tsx` и при необходимости в `AudioRecorder.tsx` через `onActive`. При добавлении глав согласовать с I3–I6 пересчёт фиксированных 288 в `scripts/build-listening-cues.mjs` и `tests/listening-cues.test.ts`. Команды в `package.json` необязательны. В I8 проверить на заглушках попадание по ключу, повторный запуск, отсутствие голоса при рабочем файле, 404, позднюю загрузку голосов, отмену, смену темпа, единственность списания и завершения. Отдельно измерить долю готовых файлов среди разрешённых строк без браузерного синтеза, цель 100% A0–A2.

## Проверки и открытые вопросы

| Выполнено | Результат |
|---|---|
| Из корня `git -c safe.directory="$env:USERPROFILE/RomLang" rev-parse HEAD 2a77045` | SHA совпали. Разовый параметр из-за разных владельцев каталога и процесса |
| Из site/ `node scripts/build-listening-cues.mjs` без флага записи | Успех, 288 сценариев и 555 реплик совпали с каталогом |
| Из site/ `node --experimental-strip-types -` со скриптом ниже через stdin, Node 22.23.2 | Пять уровней, совпадение базовых чисел §3.5, пересчёт таблицы |
| Внешняя проверка | Официальные ссылки в разделах выше. Ставка Azure S0 требует региона и тарифа |

Открыты D2 (поставщик, доступ, оплата), B8 и вместимость релиза Sites. Аудио, браузер, сервер, тесты приложения, tsc, check:*, линт и сборка не запускались. Изменён только отчёт, полный прогон у координатора.

<details>
<summary>Скрипт описи для повторной проверки из site/ в PowerShell</summary>

`counts` выводит D, S, C, P, L, M, X, F. В массивах статистики идут строки, знаки, МБ при 24 и 32 кбит/с. `core` и `pack` относятся к уровню, `base`, `total`, `noPrompt` и `extra` накоплены от A0.

```powershell
@'
const {readFileSync,readdirSync}=require('node:fs')
const {speakablePrompt}=require('./lib/course/lesson-chrome.ts')
const get=f=>JSON.parse(readFileSync('content/'+f+'.json','utf8'))
const cues=get('deep/listening-cues')
const lex=readdirSync('content/lexicon').filter(f=>f.endsWith('.json')).flatMap(f=>{
  const d=get('lexicon/'+f.slice(0,-5))
  return Array.isArray(d)?d:d.entries
})
const norm=s=>s.normalize('NFC').replace(/\s+/gu,' ').trim()
const union=(...sets)=>new Set(sets.flatMap(s=>[...s]))
const stats=s=>{
  const n=[...s].reduce((a,t)=>a+[...t].length,0)
  const sec=n/12+s.size*0.4
  return [s.size,n,...[24,32].map(k=>(sec*k/8000).toFixed(1))]
}
let base=new Set(),total=new Set(),noPrompt=new Set(),extra=new Set()
for(const l of ['A0','A1','A2','B1','B2']){
  const [D,S,C,P,L,M,X,F]=Array.from({length:8},()=>new Set())
  function add(set,...items){
    for(const s of items) if(typeof s==='string' && /\p{Script=Latin}/u.test(s) && !/\p{Script=Cyrillic}/u.test(s)) set.add(norm(s))
  }
  const ro=(set,rows)=>rows.forEach(x=>add(set,x.ro))
  for(const a of get('deep/'+l)){
    ro(D,[...a.examples,...a.vocabulary,...a.contrasts.flatMap(x=>[x.left,x.right])])
    add(S,a.listening.script,a.listening.transferScript)
    for(const k of ['main','transfer']) for(const v of cues[a.id+'.'+k].cues) add(C,v.text)
    for(const e of a.exercises) add(P,e.audio||speakablePrompt(e.prompt,e.kind))
  }
  const deepPrompts=P.size
  if(l!=='A0'){
    const life=get('life-'+l)
    for(const u of life.units){
      ro(L,[...u.words,...u.phrases,...u.theory.examples])
      add(L,u.transfer.model,...u.exercises.map(e=>e.text),...u.theory.mistakes.map(x=>x.right))
      for(const e of u.exercises) add(P,speakablePrompt(e.prompt,e.type))
    }
    for(const t of life.theory??[]) for(const b of t.sections) ro(L,b.examples)
  }
  if(!['A0','A1'].includes(l)) for(const m of get(l+'-mission-support').missions) ro(M,m.phrases)
  for(const x of lex.filter(x=>x.level===l)){
    add(X,x.lemma,...(x.cardForms??[]))
    for(const y of [x,...Object.values(x.cardSenses??{})]){
      add(X,y.example?.ro)
      add(F,y.noun?.plural,y.noun?.definite,y.verb?.eu,y.verb?.el,y.verb?.participle,y.adj?.f,y.adj?.mpl,y.adj?.fpl)
    }
  }
  const core=union(D,S), pack=union(D,C,L,M,X,P)
  base=union(base,core)
  total=union(total,pack)
  noPrompt=union(noPrompt,D,C,L,M,X)
  extra=union(extra,pack,F)
  console.log(JSON.stringify({l,deepPrompts,counts:[D,S,C,P,L,M,X,F].map(s=>s.size),
    maxBytes:Math.max(...[...pack].map(t=>Buffer.byteLength(t))),
    core:stats(core),base:stats(base),pack:stats(pack),total:stats(total),
    noPrompt:stats(noPrompt),extra:stats(extra)}))
}
'@ | node --experimental-strip-types -
```

</details>
