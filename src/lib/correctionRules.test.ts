import { describe, expect, it } from 'vitest';
import { actualUndoBlock, blockerRemoveBlock, correctionError, liveOffers, offerDeleteBlock, offerWithdrawBlock, participantRemoval, participantRestoreBlock, salesWorkDeleteBlock } from './correctionRules';
import { offerForecast, type Offer } from './salesOperations';
import { caseNextStep } from './workspaceNextStep';

const fresh = { completion_status: 'ilmoittautunut', certificate_status: 'ei_aloitettu', seat_id: null, registration_id: null };

describe('correction rules', () => {
  it('a resolved blocker is never deleted, an open one is', () => {
    expect(blockerRemoveBlock({ resolved_at: '2026-12-01T10:00:00Z' })).toBeTruthy();
    expect(blockerRemoveBlock({ resolved_at: null })).toBeNull();
  });
  it('a recorded actual can be undone unless the training is archived or marked invoiced', () => {
    expect(actualUndoBlock({ archived_at: null }, 'ei_laskutettu')).toBeNull();
    expect(actualUndoBlock({ archived_at: null }, undefined)).toBeNull();
    expect(actualUndoBlock({ archived_at: '2026-12-01T10:00:00Z' }, 'ei_laskutettu')).toBeTruthy();
    expect(actualUndoBlock({ archived_at: null }, 'laskutettu')).toBeTruthy();
    expect(actualUndoBlock({ archived_at: null }, 'maksettu')).toBeTruthy();
    expect(correctionError('PROD_ACTUAL_INVOICED')).toBeTruthy();
  });
  it('a participant with any record is only hidden from the list', () => {
    expect(participantRemoval(fresh, false)).toBe('delete');
    expect(participantRemoval(fresh, true)).toBe('hide');
    expect(participantRemoval({ ...fresh, completion_status: 'suoritettu' }, false)).toBe('hide');
    expect(participantRemoval({ ...fresh, certificate_status: 'myönnetty' }, false)).toBe('hide');
    expect(participantRemoval({ ...fresh, registration_id: 'r' }, false)).toBe('hide');
  });
  it('a participant from a course registration is not restored by hand', () => {
    expect(participantRestoreBlock({ ...fresh, seat_id: 's' })).toBeTruthy();
    expect(participantRestoreBlock(fresh)).toBeNull();
  });
  it('only a draft offer can be deleted', () => {
    expect(offerDeleteBlock({ status: 'draft' })).toBeNull();
    for (const status of ['sent', 'accepted', 'declined', 'withdrawn']) expect(offerDeleteBlock({ status })).toBeTruthy();
  });
  it('an accepted offer can be neither deleted nor withdrawn', () => {
    expect(offerDeleteBlock({ status: 'accepted' })).toBeTruthy();
    expect(offerWithdrawBlock({ status: 'accepted' })).toBeTruthy();
    expect(offerWithdrawBlock({ status: 'draft' })).toBeNull();
    expect(offerWithdrawBlock({ status: 'sent' })).toBeNull();
  });
  it('a withdrawn offer drops out of the forecast', () => {
    const offers = [{ status: 'sent', amount: 2000, probability: 50 }, { status: 'withdrawn', amount: 900, probability: 80 }] as Offer[];
    expect(offerForecast(offers)).toEqual({ count: 1, total: 2000, weighted: 1000 });
  });
  it('a withdrawn offer does not drive the next step', () => {
    expect(liveOffers([{ id: 'a', status: 'withdrawn' }, { id: 'b', status: 'draft' }]).map(o => o.id)).toEqual(['b']);
    expect(liveOffers([{ id: 'a', status: 'withdrawn' }], 'a')).toHaveLength(1);
    expect(caseNextStep({ leadId: 'l', ownerId: 'u', offers: [{ id: 'a', status: 'withdrawn' }, { id: 'b', status: 'draft' }], orders: [] }).stage).toBe('Tarjousluonnos');
    expect(caseNextStep({ leadId: 'l', ownerId: 'u', offers: [{ id: 'a', status: 'withdrawn' }], orders: [] }).stage).toBe('Tarjous puuttuu');
  });
  it('server refusals are explained in plain language', () => {
    expect(correctionError('CRM_OFFER_ORDERED')).toContain('tilaus');
    expect(correctionError('something else')).toBeNull();
  });
  it('deletes only a hand-added sales work without offers or a programme', () => {
    expect(salesWorkDeleteBlock({ source: 'manual' }, 0)).toBeNull();
    expect(salesWorkDeleteBlock({ source: 'web' }, 0)).toContain('ei poisteta');
    expect(salesWorkDeleteBlock({ source: null }, 0)).toContain('ei poisteta');
    expect(salesWorkDeleteBlock({ source: 'manual' }, 1)).toContain('tarjous');
    expect(salesWorkDeleteBlock({ source: 'manual', company_programme_id: 'x' }, 0)).toContain('koulutusohjelma');
    expect(salesWorkDeleteBlock({ source: 'manual', mt_personal: true }, 0)).toContain('muutosturva');
    expect(correctionError('SALES_WORK_HAS_HISTORY')).toContain('historiana');
  });
});
import { CRM_SERVICES } from './crm';
describe('Severa number and service area fixes', () => {
  it('explains a Severa number that is already on another sales work', () => {
    expect(correctionError('SALES_WORK_SEVERA_TAKEN')).toBe('Severa-numero on jo toisella myyntityöllä.');
  });
  it('offers Noste as a sales service area', () => { expect(CRM_SERVICES.noste).toBe('Noste'); });
});
