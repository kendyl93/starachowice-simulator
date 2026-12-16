import { describe, expect, it } from 'vitest'
import { modelByName, modelName, models } from './carModels'

describe('car model names on the wire', () => {
  it('round-trips every model', () => {
    for (const [name, model] of Object.entries(models)) {
      expect(modelName(model)).toBe(name)
      expect(modelByName(name)).toBe(model)
    }
  })
  it('knows nothing else, so a missing or odd field means the default sedan', () => {
    for (const odd of [undefined, null, 7, {}, '', 'tank', 'constructor', '__proto__', 'toString'])
      expect(modelByName(odd)).toBeUndefined()
  })
})
