import { models, type Model } from './carModels'
import type { TaxiId } from './save'

// What each taxi in the Komis is: its body, how it is named in the panel and the HUD, and how it drives
// compared with the sedan. The driving numbers themselves are in `carKinds` (src/traffic.ts).
export const taxis: Record<TaxiId, { name: string; to: string; lower: string; model: Model; blurb: string }> =
  {
    sedan: {
      name: 'Sedan',
      to: 'sedana',
      lower: 'sedan',
      model: models.sedan,
      blurb: 'Zwykły, darmowy. Od niego wszyscy zaczynają.',
    },
    city: {
      name: 'Miejski',
      to: 'miejskiego',
      lower: 'miejski',
      model: models.hatch,
      blurb: 'Ciaśniejsze skręty niż sedan, ale wolniejszy.',
    },
    suv: {
      name: 'SUV',
      to: 'SUV-a',
      lower: 'SUV',
      model: models.suv,
      blurb: 'Ciężki i stabilny, trzyma się drogi.',
    },
    sports: {
      name: 'Sportowy',
      to: 'sportowego',
      lower: 'sportowy',
      model: models.coupe,
      blurb: 'Dużo szybszy od sedana, ale łatwiej wpada w poślizg.',
    },
  }
