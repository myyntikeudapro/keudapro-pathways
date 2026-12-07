import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Send, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { WorkspaceAvatar, useStaffProfiles } from '@/components/admin/WorkspacePerson';
import { CHAT_MAX_LENGTH, chatTime, groupByDay, unreadCount, type ChatMessage } from '@/lib/workspaceChat';

/** Henkilöstön yhteinen keskustelu: avautuu työtilan oikeaan reunaan jokaisella sivulla. */
export function WorkspaceChat() {
  const { user, isEditor } = useAuth(); const client = useQueryClient(); const profiles = useStaffProfiles();
  const [open, setOpen] = useState(false); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const enabled = !!user && isEditor;
  const key = useMemo(() => ['ws_chat', user?.id], [user?.id]);
  const { data: messages = [], isLoading, isError } = useQuery({ queryKey: key, enabled, queryFn: async () => {
    const { data, error: e } = await supabase.from('ws_chat_messages').select('id, author_id, body, created_at').order('created_at', { ascending: false }).limit(100);
    if (e) throw e;
    return (data ?? []) as ChatMessage[];
  } });

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase.channel(`ws-chat-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ws_chat_messages' }, () => { client.invalidateQueries({ queryKey: key }); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [enabled, client, key]);

  const readAt = user ? profiles[user.id]?.chat_read_at : null;
  const unread = unreadCount(messages, readAt, user?.id);
  const newest = messages[0]?.created_at;

  // Avoin paneeli kuittaa viestit luetuiksi ja pysyy uusimmassa viestissä.
  useEffect(() => {
    if (!open || !user || !newest) return;
    end.current?.scrollIntoView({ block: 'end' });
    if (readAt && Date.parse(readAt) >= Date.parse(newest)) return;
    supabase.from('staff_profiles').upsert({ user_id: user.id, chat_read_at: newest }, { onConflict: 'user_id' })
      .then(({ error: e }) => { if (!e) client.invalidateQueries({ queryKey: ['staff_profiles'] }); });
  }, [open, user, newest, readAt, client]);

  if (!enabled) return null;
  const groups = groupByDay(messages);
  const send = async () => {
    const body = text.trim(); if (!body || busy) return;
    setBusy(true);
    const { error: e } = await supabase.from('ws_chat_messages').insert({ author_id: user.id, body });
    setBusy(false);
    if (e) { setError('Viestin lähetys ei onnistunut. Yritä uudelleen.'); return; }
    setError(''); setText(''); await client.invalidateQueries({ queryKey: key });
  };
  const remove = async (id: string) => {
    if (!window.confirm('Poistetaanko viesti kaikilta?')) return;
    const { error: e } = await supabase.from('ws_chat_messages').delete().eq('id', id);
    if (e) { setError('Viestin poisto ei onnistunut.'); return; }
    setError(''); await client.invalidateQueries({ queryKey: key });
  };
  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild><Button className="fixed bottom-4 right-4 z-30 h-12 gap-2 rounded-full px-4 shadow-lg" aria-label={unread ? `Keskustelu, ${unread} lukematonta viestiä` : 'Keskustelu'}>
      <MessageCircle className="h-5 w-5" aria-hidden /><span className="hidden sm:inline">Keskustelu</span>
      {unread > 0 && <span className="rounded-full bg-destructive px-1.5 text-xs font-bold leading-5 text-destructive-foreground">{unread > 99 ? '99+' : unread}</span>}
    </Button></SheetTrigger>
    <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
      <SheetHeader className="border-b p-4 text-left"><SheetTitle>Työtilan keskustelu</SheetTitle><SheetDescription>Yhteinen keskustelu, jonka näkevät kaikki henkilöstön käyttäjät.</SheetDescription></SheetHeader>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {isLoading && <p className="text-sm text-muted-foreground">Ladataan viestejä…</p>}
        {isError && <p role="alert" className="text-sm text-destructive">Viestejä ei voitu ladata.</p>}
        {!isLoading && !isError && messages.length === 0 && <p className="text-sm text-muted-foreground">Ei vielä viestejä. Kirjoita ensimmäinen viesti alle.</p>}
        {groups.map(g => <div key={g.key} className="space-y-3">
          <p className="text-center text-xs font-semibold text-muted-foreground">{g.label}</p>
          <ul className="space-y-3">{g.items.map(m => { const own = m.author_id === user.id; const name = profiles[m.author_id]?.display_name || (own ? user.email : 'Työtilan käyttäjä');
            return <li key={m.id} className="group flex items-start gap-2">
              <WorkspaceAvatar person={{ id: m.author_id, name }} size="xs" />
              <div className="min-w-0 flex-1"><p className="text-xs"><span className="font-semibold">{name}</span> <span className="text-muted-foreground">{chatTime(m.created_at)}</span></p>
                <p className={`mt-0.5 whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${own ? 'bg-primary/10' : 'bg-muted'}`}>{m.body}</p></div>
              {own && <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground" aria-label="Poista viesti" onClick={() => remove(m.id)}><Trash2 className="h-4 w-4" /></Button>}
            </li>; })}</ul>
        </div>)}
        <div ref={end} />
      </div>
      <form className="space-y-2 border-t p-4" onSubmit={e => { e.preventDefault(); send(); }}>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex items-end gap-2">
          <Textarea aria-label="Kirjoita viesti" rows={2} maxLength={CHAT_MAX_LENGTH} value={text} placeholder="Kirjoita viesti…" className="min-h-0 resize-none" onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={busy || !text.trim()} aria-label="Lähetä viesti"><Send className="h-4 w-4" /></Button>
        </div>
        <p className="text-xs text-muted-foreground">Enter lähettää, Shift + Enter tekee rivinvaihdon.</p>
      </form>
    </SheetContent>
  </Sheet>;
}
