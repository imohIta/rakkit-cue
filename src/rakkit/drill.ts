import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three"
import { Aim } from "../controller/aim"
import { Controller } from "../controller/controller"
import { NineBall } from "../controller/rules/nineball"
import { Snooker } from "../controller/rules/snooker"
import { Rules } from "../controller/rules/rules"
import { Ball } from "../model/ball"
import { Outcome } from "../model/outcome"
import { R } from "../model/physics/constants"
import { Table } from "../model/table"
import { TableGeometry } from "../view/tablegeometry"
import { Rakkit } from "./bridge"
import { Scenario } from "./scenario"

type RulesClass = new (container: any) => Rules & { container: any }

/** Colours for the ball to play and for any other balls, on each kind of table. */
const COLOURS = {
  snooker: { target: 0xee0000, others: [0x010000, 0xff80b3, 0x005cb1] },
  pool: { target: "#ffd900", others: ["#0000FF", "#FF0000", "#800080"] },
}

/**
 * Turns a game's rules into a training drill on that game's table: the
 * scenario's balls are set out, the player takes a shot, it is marked as
 * made or missed, and the balls go back for the next try. Rakkit is told
 * after every try and when the drill is finished.
 */
function drillOf(Base: RulesClass, kind: "snooker" | "pool") {
  return class RakkitDrill extends Base {
    readonly scenario: Scenario
    attempt = 0
    made = 0
    layout: number[] = []
    zoneMesh: Mesh | undefined

    constructor(container: any, scenario: Scenario) {
      super(container)
      this.scenario = scenario
    }

    place(point: [number, number]): Vector3 {
      return new Vector3(
        point[0] * (TableGeometry.tableX - R),
        point[1] * (TableGeometry.tableY - R),
        0
      )
    }

    override rack(): Ball[] {
      const colours = COLOURS[kind]
      return this.scenario.balls.map((point, i) => {
        const pos = this.place(point)
        if (i === 0) return new Ball(pos, 0xffffff)
        if (i === 1)
          return new Ball(pos, colours.target, kind === "pool" ? 1 : undefined)
        const colour = colours.others[(i - 2) % colours.others.length]
        return new Ball(pos, colour, kind === "pool" ? i : undefined)
      })
    }

    override table(): Table {
      const table = new Table(this.rack())
      this.cueball = table.cueball
      this.layout = table.shortSerialise()
      return table
    }

    override hideScoreHud(): boolean {
      return true
    }

    override initialController(): Controller {
      this.showZone()
      const aim = new Aim(this.container)
      // Open on the overhead view, so the whole scenario can be seen first.
      const camera = this.container.view?.camera
      camera?.forceMode(camera.topView)
      return aim
    }

    override allowsPlaceBall(): boolean {
      return false
    }

    override isEndOfGame(_outcome: Outcome[]): boolean {
      return false
    }

    override isPartOfBreak(_outcome: Outcome[]): boolean {
      return false
    }

    override nextCandidateBall(): Ball | undefined {
      return this.container.table.balls[1]
    }

    /** A ring on the cloth where the cue ball should stop. */
    showZone(): void {
      const zone = this.scenario.zone
      const scene = this.container.view?.scene
      if (!zone || !scene || this.zoneMesh) return
      const radius = zone[2] * TableGeometry.tableY
      const ring = new Mesh(
        new RingGeometry(radius * 0.94, radius, 48),
        new MeshBasicMaterial({
          color: 0xc5f135,
          transparent: true,
          opacity: 0.85,
        })
      )
      ring.position.copy(this.place([zone[0], zone[1]]))
      ring.position.z = -R * 0.97
      scene.add(ring)
      this.zoneMesh = ring
    }

    cueBallInZone(): boolean {
      const zone = this.scenario.zone
      if (!zone || !this.cueball.onTable()) return false
      const centre = this.place([zone[0], zone[1]])
      return (
        this.cueball.pos.distanceTo(centre) <= zone[2] * TableGeometry.tableY
      )
    }

    succeeded(outcome: Outcome[]): boolean {
      const target = this.container.table.balls[1]
      const pots = Outcome.pots(outcome)
      if (pots.includes(this.cueball)) return false
      switch (this.scenario.goal) {
        case "pot":
          return pots.includes(target)
        case "position":
          return pots.includes(target) && this.cueBallInZone()
        default: {
          const first = Outcome.firstCollision(outcome)
          const hitTargetFirst =
            !!first && (first.ballA === target || first.ballB === target)
          return hitTargetFirst && pots.length === 0 && this.cueBallInZone()
        }
      }
    }

    missedBecause(outcome: Outcome[]): string {
      const pots = Outcome.pots(outcome)
      if (pots.includes(this.cueball)) return "The cue ball went in"
      if (this.scenario.goal === "safety") {
        return pots.length > 0
          ? "A ball went in"
          : "The cue ball is not in the ring"
      }
      if (!pots.includes(this.container.table.balls[1]))
        return "The ball stayed out"
      return "Potted, but the cue ball is not in the ring"
    }

    override update(outcome: Outcome[]): Controller {
      const success = this.succeeded(outcome)
      const reason = success ? "" : this.missedBecause(outcome)
      this.attempt++
      if (success) {
        this.made++
        this.container.sound?.playSuccess?.(1)
      }
      Rakkit.post({
        type: "attempt",
        attempt: this.attempt,
        success,
        made: this.made,
      })

      const total = this.scenario.attempts
      const finished = this.attempt >= total
      if (finished) {
        Rakkit.post({
          type: "drill-complete",
          attempts: total,
          made: this.made,
        })
      }
      const because = reason ? `${reason}. ` : ""
      this.container.notifyLocal(
        {
          type: "Info",
          title: success ? "Made it" : "Missed",
          subtext: finished
            ? `Drill finished: ${this.made} of ${total}`
            : `${because}${this.made} made, ${total - this.attempt} to go`,
        },
        finished ? 0 : 1800
      )
      if (finished) {
        this.attempt = 0
        this.made = 0
      }
      this.container.table.updateFromShortSerialised(this.layout)
      this.container.table.balls.forEach((ball) => ball.updateMesh?.(0))
      return new Aim(this.container)
    }
  }
}

const SnookerDrill = drillOf(Snooker as unknown as RulesClass, "snooker")
const PoolDrill = drillOf(NineBall as unknown as RulesClass, "pool")

/** The drill for a scenario, on a snooker table for snooker and a pool table otherwise. */
export function createDrill(
  ruletype: string,
  container: any,
  scenario: Scenario
): Rules {
  return ruletype === "snooker"
    ? new SnookerDrill(container, scenario)
    : new PoolDrill(container, scenario)
}
