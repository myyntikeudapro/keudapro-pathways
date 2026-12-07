import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRound, Camera, RotateCcw, Check, LogOut, ChevronsUpDown, Globe } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AVATAR_STYLES, avatarSource, type AvatarStyle, type WorkspacePersonData } from '@/lib/workspaceAvatar';

type StaffProfile = { user_id: string; display_name: string | null; avatar: string | null; avatar_style: string | null; chat_read_at: string | null };
const empty: Record<string, StaffProfile> = {};
/** Työtilan käyttäjien yhteiset profiilit (nimi ja kuva); sama haku jaetaan kaikille avatareille. */
export function useStaffProfiles() {
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: ['staff_profiles', user?.id], enabled: !!user, staleTime: 5 * 60_000, queryFn: async () => {
    const { data: rows, error } = await supabase.from('staff_profiles').select('user_id, display_name, avatar, avatar_style, chat_read_at');
    if (error) throw error;
    return Object.fromEntries((rows ?? []).map(r => [r.user_id, r])) as Record<string, StaffProfile>;
  } });
  return data ?? empty;
}
export function AvatarPortrait({ style }: { style: AvatarStyle }) {
  return <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
    <path d="M10 64c1-16 10-23 22-23s21 7 22 23" fill="currentColor" />
    <path d="M26 38h12v12c-3 4-9 4-12 0z" className="fill-ws-avatar-skin" />
    <ellipse cx="32" cy="27" rx="14" ry="17" className="fill-ws-avatar-skin" />
    <path d={style === 'crop' ? 'M18 23c-2-17 27-22 29 0L40 17l-9 2-9-2z' : style === 'wave' ? 'M17 29C7 4 47 0 48 22l-6-6c-4 8-14 6-20 5z' : 'M17 28C9 6 49 0 48 27l-7-9c-7 5-16 2-21 1z'} className="fill-ws-avatar-ink" />
    <circle cx="27" cy="28" r="1.4" className="fill-ws-avatar-ink" /><circle cx="38" cy="28" r="1.4" className="fill-ws-avatar-ink" />
    <path d="M28 36q4 3 8 0" fill="none" className="stroke-ws-avatar-ink" strokeWidth="1.5" strokeLinecap="round" />
    {style === 'glasses' && <g fill="none" className="stroke-ws-avatar-ink" strokeWidth="1.6"><rect x="21" y="24" width="11" height="8" rx="3" /><rect x="34" y="24" width="11" height="8" rx="3" /><path d="M32 27h2" /></g>}
  </svg>;
}
export function WorkspaceAvatar({ person = {}, size = 'sm' }: { person?: WorkspacePersonData; size?: 'xs' | 'sm' | 'lg' }) {
  const { user } = useAuth(); const profiles = useStaffProfiles();
  const own = person.id === user?.id; const profile = person.id ? profiles[person.id] : undefined;
  const style = (profile?.avatar_style ?? undefined) as AvatarStyle | undefined;
  const data = { ...person, name: person.name || profile?.display_name, avatar_url: person.avatar_url || (own ? user?.user_metadata?.avatar_url : null) };
  const source = avatarSource(data, { photo: profile?.avatar ?? undefined, style });
  const [failed, setFailed] = useState<string | null>(null);
  const fallback = avatarSource({ ...data, avatar_url: null }, { style });
  const resolved = source.kind === 'photo' && failed === source.value ? fallback : source;
  const dimensions = { xs: 'h-7 w-7 text-[10px]', sm: 'h-9 w-9 text-xs', lg: 'h-16 w-16 text-xl' };
  return <span data-workspace-avatar={resolved.kind} className={`ws-avatar ${dimensions[size]}`} aria-hidden="true">
    {resolved.kind === 'photo' ? <img src={resolved.value} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(resolved.value)} /> : resolved.kind === 'illustration' ? <AvatarPortrait style={resolved.value} /> : resolved.value ? <span>{resolved.value}</span> : <UserRound className="h-1/2 w-1/2" />}
  </span>;
}
export function WorkspacePerson({ person, name, role, size = 'sm' }: { person?: WorkspacePersonData; name?: string | null; role?: string; size?: 'xs' | 'sm' | 'lg' }) {
  const profiles = useStaffProfiles();
  const display = name || (person?.id ? profiles[person.id]?.display_name : null) || person?.name || person?.email || 'Ei nimetty';
  return <span className="inline-flex max-w-full items-center gap-2 align-middle text-left"><WorkspaceAvatar person={{ ...person, name: person?.name || name }} size={size} /><span className="min-w-0"><span className="block break-words font-semibold leading-snug">{display}</span>{role && <span className="block text-xs font-normal text-muted-foreground">{role}</span>}</span></span>;
}
/** Käyttäjävalikko työtilan valikon alareunassa: oma profiili, profiilikuva ja uloskirjautuminen. */
export function WorkspaceUserMenu() {
  const { user, isAdmin, isEditor, signOut } = useAuth(); const profiles = useStaffProfiles(); const client = useQueryClient();
  const [error, setError] = useState(''); const [name, setName] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (!user) return null;
  const mine = profiles[user.id];
  const displayName = mine?.display_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email;
  const role = isAdmin ? 'Pääkäyttäjä' : isEditor ? 'Henkilöstö' : 'Kouluttaja';
  const save = async (patch: Partial<Omit<StaffProfile, 'user_id'>>) => {
    setBusy(true);
    const { error: e } = await supabase.from('staff_profiles').upsert({ user_id: user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    setBusy(false);
    if (e) { setError('Tallennus ei onnistunut. Yritä uudelleen.'); return false; }
    setError(''); await client.invalidateQueries({ queryKey: ['staff_profiles'] }); return true;
  };
  const upload = async (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Valitse JPG-, PNG- tai WebP-kuva, enintään 5 Mt.'); return; }
    try {
      const bitmap = await createImageBitmap(file); const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 200;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('canvas'); const side = Math.min(bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 200, 200); bitmap.close();
      await save({ avatar: canvas.toDataURL('image/jpeg', 0.85) });
    } catch { setError('Kuvaa ei voitu avata. Valitse toinen kuva.'); }
  };
  const saveName = async () => { const value = (name ?? '').trim().slice(0, 80); if (await save({ display_name: value || null })) setName(null); };
  return <div className="ws-nav-user"><Popover onOpenChange={() => { setName(null); setError(''); }}>
    <PopoverTrigger asChild><Button variant="ghost" className="h-auto justify-start gap-2 px-2 py-1.5 text-left" aria-label={`Oma tili: ${displayName}`}>
      <WorkspaceAvatar person={{ id: user.id, email: user.email, name: displayName }} />
      <span className="ws-nav-user-text min-w-0 flex-1"><span className="block truncate text-sm font-semibold leading-snug">{displayName}</span><span className="block truncate text-xs font-normal text-muted-foreground">{role}</span></span>
      <ChevronsUpDown className="ws-nav-user-text h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </Button></PopoverTrigger>
    <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] space-y-4" align="start" side="top">
      <div className="flex items-center gap-3"><WorkspaceAvatar person={{ id: user.id, email: user.email, name: displayName }} size="lg" /><div className="min-w-0"><p className="truncate font-bold">{displayName}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p><p className="text-xs text-muted-foreground">{role}</p></div></div>
      <div className="space-y-1"><label htmlFor="ws-user-name" className="text-xs font-semibold">Näyttönimi</label><div className="flex gap-2"><Input id="ws-user-name" maxLength={80} value={name ?? mine?.display_name ?? ''} onChange={e => setName(e.target.value)} placeholder="Etunimi Sukunimi" /><Button size="sm" variant="outline" className="h-10" disabled={busy || name === null} onClick={saveName}>Tallenna</Button></div></div>
      <div className="space-y-2"><p className="text-xs font-semibold">Profiilikuva</p><p className="text-xs text-muted-foreground">Kuva näkyy työtilan muille käyttäjille.</p>
        <label className="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm font-semibold"><Camera className="h-4 w-4" />Valitse oma kuva<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <div className="grid grid-cols-4 gap-2">{AVATAR_STYLES.map((style, i) => { const on = mine?.avatar_style === style && !mine?.avatar; return <Button key={style} variant="outline" className="relative h-16 w-full p-1" aria-label={`Piirretty hahmo ${i + 1}`} aria-pressed={on} disabled={busy} onClick={() => save({ avatar: null, avatar_style: style })}><span className="ws-avatar h-12 w-12"><AvatarPortrait style={style} /></span>{on && <Check className="absolute right-0 top-0 h-4 w-4 text-primary" />}</Button>; })}</div>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => save({ avatar: null, avatar_style: null })}><RotateCcw className="mr-2 h-4 w-4" />Käytä nimikirjaimia</Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-col gap-1 border-t pt-3">
        <Button asChild variant="ghost" size="sm" className="justify-start"><Link to="/"><Globe className="mr-2 h-4 w-4" />Siirry verkkosivustolle</Link></Button>
        <Button variant="ghost" size="sm" className="justify-start" onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Kirjaudu ulos</Button>
      </div>
    </PopoverContent></Popover></div>;
}
