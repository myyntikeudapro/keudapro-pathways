import { describe, expect, it } from 'vitest';
import { registeredTrainerOptions } from './registeredTrainers';

describe('rekisterikouluttajan valinta', () => {
  it('valitsee Juha Ylisen ilman kirjautumistunnusta rekisterin tunnisteella', () => {
    expect(registeredTrainerOptions([{ id: 'juha-registry', user_id: null, name: 'Juha Ylinen', status: 'aktiivinen' }], [])).toEqual([{ id: 'juha-registry', label: 'Juha Ylinen' }]);
  });
  it('säilyttää tunnuksellisen kouluttajan käyttäjätunnisteen ilman kaksoisriviä', () => {
    expect(registeredTrainerOptions([{ id: 'registry', user_id: 'user', name: 'Kouluttaja', status: 'aktiivinen' }], [{ id: 'user', email: 'trainer@example.test' }])).toEqual([{ id: 'user', label: 'Kouluttaja' }]);
  });
  it('ei tarjoa passiivista rekisterikouluttajaa', () => {
    expect(registeredTrainerOptions([{ id: 'inactive', user_id: null, name: 'Ei käytössä', status: 'passiivinen' }], [])).toEqual([]);
  });
});
it('ei palauta passiivista tunnuksellista kouluttajaa tiimihakemistosta', () => {
 expect(registeredTrainerOptions([{ id: 'registry', user_id: 'user', name: 'Passiivinen', status: 'passiivinen' }], [{ id: 'user', email: 'trainer@example.test' }])).toEqual([]);
});
