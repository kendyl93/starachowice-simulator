import { describe, expect, it } from 'vitest'
import { beatLink, challengeBanner, parseBeat, withoutBeat } from './kursBeat'

describe('parseBeat', () => {
  it('reads a run id from the address', () => {
    expect(parseBeat('?beat=abc123def456')).toEqual({ kind: 'id', id: 'abc123def456' })
    expect(parseBeat('?tune&beat=abc123def456&x=1')).toEqual({ kind: 'id', id: 'abc123def456' })
    expect(parseBeat('?beat=ABC123DEF456')).toEqual({ kind: 'id', id: 'abc123def456' })
    expect(parseBeat('?beat=%20abc123def456%20')).toEqual({ kind: 'id', id: 'abc123def456' })
  })
  it('knows there is no challenge', () => {
    expect(parseBeat('')).toEqual({ kind: 'none' })
    expect(parseBeat('?tune')).toEqual({ kind: 'none' })
  })
  it('does not trust anything that is not an id', () => {
    for (const q of [
      '?beat=',
      '?beat=short',
      '?beat=abc123def456abc123def456abc123def456',
      '?beat=../admin/counts',
      '?beat=abc123%2Fdef456',
      '?beat=<script>',
      '?beat=abc123def4-6',
    ])
      expect(parseBeat(q)).toEqual({ kind: 'bad' })
  })
})

describe('beatLink', () => {
  it('uses the deploy base, not a fixed path', () => {
    expect(beatLink('https://x.github.io/v3/?tune#a', '/v3/', 'abc123def456')).toBe(
      'https://x.github.io/v3/?beat=abc123def456',
    )
    expect(
      beatLink('https://x.github.io/starachowice-simulator/', '/starachowice-simulator/', 'abc123def456'),
    ).toBe('https://x.github.io/starachowice-simulator/?beat=abc123def456')
    expect(beatLink('http://localhost:5173/v3/?beat=old', '/v3/', 'new12345678')).toBe(
      'http://localhost:5173/v3/?beat=new12345678',
    )
    expect(beatLink('https://x.github.io/v3/', './', 'abc123def456')).toBe(
      'https://x.github.io/v3/?beat=abc123def456',
    )
  })
})

describe('withoutBeat', () => {
  it('drops the challenge and keeps the rest', () => {
    expect(withoutBeat('https://x.github.io/v3/?beat=abc123def456')).toBe('/v3/')
    expect(withoutBeat('https://x.github.io/v3/?tune&beat=abc123def456#a')).toBe('/v3/?tune=#a')
  })
})

describe('challengeBanner', () => {
  it('puts a plain first name in the accusative', () => {
    expect(challengeBanner('Kasia', '1:12,4')).toBe('Pobij Kasię: 1:12,4')
    expect(challengeBanner('Ola', '0:59,0')).toBe('Pobij Olę: 0:59,0')
    expect(challengeBanner('Zosia', '1:00,0')).toBe('Pobij Zosię: 1:00,0')
  })
  it('names anything else as it is, because it cannot be declined by rule', () => {
    expect(challengeBanner('Tomek', '1:12,4')).toBe('Pobij gracza Tomek: 1:12,4')
    expect(challengeBanner('xX_Taxa_Xx', '1:12,4')).toBe('Pobij gracza xX_Taxa_Xx: 1:12,4')
    expect(challengeBanner('TAXA', '1:12,4')).toBe('Pobij gracza TAXA: 1:12,4')
    expect(challengeBanner('kasia', '1:12,4')).toBe('Pobij gracza kasia: 1:12,4')
    expect(challengeBanner('A', '1:12,4')).toBe('Pobij gracza A: 1:12,4')
    expect(challengeBanner('<b>Hej</b>', '1:12,4')).toBe('Pobij gracza <b>Hej</b>: 1:12,4')
  })
})
