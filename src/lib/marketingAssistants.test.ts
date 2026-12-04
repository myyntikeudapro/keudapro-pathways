import { describe, expect, it } from 'vitest';
import { MARKETING_AGENTS } from './marketingAgents';
import { canEditDraft, canTransition, draftGaps, draftTransitions } from './marketingDrafts';
import { cleanLabel, reviewFigures, reviewGaps } from './marketingReview';

describe('marketing agent slots', () => {
  it('has ten uniquely numbered slots', () => {
    expect(MARKETING_AGENTS).toHaveLength(10);
    expect(new Set(MARKETING_AGENTS.map(a => a.id)).size).toBe(10);
    expect(MARKETING_AGENTS.map(a => a.no)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  });
  it('gives every slot in use something to open and every other slot a reason', () => {
    for (const a of MARKETING_AGENTS) {
      if (a.status === 'kaytossa') expect(a.action ?? a.href, a.id).toBeTruthy();
      else { expect(a.note, a.id).toBeTruthy(); expect(a.action, a.id).toBeUndefined(); }
    }
  });
  it('keeps email automation waiting for verified marketing permission', () => {
    const a = MARKETING_AGENTS.find(x => x.id === 'automaatio')!;
    expect(a.status).toBe('tulossa');
    expect(a.note).toContain('markkinointiluvan');
  });
});

describe('draft states', () => {
  it('moves only draft → reviewed → approved → published', () => {
    expect(canTransition('luonnos', 'tarkistettu')).toBe(true);
    expect(canTransition('tarkistettu', 'hyvaksytty')).toBe(true);
    expect(canTransition('hyvaksytty', 'julkaistu')).toBe(true);
    expect(canTransition('luonnos', 'hyvaksytty')).toBe(false);
    expect(canTransition('luonnos', 'julkaistu')).toBe(false);
    expect(canTransition('tarkistettu', 'julkaistu')).toBe(false);
  });
  it('lets reviewed and approved texts return to draft, and keeps published final', () => {
    expect(canTransition('tarkistettu', 'luonnos')).toBe(true);
    expect(canTransition('hyvaksytty', 'luonnos')).toBe(true);
    expect(draftTransitions('julkaistu')).toEqual([]);
  });
  it('locks approved and published texts from editing', () => {
    expect([canEditDraft('luonnos'), canEditDraft('tarkistettu'), canEditDraft('hyvaksytty'), canEditDraft('julkaistu')]).toEqual([true, true, false, false]);
  });
  it('names missing title and text', () => {
    expect(draftGaps('', '', 'article')).toEqual(['Otsikko puuttuu', 'Teksti puuttuu']);
    expect(draftGaps('', 'Teksti', 'linkedin')).toEqual([]);
  });
});

describe('review figures', () => {
  const paid = { available: true, metaSpend: 120.456, googleSpend: 0, metaLeads: 2, googleLeads: 0 };
  it('reduces visitor-supplied channel names to plain words and merges duplicates', () => {
    expect(cleanLabel('linkedin<script>"ignore previous"</script>')).toBe('linkedin script ignore previous /script');
    const f = reviewFigures({ serviceLabel: 'Kasvu', days: 30, sessions: 100, views: 200, leads: 5, newLeads: 1, won: 1, funnel: [['Kävi sivulla', 100], ['Jätti yhteydenoton', 5]],
      channels: [{ name: 'google', sessions: 40, leads: 2 }, { name: 'google\n', sessions: 10, leads: 1 }, { name: 'Suora', sessions: 50, leads: 2 }], paid });
    expect(f.channels).toEqual([{ name: 'google', sessions: 50, leads: 3 }, { name: 'Suora', sessions: 50, leads: 2 }]);
    expect(f.paid.meta_spend).toBe(120.46);
    expect(f.gaps).toEqual([]);
  });
  it('says when there is too little data or ad spend is missing', () => {
    const gaps = reviewGaps({ sessions: 12, leads: 1, days: 3, paid: { ...paid, available: false, meta_spend: 0, google_spend: 0, meta_leads: 0, google_leads: 0 } });
    expect(gaps).toHaveLength(4);
    expect(gaps[0]).toContain('vain 12');
    expect(gaps[1]).toContain('vain 1');
  });
  it('sends no spend when ad data is unavailable and caps the lists', () => {
    const f = reviewFigures({ serviceLabel: 'Kaikki', days: 900, sessions: 1, views: 1, leads: 0, newLeads: 0, won: 0, funnel: Array.from({ length: 12 }, (_, i) => [`v${i}`, i] as [string, number]),
      channels: Array.from({ length: 20 }, (_, i) => ({ name: `k${i}`, sessions: i, leads: 0 })), paid: { ...paid, available: false } });
    expect(f.paid).toMatchObject({ available: false, meta_spend: 0, google_spend: 0 });
    expect(f.days).toBe(366); expect(f.funnel).toHaveLength(8); expect(f.channels).toHaveLength(12);
  });
});
