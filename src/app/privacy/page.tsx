import type { Metadata } from "next";
import { Card, Screen } from "@/components/ui";

export const metadata: Metadata = { title: "Приватность — Oki Fluent Twin" };

// Что и куда уходит (ТЗ §7). Держать в соответствии с кодом: src/lib/server/*, deploy/nginx.
const ROWS: { what: string; where: string; keep: string }[] = [
  { what: "Видео с камеры", where: "Остаётся в браузере. Губы анализируются на устройстве (MediaPipe)", keep: "Не покидает устройство" },
  { what: "Звук записи и попыток", where: "Наш сервер → OpenAI: оценка произношения и тайминги слов. Для Accent DNA — только список ошибок, без звука", keep: "Сервер не сохраняет. OpenAI по API не обучается на данных и хранит их до 30 дней для защиты от злоупотреблений" },
  { what: "Образец голоса для двойника", where: "Наш сервер → WaveSpeed: клон голоса", keep: "Сгенерированные фразы удаляются сразу. Загруженный образец WaveSpeed стирает сам, максимум через 7 дней" },
  { what: "Голос двойника", where: "Возвращается в браузер", keep: "На сервере не хранится" },
  { what: "Ссылка-вызов", where: "Имя, балл, фраза и сложный звук — внутри подписанной ссылки", keep: "На сервере не хранится, ссылка действует 30 дней" },
  { what: "Технические логи", where: "Сервер: IP, адрес запроса, время, код ответа", keep: "14 дней. Счётчики лимитов по IP — в памяти, сбрасываются за сутки" },
];

export default function PrivacyPage() {
  return (
    <Screen back="/start" title="Приватность">
      <Card className="px-5 py-4 text-[16px] font-bold leading-snug">
        Аккаунта нет, запись начинается только после твоего согласия и разрешения камеры и микрофона. Голос клонируется только из твоей живой
        записи и используется только в этой сессии.
      </Card>
      {ROWS.map((r) => (
        <Card key={r.what} className="px-5 py-4">
          <h2 className="text-[18px] font-black">{r.what}</h2>
          <p className="mt-1 text-[15px] font-bold leading-snug text-ink/80">{r.where}</p>
          <p className="mt-1 text-[15px] font-bold leading-snug">{r.keep}</p>
        </Card>
      ))}
      <Card className="px-5 py-4 text-[15px] font-bold leading-snug">
        Посмотреть всё без камеры и микрофона можно на примере — он не отправляет никаких данных. Вопросы и удаление — через{" "}
        <a href="https://github.com/Rauan228/Oki-Fluent-Twin/issues" className="underline decoration-2 underline-offset-2">
          репозиторий проекта
        </a>
        .
      </Card>
    </Screen>
  );
}
