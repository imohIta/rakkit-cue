import { Rakkit } from "./bridge"

/**
 * A training scenario, given in the `scenario` URL parameter as JSON.
 *
 * Positions are fractions of the playing surface, so the same scenario fits
 * any table size: x runs from -1 (the baulk end) to 1, y from -1 to 1.
 */
export interface Scenario {
  /** Ball positions: the cue ball first, the ball to play second, then any others. */
  balls: [number, number][]
  /**
   * pot: pot the second ball.
   * position: pot it and leave the cue ball in the zone.
   * safety: hit it first, pot nothing, and leave the cue ball in the zone.
   */
  goal: "pot" | "position" | "safety"
  /** Where the cue ball should stop: centre x, centre y, and radius as a fraction of the table's half width. */
  zone?: [number, number, number]
  /** How many tries make up the drill. */
  attempts: number
}

const MAX_BALLS = 16
const MAX_ATTEMPTS = 50

function isPoint(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((n) => typeof n === "number" && Math.abs(n) <= 1)
  )
}

/** The scenario in the address, or null when there is none or it is not well formed. */
export function scenarioFromUrl(): Scenario | null {
  const raw = Rakkit.param("scenario")
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    const balls = data?.balls
    if (
      !Array.isArray(balls) ||
      balls.length < 2 ||
      balls.length > MAX_BALLS ||
      !balls.every(isPoint)
    ) {
      return null
    }
    const goal = ["pot", "position", "safety"].includes(data.goal)
      ? data.goal
      : "pot"
    const zone =
      Array.isArray(data.zone) &&
      data.zone.length === 3 &&
      data.zone.every((n) => typeof n === "number")
        ? (data.zone as [number, number, number])
        : undefined
    if (goal !== "pot" && !zone) return null
    const attempts = Math.min(
      MAX_ATTEMPTS,
      Math.max(1, Math.floor(Number(data.attempts) || 10))
    )
    return { balls, goal, zone, attempts }
  } catch {
    return null
  }
}
