import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, RotateCcw, Square } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

const MAX_SECONDS = 10 * 60;
const MAX_BYTES = 15 * 1024 * 1024;
// iOS Safari records mp4/aac; Chrome, Edge, Firefox and Android record webm/opus.
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];

export function pickRecorderMime(isSupported: (t: string) => boolean): string | null {
  return MIME_CANDIDATES.find(t => { try { return isSupported(t); } catch { return false; } }) ?? null;
}
const extFor = (mime: string) => (mime.includes('mp4') || mime.includes('aac') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

type State = 'idle' | 'recording' | 'transcribing';

/**
 * Records the seller's own dictated notes in the browser and returns the transcript.
 * Audio stays in memory only for transcription (and one retry); it is never saved.
 */
export function CallNotesRecorder({ onTranscript, disabled }: { onTranscript: (text: string) => void; disabled?: boolean }) {
  const [state, setState] = useState<State>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retryBlob, setRetryBlob] = useState<Blob | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const size = useRef(0);
  const timer = useRef<number | null>(null);
  const supported = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  const cleanup = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
  };

  const transcribe = async (blob: Blob) => {
    setState('transcribing'); setError(null);
    const form = new FormData();
    form.append('audio', blob, `sanelu.${extFor(blob.type)}`);
    const { data, error: fnError } = await supabase.functions.invoke('call-notes-transcribe', { body: form });
    if (fnError || typeof data?.text !== 'string') {
      let msg = 'Litterointi epäonnistui. Yritä uudelleen tai kirjoita muistiinpanot itse.';
      try { const body = await (fnError as { context?: Response })?.context?.json(); if (body?.error) msg = body.error; } catch { /* keep default */ }
      setError(msg); setRetryBlob(blob); setState('idle');
      return;
    }
    setRetryBlob(null); setState('idle');
    onTranscript(data.text);
  };

  const stop = () => { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); };

  const start = async () => {
    setError(null); setRetryBlob(null);
    const mime = pickRecorderMime(t => window.MediaRecorder.isTypeSupported(t));
    let media: MediaStream;
    try { media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) {
      const name = (e as DOMException)?.name;
      setError(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Mikrofonin käyttö on estetty. Salli mikrofoni selaimen asetuksista (puhelimessa: Asetukset → selain → Mikrofoni) ja yritä uudelleen.'
        : 'Mikrofonia ei löytynyt tai se on toisen sovelluksen käytössä.');
      return;
    }
    stream.current = media; chunks.current = []; size.current = 0;
    const r = mime ? new MediaRecorder(media, { mimeType: mime }) : new MediaRecorder(media);
    rec.current = r;
    r.ondataavailable = e => {
      if (!e.data?.size) return;
      chunks.current.push(e.data); size.current += e.data.size;
      if (size.current > MAX_BYTES - 256 * 1024) stop();
    };
    r.onstop = () => {
      cleanup();
      const blob = new Blob(chunks.current, { type: (r.mimeType || mime || 'audio/webm').split(';')[0] });
      chunks.current = [];
      if (!blob.size) { setState('idle'); setError('Sanelusta ei saatu ääntä. Yritä uudelleen.'); return; }
      void transcribe(blob);
    };
    r.start(1000);
    setSeconds(0); setState('recording');
    const startedAt = Date.now();
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 500);
  };

  // Locking the phone or switching apps stops the recording cleanly; what was captured is still transcribed.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); if (rec.current?.state === 'recording') { rec.current.onstop = null; rec.current.stop(); } cleanup(); };
  }, []);

  if (!supported) return <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Tämä selain ei tue sanelua. Kirjoita tai liitä muistiinpanot alla olevaan kenttään.</p>;

  return <div className="space-y-2 rounded-md border bg-muted/30 p-3">
    <div className="flex flex-wrap items-center gap-3">
      {state === 'recording'
        ? <Button type="button" variant="destructive" className="h-12 min-w-40 text-base" onClick={stop}><Square className="mr-2 h-5 w-5" />Lopeta sanelu</Button>
        : <Button type="button" className="h-12 min-w-40 text-base" disabled={disabled || state === 'transcribing'} onClick={start}><Mic className="mr-2 h-5 w-5" />Aloita sanelu</Button>}
      {state === 'recording' && <span role="timer" aria-live="off" className="flex items-center gap-2 font-mono text-base tabular-nums"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" aria-hidden />{clock(seconds)} / {clock(MAX_SECONDS)}</span>}
      {state === 'transcribing' && <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Litteroidaan…</span>}
      {retryBlob && state === 'idle' && <Button type="button" variant="outline" className="h-12" onClick={() => void transcribe(retryBlob)}><RotateCcw className="mr-2 h-4 w-4" />Yritä litterointia uudelleen</Button>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p className="text-xs text-muted-foreground">Sanele omat muistiinpanosi. Älä nauhoita asiakasta ilman hänen lupaansa. Enintään 10 minuuttia; ääntä ei tallenneta.</p>
  </div>;
}
