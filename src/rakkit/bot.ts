import { AimEvent } from "../events/aimevent"
import { GameEvent } from "../events/gameevent"
import { Ball } from "../model/ball"
import { R } from "../model/physics/constants"
import { AimCalculator } from "../network/bot/aimcalculator"
import { BotShotContext, BotStrategy } from "../network/bot/botstrategy"
import { zero } from "../utils/three-utils"
import { Rakkit } from "./bridge"

/**
 * How well the computer plays at each level: how far its aim strays (in
 * radians, spread evenly either side of the true line) and how hard it hits.
 */
const LEVELS = {
  beginner: { noise: 0.05, power: 70 * R },
  club: { noise: 0.02, power: 85 * R },
  pro: { noise: 0.005, power: 95 * R },
} as const

export type BotLevel = keyof typeof LEVELS

export function botLevelFromUrl(): BotLevel | null {
  const level = Rakkit.param("level")
  return level && level in LEVELS ? (level as BotLevel) : null
}

/**
 * The computer opponent on Rakkit. It plays the ball that gives it the
 * straightest pot it can find, and its level decides how true its aim is.
 */
export class RakkitBot implements BotStrategy {
  readonly name: string
  private readonly level: (typeof LEVELS)[BotLevel]

  constructor(level: BotLevel) {
    this.level = LEVELS[level]
    this.name = `Computer (${level})`
  }

  aim(context: BotShotContext, calculator: AimCalculator): GameEvent[] {
    const target = this.easiest(context, calculator)
    const aimPoint = target
      ? calculator.getAimPoint(context.cueBall.pos, target.pos)
      : null
    const hit = calculator.generateShot(
      context.table,
      this.level.noise,
      this.level.power,
      aimPoint ?? target?.pos ?? zero,
      zero.clone()
    )
    return [AimEvent.fromJson(hit.tablejson.aim), hit]
  }

  /** The ball whose pot needs the least cut, nearer balls winning a tie. */
  private easiest(
    context: BotShotContext,
    calculator: AimCalculator
  ): Ball | undefined {
    let best: Ball | undefined
    let bestScore = Infinity
    for (const ball of context.validTargetBalls) {
      const pocket = calculator.findBestPocket(
        context.cueBall.pos,
        ball.pos,
        calculator.pockets
      )
      const toBall = ball.pos.clone().sub(context.cueBall.pos)
      const toPocket = pocket.clone().sub(ball.pos)
      const cut = toBall.angleTo(toPocket)
      const score = cut + (toBall.length() + toPocket.length()) / (400 * R)
      if (score < bestScore) {
        bestScore = score
        best = ball
      }
    }
    return best
  }
}
