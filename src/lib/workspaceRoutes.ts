/** Työtilan myynti-, markkinointi- ja asetussivujen osoitteet ja vanhojen linkkien ohjaus. */
export const SALES_PATH = '/admin/myynti';
export const MARKETING_PATH = '/admin/markkinointi';
export const SETTINGS_PATH = '/admin/asetukset';

export const SALES_TABS = ['leads', 'daily', 'offers', 'tasks', 'sales'] as const;
export const MARKETING_TABS = ['overview', 'kohderyhmat', 'campaigns', 'apurit'] as const;
export const SETTINGS_TABS = ['goals', 'users', 'email'] as const;
export type WorkspaceArea = 'sales' | 'marketing' | 'settings';

export const salesHref = (params: Record<string, string> = {}) => `${SALES_PATH}?${new URLSearchParams({ tab: 'leads', ...params })}`;
export const leadCardHref = (leadId: string, extra: Record<string, string> = {}) => salesHref({ asiakas: leadId, ...extra });

/** Vanhat /admin/markkinointi?tab=… -linkit (ilmoitukset, kirjanmerkit) ohjataan uudelle paikalle; muut parametrit säilyvät. */
export function legacyMarketingRedirect(search: string): string | null {
  const p = new URLSearchParams(search);
  const tab = p.get('tab');
  if (!tab) return null;
  if ((SALES_TABS as readonly string[]).includes(tab)) return `${SALES_PATH}?${p}`;
  if (tab === 'goals') { p.set('tab', 'sales'); return `${SALES_PATH}?${p}`; }
  if (tab === 'users') return `${SETTINGS_PATH}?${p}`;
  return null;
}
