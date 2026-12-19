import phrases from '../../content/lexicon/phrases/A0.json' with {type: 'json'};
import type {WordRecallItem} from './types.ts';

// В карточке нет предыдущей реплики диалога. Сохраняем смысл всей фразы
// и ограничения из note, даже если в уроке достаточно короткого ответа.
const alternatives: Record<string, string[]> = {
  'phrase.A0.09.04': ['Salut!'],
  'phrase.A0.10.01': ['Scuzați!', 'Mă scuzați!'],
  'phrase.A0.10.02': ['Eu nu înțeleg.'],
  'phrase.A0.10.03': ['Puteți repeta?', 'Dumneavoastră puteți repeta?', 'Dumneavoastră puteți să repetați?'],
  'phrase.A0.10.04': ['Vă rog, vorbiți mai rar.', 'Vă rog să vorbiți mai rar.'],
  'phrase.A0.10.05': [
    'Eu nu vorbesc bine românește.', 'Nu vorbesc bine româna.', 'Nu vorbesc bine limba română.',
    'Nu vorbesc românește bine.', 'Nu vorbesc bine în română.',
  ],
  'phrase.A0.10.06': ['Eu învăț română.', 'Învăț limba română.', 'Eu învăț limba română.', 'Învăț româna.'],
  'phrase.A0.10.07': [
    'Vorbiți engleza?', 'Vorbiți englezește?', 'Vorbiți limba engleză?',
    'Dumneavoastră vorbiți engleză?', 'Dumneavoastră vorbiți engleza?',
  ],
  'phrase.A0.10.08': [
    'Vorbiți rusa?', 'Vorbiți rusește?', 'Vorbiți limba rusă?',
    'Dumneavoastră vorbiți rusă?', 'Dumneavoastră vorbiți rusa?',
  ],
  'phrase.A0.10.09': ['Ce înseamnă “pungă”?'],
  'phrase.A0.10.10': ['Eu nu știu.'],

  'phrase.A0.11.01': ['Aveți un card de fidelitate?', 'Dumneavoastră aveți card de fidelitate?'],
  'phrase.A0.11.02': ['N-am.', 'Eu nu am.', 'Eu n-am.'],
  'phrase.A0.11.03': ['Dumneavoastră doriți o pungă?'],
  'phrase.A0.11.04': ['Da, o pungă, vă rog.'],
  'phrase.A0.11.05': ['Nu, vă mulțumesc.'],
  'phrase.A0.11.06': ['Eu plătesc cu cardul.', 'Achit cu cardul.'],
  'phrase.A0.11.07': ['Eu plătesc în numerar.', 'Plătesc numerar.', 'Achit în numerar.', 'Achit numerar.'],
  'phrase.A0.11.08': ['Doriți bon?', 'Dumneavoastră doriți bonul?'],
  'phrase.A0.11.09': ['Să aveți o zi bună!'],
  'phrase.A0.11.10': ['Vă mulțumesc, la fel!', 'Mulțumesc, și dumneavoastră!', 'Mulțumesc, la fel și dumneavoastră!'],

  'phrase.A0.12.01': ['Cât e?', 'Cât este?'],
  'phrase.A0.12.02': ['Cât face în total?', 'Cât e în total?', 'Cât am de plată?'],
  'phrase.A0.12.03': ['1 leu.'],
  'phrase.A0.12.04': ['2 lei.'],
  // grade убирает запятые и точки, поэтому «2,50 lei» совпало бы с «250 lei».
  'phrase.A0.12.05': [
    'Doi lei și cincizeci.', 'Doi lei și cincizeci de bani.', 'Doi lei cincizeci de bani.',
    '2 lei 50.', '2 lei și 50 de bani.', '2 lei 50 de bani.',
  ],
  'phrase.A0.12.06': ['Costă 10 lei.'],
  'phrase.A0.12.07': ['11 lei.'],
  'phrase.A0.12.08': ['12 lei.'],
  'phrase.A0.12.09': ['20 de lei.'],
  'phrase.A0.12.10': ['Vă rog, două pungi.', '2 pungi, vă rog.', 'Vă rog, 2 pungi.'],

  'phrase.A0.13.01': [
    'Am pentru dumneavoastră o comandă.', 'Pentru dumneavoastră am o comandă.',
    'Eu am o comandă pentru dumneavoastră.', 'Am o comandă pentru dvs.', 'Am pentru dvs. o comandă.',
  ],
  'phrase.A0.13.02': ['Eu sunt jos, la interfon.', 'Sunt la interfon, jos.'],
  'phrase.A0.13.03': ['La care apartament?', 'La ce număr de apartament?'],
  'phrase.A0.13.04': [
    'Apartamentul zece, la etajul doi.', 'La apartamentul zece, etajul doi.',
    'La apartamentul zece, la etajul doi.', 'Apartamentul zece, etajul al doilea.',
    'Apartamentul 10, etajul 2.', 'Apartamentul 10, la etajul 2.',
    'La apartamentul 10, etajul 2.', 'La apartamentul 10, la etajul 2.',
    'Apartamentul 10, etajul doi.', 'Apartamentul zece, etajul 2.',
    'Apartamentul numărul zece, etajul doi.', 'Apartamentul numărul 10, etajul 2.',
    'Apartamentul nr. 10, etajul 2.', 'Apartamentul 10, etajul al doilea.',
  ],
  'phrase.A0.13.05': ['Eu vă deschid.'],
  'phrase.A0.13.06': ['Acum cobor.', 'Eu cobor acum.'],
  'phrase.A0.13.07': ['Vă rog, lăsați coletul la ușă.', 'Vă rog să lăsați coletul la ușă.'],
  'phrase.A0.13.08': ['Deja am plătit.', 'Eu am plătit deja.', 'Am achitat deja.'],

  'phrase.A0.14.01': [
    'Mă numesc Ana.', 'Eu mă numesc Ana.', 'Sunt Ana.', 'Eu sunt Ana.', 'Pe mine mă cheamă Ana.',
    'Numele meu e Ana.', 'Numele meu este Ana.',
  ],
  'phrase.A0.14.02': [
    'Cum vă cheamă?', 'Dumneavoastră cum vă numiți?', 'Cum vă numiți dumneavoastră?',
    'Pe dumneavoastră cum vă cheamă?', 'Cum vă cheamă pe dumneavoastră?',
  ],
  'phrase.A0.14.03': ['Cum te numești?', 'Tu cum te numești?', 'Pe tine cum te cheamă?'],
  'phrase.A0.14.05': ['Eu sunt vecinul nou.', 'Sunt noul vecin.', 'Eu sunt noul vecin.'],
  'phrase.A0.14.06': ['Eu sunt vecina nouă.', 'Sunt noua vecină.', 'Eu sunt noua vecină.'],
  'phrase.A0.14.07': [
    'Eu locuiesc la etajul cinci.', 'Stau la etajul cinci.', 'Eu stau la etajul cinci.',
    'Locuiesc la etajul 5.', 'Eu locuiesc la etajul 5.', 'Stau la etajul 5.', 'Eu stau la etajul 5.',
    'Locuiesc la cinci.', 'Eu locuiesc la cinci.', 'Stau la cinci.', 'Eu stau la cinci.',
    'Locuiesc la etajul al cincilea.', 'Stau la etajul al cincilea.',
    'Locuiesc la al cincilea etaj.', 'Stau la al cincilea etaj.',
  ],
  'phrase.A0.14.08': ['Dumneavoastră ce mai faceți?', 'Ce mai faceți dumneavoastră?'],
  'phrase.A0.14.09': [
    'Bine, mulțumesc. Dar dumneavoastră?', 'Bine, mulțumesc. Și dumneavoastră?',
    'Bine, vă mulțumesc. Dumneavoastră?', 'Bine, vă mulțumesc. Dar dumneavoastră?',
    'Bine, vă mulțumesc. Și dumneavoastră?', 'Bine, mulțumesc. Dumneavoastră ce mai faceți?',
    'Bine, mulțumesc. Dvs.?', 'Bine, mulțumesc. Dar dvs.?', 'Bine, mulțumesc. Și dvs.?',
  ],
  'phrase.A0.14.10': ['Să aveți o seară bună!'],

  'phrase.A0.15.01': ['Unde este stația de autobuz?', 'Unde se află stația de autobuz?'],
  'phrase.A0.15.02': ['Unde este metroul?', 'Unde se află metroul?'],
  'phrase.A0.15.03': ['Merge autobuzul ăsta la gară?', 'Autobuzul ăsta merge până la gară?'],
  'phrase.A0.15.04': ['La ce stație să cobor?', 'La ce stație trebuie să cobor?', 'La care stație cobor?'],
  'phrase.A0.15.05': ['Vă rog să opriți aici.', 'Vă rog, opriți aici.', 'Opriți aici, vă rog frumos.'],
  'phrase.A0.15.06': ['Mă puteți lăsa la intrare?', 'Puteți să mă lăsați la intrare?'],
  'phrase.A0.15.07': [
    'Cât timp durează?', 'Cât durează drumul?', 'Cât durează călătoria?',
    'Cât timp durează drumul?', 'Cât timp durează călătoria?',
  ],
  'phrase.A0.15.08': ['Este aglomerat.', 'E aglomerat pe drum.', 'Este aglomerat pe drum.'],
  'phrase.A0.15.09': ['Întârzii 10 minute.', 'O să întârzii zece minute.', 'O să întârzii 10 minute.'],

  'phrase.A0.16.01': ['Vă rog, o cafea.', 'Aș dori o cafea, vă rog.', 'O cafea, vă rog frumos.'],
  'phrase.A0.16.02': ['Vă rog, un ceai.', 'Aș dori un ceai, vă rog.', 'Un ceai, vă rog frumos.'],
  'phrase.A0.16.03': ['Vă rog, o apă plată.', 'Aș dori o apă plată, vă rog.', 'Apă plată, vă rog.'],
  'phrase.A0.16.04': ['Vă rog, o apă cu gaz.', 'Aș dori o apă cu gaz, vă rog.', 'Apă cu gaz, vă rog.', 'O apă carbogazoasă, vă rog.'],
  'phrase.A0.16.05': ['Aici sau la pachet?'],
  'phrase.A0.16.06': ['Vă rog, la pachet.'],
  'phrase.A0.16.07': ['Doriți și altceva?', 'Mai doriți altceva?'],
  'phrase.A0.16.08': ['Atât, vă mulțumesc.', 'Asta e tot, mulțumesc.', 'Asta este tot, mulțumesc.'],
  'phrase.A0.16.09': [
    'Pot plăti cu cardul?', 'Se poate plăti cu cardul?', 'Pot achita cu cardul?',
    'Pot să achit cu cardul?', 'Se poate achita cu cardul?', 'Se poate cu cardul?',
  ],
  'phrase.A0.16.10': ['Nota de plată, vă rog.', 'Vă rog, nota.', 'Vă rog, nota de plată.'],

  'phrase.A0.17.01': ['Cât e ora?', 'Cât este ora?', 'Cât este ceasul?', 'Ce oră e?', 'Ce oră este?'],
  'phrase.A0.17.02': [
    'E trei.', 'Este trei.', 'Este ora trei.', 'Acum e ora trei.', 'Acum este ora trei.',
    'Acum e trei.', 'Acum este trei.', 'E ora 3.', 'Este ora 3.',
  ],
  'phrase.A0.17.03': [
    'Este trei și jumătate.', 'E ora trei și jumătate.', 'Este ora trei și jumătate.',
    'Acum e trei și jumătate.', 'Acum este trei și jumătate.',
    'Acum e ora trei și jumătate.', 'Acum este ora trei și jumătate.',
  ],
  'phrase.A0.17.05': ['Astăzi sau mâine?'],
  'phrase.A0.17.06': [
    'Ne vedem la zece mâine.', 'Ne întâlnim mâine la zece.', 'Ne întâlnim la zece mâine.',
    'Ne vedem mâine la ora zece.', 'Ne vedem mâine la 10.', 'Ne vedem mâine la ora 10.',
  ],
  'phrase.A0.17.07': ['Eu sunt liber sâmbătă.', 'Sâmbătă sunt liber.'],
  'phrase.A0.17.08': ['Eu sunt liberă sâmbătă.', 'Sâmbătă sunt liberă.'],

  'phrase.A0.18.04': ['Eu am nevoie de ceva pentru răceală.', 'Am nevoie de ceva contra răcelii.'],
  'phrase.A0.18.05': ['Aveți ceva fără prescripție?', 'Aveți ceva fără prescripție medicală?', 'Dumneavoastră aveți ceva fără rețetă?'],
  'phrase.A0.18.06': ['De câte ori într-o zi?'],
  'phrase.A0.18.07': ['Înainte de masă sau după masă?', 'Înainte de masă sau după?', 'Înainte sau după ce mănânc?'],
  'phrase.A0.18.08': ['Eu mă simt bine.'],
  'phrase.A0.18.09': ['Eu mă simt rău.', 'Mi-e rău.', 'Îmi este rău.', 'Nu mă simt bine.'],

  'phrase.A0.19.01': [
    'Unde plătesc întreținerea?', 'Unde pot plăti întreținerea?', 'Unde pot să plătesc întreținerea?',
    'Unde achit întreținerea?', 'Unde se achită întreținerea?', 'Unde pot achita întreținerea?',
  ],
  'phrase.A0.19.02': ['Trebuie să dau indexul contorului de apă.', 'Trebuie să dau indexul de la apă.'],
  'phrase.A0.19.03': ['Nu merge liftul.', 'Liftul nu funcționează.', 'Nu funcționează liftul.'],
  'phrase.A0.19.04': ['N-avem apă caldă.', 'Noi nu avem apă caldă.', 'Noi n-avem apă caldă.'],
  'phrase.A0.19.05': [
    'Administratorul când vine?', 'Când va veni administratorul?',
    'Administratorul când va veni?', 'Când o să vină administratorul?',
  ],
  'phrase.A0.19.06': ['Pe avizier scrie că nu merge liftul.', 'Pe avizier scrie că liftul nu funcționează.'],
  'phrase.A0.19.07': ['Eu am pierdut cheile.', 'Mi-am pierdut cheile.'],
  'phrase.A0.19.08': ['Vă mulțumesc mult pentru ajutor!', 'Vă mulțumesc frumos pentru ajutor.'],
  'phrase.A0.19.09': ['Trebuie să telefonez la administrație?', 'E nevoie să sun la administrație?'],

  'phrase.A0.20.02': ['Cu cine vorbesc eu?', 'Cu cine stau de vorbă?'],
  'phrase.A0.20.03': ['Nu prea vă aud.', 'Nu vă aud prea bine.', 'Eu nu vă aud bine.'],
  'phrase.A0.20.04': [
    'Vă sun în cinci minute.', 'Eu vă sun în cinci minute.', 'Vă sun peste cinci minute.',
    'Vă sun eu peste cinci minute.', 'Eu vă sun peste cinci minute.',
    'Vă sun eu în 5 minute.', 'Vă sun în 5 minute.', 'Eu vă sun în 5 minute.',
    'Vă sun eu peste 5 minute.', 'Vă sun peste 5 minute.', 'Eu vă sun peste 5 minute.',
    'O să vă sun în cinci minute.', 'Vă voi suna în cinci minute.',
    'O să vă sun peste cinci minute.', 'Vă voi suna peste cinci minute.',
    'Vă sun înapoi în cinci minute.', 'Vă sun înapoi peste cinci minute.',
    'Vă sun înapoi în 5 minute.', 'Vă sun înapoi peste 5 minute.',
  ],
  'phrase.A0.20.05': [
    'Puteți să-mi scrieți un mesaj?', 'Puteți să îmi scrieți un mesaj?',
    'Dumneavoastră îmi puteți scrie un mesaj?', 'Îmi puteți scrie un mesaj, vă rog?',
  ],
  'phrase.A0.20.06': ['Vă rog, pe WhatsApp.'],
  'phrase.A0.20.07': ['Eu am primit mesajul.'],
  'phrase.A0.20.08': ['Vă mulțumesc, o zi bună!', 'Mulțumesc, să aveți o zi bună!'],
};

export const phraseMap = new Map(phrases.map(card => [card.id, card]));
export const phraseRecall = new Map<string, WordRecallItem>(phrases.map(({id, ro, ru, note}) =>
  [id, {wordId: id, prompt: [ru, note].filter(Boolean).join(' · '), answers: [ro, ...(alternatives[id] ?? [])], note}]));

export function chapterPhraseIds(id: string) {
  return phrases.filter(card => card.chapters.includes(id)).map(card => card.id);
}
