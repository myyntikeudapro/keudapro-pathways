import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { contentType, storagePath, type FileGroup } from './customerFiles';

export const FILES_BUCKET = 'crm-files';
export type CustomerFile = Tables<'crm_files'>;
/** Imported offer PDFs: shown with the customer's files but owned by the offer import, so read-only here. */
export type SourceFile = { id: string; lead_id: string; original_name: string | null; storage_path: string; file_size: number | null; created_at: string };
export type FileRead = { organizationId: string | null; leadIds: string[]; deliveryIds: string[] };

export async function fetchFiles(r: FileRead): Promise<{ files: CustomerFile[]; sources: SourceFile[] }> {
  const or = [r.organizationId && `organization_id.eq.${r.organizationId}`, r.leadIds.length && `lead_id.in.(${r.leadIds.join(',')})`, r.deliveryIds.length && `delivery_id.in.(${r.deliveryIds.join(',')})`].filter(Boolean).join(',');
  if (!or) return { files: [], sources: [] };
  const [files, sources] = await Promise.all([
    supabase.from('crm_files').select('*').or(or).order('created_at', { ascending: false }).limit(1000),
    r.leadIds.length ? supabase.from('crm_source_documents').select('id,lead_id,original_name,storage_path,file_size,created_at').in('lead_id', r.leadIds).not('storage_path', 'is', null).order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (files.error) throw files.error;
  if (sources.error) throw sources.error;
  return { files: files.data ?? [], sources: (sources.data ?? []) as SourceFile[] };
}

export async function addFile(file: File, target: { category: FileGroup; organizationId: string | null; leadId: string | null; deliveryId: string | null }): Promise<void> {
  const id = crypto.randomUUID();
  const path = storagePath(id, file.name);
  const up = await supabase.storage.from(FILES_BUCKET).upload(path, file, { contentType: contentType(file.name) ?? undefined, upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.rpc('crm_file_add', { p_id: id, p_path: path, p_name: file.name.slice(0, 200), p_category: target.category, p_organization: target.organizationId as string, p_lead: target.leadId as string, p_delivery: target.deliveryId as string });
  if (error) { await supabase.storage.from(FILES_BUCKET).remove([path]); throw error; }
}

export async function updateFile(id: string, v: { name: string; category: string; leadId: string | null; deliveryId: string | null }): Promise<void> {
  const { error } = await supabase.rpc('crm_file_update', { p_id: id, p_name: v.name, p_category: v.category, p_lead: v.leadId as string, p_delivery: v.deliveryId as string });
  if (error) throw error;
}

/** The list row goes first (with its history entry); the stored object can only be removed once it is unlisted. */
export async function removeFile(id: string): Promise<{ storageLeft: boolean }> {
  const { data, error } = await supabase.rpc('crm_file_remove', { p_id: id });
  if (error) throw error;
  if (!data) return { storageLeft: false };
  const rm = await supabase.storage.from(FILES_BUCKET).remove([data]);
  return { storageLeft: !!rm.error };
}

export async function downloadFile(bucket: string, path: string, name: string): Promise<void> {
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) throw error ?? new Error('download');
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
