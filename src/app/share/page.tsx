"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { TypeCard } from "@/components/type/TypeCard";
import { Btn, Card, Icon, MockBadge, Pill, Screen, Spinner, DemoBadge } from "@/components/ui";
import { firstSentenceRange } from "@/lib/analysis";
import { composeClip } from "@/lib/client/clip";
import { createChallenge } from "@/lib/client/pipeline";
import { revealFourth } from "@/lib/client/speakingType";
import { track } from "@/lib/client/track";
import { getLang, useLang, useT } from "@/lib/client/lang";
import { flow, useFlow } from "@/lib/client/store";
import { dict, localizeDna, type Lang } from "@/lib/i18n";
import { PHRASES } from "@/lib/phrases";
import { codeLabel, typeTitle } from "@/lib/speakingTypes";
import { DevDemoExport } from "./DevDemoExport";

export default function SharePage() {
  const router = useRouter();
  const lang = useLang();
  const t = dict(lang);
  const mode = useFlow((s) => s.mode);
  const recording = useFlow((s) => s.recording);
  const clip = useFlow((s) => s.clip);
  const twin = useFlow((s) => s.twin);
  const twinVideo = useFlow((s) => (s.video.status === "ready" ? s.video.url : undefined));
  const speakingType = useFlow((s) => s.speakingType);
  const dnaRaw = useFlow((s) => s.dna.data);
  const dna = dnaRaw && localizeDna(dnaRaw, lang);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!recording || twin.status !== "done") router.replace("/");
  }, [recording, twin.status, router]);

  // Четвёртая буква типа открывается здесь — после коуча или вместо него. До сборки ролика: тип попадает в финальный кадр.
  useEffect(() => {
    revealFourth();
  }, []);

  useEffect(() => {
    const s = flow.get();
    if (started.current || s.clip || !s.recording || !s.twin.data) return;
    started.current = true;
    const words = s.assess.data?.words ?? [];
    const origRange = firstSentenceRange(words) ?? [0, Math.min(6, s.recording.duration)];
    const twinWords = s.twin.data.words;
    const twinRange = twinWords?.length ? (firstSentenceRange(twinWords) ?? undefined) : undefined;
    const subtitle = PHRASES[s.phraseId].text.split(/(?<=[.!?])\s/)[0];
    const code = s.speakingType?.code;
    // Ролик собирается один раз — на языке, выбранном в момент сборки.
    const clipLang = getLang();
    const c = dict(clipLang);
    composeClip({
      origUrl: s.recording.url,
      origRange: [origRange[0], Math.min(origRange[1], s.recording.duration)],
      twinVideoUrl: s.video.status === "ready" ? s.video.url : undefined,
      twinAudioUrl: s.twin.data.audioUrl,
      twinRange: s.twin.mock ? [origRange[0], origRange[1]] : twinRange,
      subtitle,
      mirror: s.mode !== "demo",
      siteUrl: window.location.host,
      typeTag: code?.length === 4 ? { code, name: typeTitle(code, clipLang) } : undefined,
      text: { before: c.common.before, after: c.common.after, ...c.clip },
      onProgress: setProgress,
    })
      .then((c) => flow.set({ clip: c }))
      .catch((e) => {
        console.error("clip", e);
        setFailed(true);
      });
  }, []);

  // Web Share с файлом есть не везде (S-2): иначе показываем «Скачать ролик».
  const canShareFile = useMemo(() => {
    if (!clip) return false;
    const file = new File([clip.blob], `oki-fluent-twin.${clip.mime.includes("mp4") ? "mp4" : "webm"}`, { type: clip.mime });
    return Boolean(navigator.canShare?.({ files: [file] }));
  }, [clip]);

  if (!recording) return null;

  const fileName = `oki-fluent-twin.${clip?.mime.includes("mp4") ? "mp4" : "webm"}`;
  const share = async () => {
    if (!clip) return;
    const file = new File([clip.blob], fileName, { type: clip.mime });
    try {
      await navigator.share({ files: [file], title: "Oki Fluent Twin", text: t.share.clipText(window.location.origin) });
    } catch {
      /* пользователь закрыл меню */
    }
  };

  return (
    <Screen back={mode === "demo" ? "/twin" : "/coach"} title={t.share.title} badge={mode === "demo" ? <DemoBadge /> : twin.mock ? <MockBadge>{t.share.mock}</MockBadge> : undefined}>
      <div className="media-frame mx-auto w-[64%] max-w-[300px] !rounded-[34px] !p-2.5">
        <div className="relative aspect-[9/16] overflow-hidden rounded-[26px] bg-teal">
          {clip ? (
            <video src={clip.url} controls playsInline poster={clip.poster} className="absolute inset-0 size-full object-cover" />
          ) : (
            <>
              {/* Пока ролик собирается — кадры своей же записи, а не картинки-заглушки с котом. */}
              <video src={`${recording.url}#t=0.1`} muted playsInline preload="metadata" className={`absolute inset-x-0 top-0 h-1/2 w-full object-cover ${mode !== "demo" ? "-scale-x-100" : ""}`} />
              <video src={`${twinVideo ?? recording.url}#t=0.1`} muted playsInline preload="metadata" className={`absolute inset-x-0 bottom-0 h-1/2 w-full object-cover ${mode !== "demo" ? "-scale-x-100" : ""}`} />
              <Pill className="absolute left-3 top-3">{t.common.before}</Pill>
              <Pill className="absolute left-3 top-[calc(50%+12px)]">{t.common.after}</Pill>
              <div className="absolute inset-0 grid place-items-center bg-ink/30">
                <div className="flex flex-col items-center gap-2 rounded-3xl bg-cream px-5 py-4 text-center font-extrabold">
                  {failed ? (
                    <span className="text-[15px]">{t.share.clipFailed}</span>
                  ) : (
                    <>
                      <Spinner className="size-8 text-orange" />
                      <span className="text-[15px]">{t.share.building(Math.round(progress * 100))}</span>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {canShareFile ? (
        <Btn onClick={share} disabled={!clip} icon={<Icon name="share" className="size-7" />}>{t.share.shareClip}</Btn>
      ) : (
        <a
          href={clip?.url}
          download={fileName}
          aria-disabled={!clip}
          className={`btn-primary flex h-[64px] w-full items-center justify-center gap-3 rounded-full text-[22px] font-extrabold ${clip ? "" : "pointer-events-none opacity-70"}`}
        >
          <Icon name="download" className="size-7" /> {t.share.download}
        </a>
      )}

      {speakingType && (
        <>
          <TypeCard type={speakingType} dna={dna} />
          <Btn variant="soft" size="md" onClick={() => void shareType(speakingType.code, lang)} icon={<Icon name="share" className="size-6" />}>
            {t.share.shareType}
          </Btn>
        </>
      )}

      <ChallengeBox />

      <Card className="px-6 py-4">
        <p className="text-[19px] font-extrabold leading-snug">{t.share.saveTwin}</p>
        <a href={t.share.okiUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[19px] font-black text-orange">
          {t.share.openOki}
        </a>
        <p className="mt-1 text-[12px] font-semibold text-ink-soft">{t.share.okiStub}</p>
      </Card>

      {process.env.NODE_ENV === "development" && mode === "live" && <DevDemoExport />}
    </Screen>
  );
}

async function shareType(code: string, lang: Lang) {
  const text = dict(lang).share.typeText(typeTitle(code, lang), codeLabel(code));
  const url = window.location.origin;
  const canShare = typeof navigator.share === "function";
  track("type_shared", { code, channel: canShare ? "share" : "copy" });
  try {
    if (canShare) await navigator.share({ title: "Oki Fluent Twin", text, url });
    else await navigator.clipboard.writeText(`${text} ${url}`);
  } catch {
    /* закрыли меню */
  }
}

function ChallengeBox() {
  const t = useT();
  const poster = useFlow((s) => s.clip?.poster);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(false);
    try {
      setLink(await createChallenge(name.trim(), poster));
    } catch {
      setError(true);
    }
    setBusy(false);
  };
  const copy = async () => {
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: "Oki Fluent Twin", text: t.share.challengeText(name), url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      await navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined);
    }
  };

  if (!open)
    return (
      <Btn variant="soft" size="md" onClick={() => setOpen(true)} icon={<Icon name="link" className="size-6" />}>
        {t.share.challengeOpen}
      </Btn>
    );
  return (
    <Card className="px-5 py-4">
      {link ? (
        <>
          <p className="text-[17px] font-extrabold">{t.share.linkReady}</p>
          <div className="mt-2 flex items-center gap-2 rounded-2xl bg-cream-2 px-3 py-2">
            <span className="flex-1 truncate text-[15px] font-bold">{link}</span>
            <button onClick={copy} className="btn-primary flex h-10 items-center gap-1.5 rounded-full px-4 text-[15px] font-extrabold">
              <Icon name="copy" className="size-5" /> {copied ? t.share.copied : t.share.send}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="text-[17px] font-extrabold" htmlFor="ch-name">{t.share.nameLabel}</label>
          <div className="mt-2 flex gap-2">
            <input
              id="ch-name"
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.share.namePlaceholder}
              className="h-12 flex-1 rounded-full border-2 border-line bg-white px-4 text-[17px] font-bold outline-none focus:border-orange"
            />
            <button onClick={create} disabled={!name.trim() || busy} className="btn-primary h-12 rounded-full px-5 text-[16px] font-extrabold">
              {busy ? <Spinner /> : t.share.create}
            </button>
          </div>
          {error && <p className="mt-2 text-[14px] font-bold text-bad">{t.share.createFailed}</p>}
        </>
      )}
    </Card>
  );
}
