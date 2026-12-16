export const ERRAND_FARE = 1.5,
  STOP_SECONDS = 8

export const fare = (length: number, errand = false) =>
  Math.round((6 + length * 0.045) * (errand ? ERRAND_FARE : 1))

export const par = (route: number, errand = false) => (route * 1.35) / 14 + 10 + (errand ? STOP_SECONDS : 0)
