import { EventType } from "../events/eventtype"
import { MessageRelay } from "../network/client/messagerelay"
import { Rakkit } from "./bridge"

/** Longest piece of a message sent in one go, kept well under the size a realtime server accepts. */
const PIECE = 2500
/** How often unanswered messages are sent again, in milliseconds. */
const RESEND_EVERY = 1500

/** What goes between the two games. `s` names the sender's run of the game. */
type Body =
  | { k: "hello" }
  | { k: "hi" }
  | { k: "u"; d: string }
  | { k: "r"; n: number; d: string; m: 0 | 1 }
  | { k: "a"; n: number }
  /** The sender has given up on this game. */
  | { k: "x" }
type Reliable = Extract<Body, { k: "r" }>
type Frame = Body & { s: string }

/**
 * Carries a two-player game through the Rakkit page the game runs in. The
 * page passes each message to the other player's page (see CueMatch in
 * Rakkit); the game itself opens no connection of its own.
 *
 * The page's channel does not promise delivery, so everything except live
 * aiming is numbered, acknowledged and sent again until the other side has
 * it, and is handed to the game in order. Long messages go in pieces.
 */
export class RakkitRelay implements MessageRelay {
  private readonly subscribers: Array<(message: string) => void> = []
  private readonly session = Math.random().toString(36).slice(2)
  private peerSession: string | null = null
  private resolveJoined: () => void = () => {}
  private readonly joined = new Promise<void>((resolve) => {
    this.resolveJoined = resolve
  })
  private nextOut = 1
  private unacked: Reliable[] = []
  private readonly sentAt = new Map<number, number>()
  private expected = 1
  private readonly held = new Map<number, Reliable>()
  private partial = ""
  private broken = false

  constructor() {
    globalThis.addEventListener("message", (event: MessageEvent) => {
      if (
        event.origin !== globalThis.location.origin ||
        event.data?.source !== "rakkit" ||
        event.data?.type !== "net"
      ) {
        return
      }
      this.receive(event.data.frame as Frame)
    })
    setInterval(() => this.tick(), RESEND_EVERY)
    this.send({ k: "hello" })
  }

  /** Resolves once both players' games have heard from each other. */
  bothJoined(): Promise<void> {
    return this.joined
  }

  subscribe(_channel: string, callback: (message: string) => void): void {
    this.subscribers.push(callback)
  }

  publish(_channel: string, message: string): void {
    // Live aiming is replaced by the next aim within moments, so a lost one
    // does not matter. Everything else must arrive. (A hit carries an aim
    // inside it, so the message's own type is what is looked at.)
    if (RakkitRelay.typeOf(message) === EventType.AIM) {
      this.send({ k: "u", d: message })
      return
    }
    for (let at = 0; at < message.length || at === 0; at += PIECE) {
      const frame = {
        k: "r" as const,
        n: this.nextOut++,
        d: message.slice(at, at + PIECE),
        m: at + PIECE < message.length ? (1 as const) : (0 as const),
      }
      this.unacked.push(frame)
      this.sentAt.set(frame.n, Date.now())
      this.send(frame)
    }
  }

  private static typeOf(message: string): unknown {
    try {
      return JSON.parse(message).type
    } catch {
      return undefined
    }
  }

  private send(body: Body): void {
    Rakkit.post({ type: "net", frame: { ...body, s: this.session } })
  }

  private tick(): void {
    if (this.broken) {
      return
    }
    if (this.peerSession === null) {
      this.send({ k: "hello" })
    }
    const now = Date.now()
    for (const frame of this.unacked) {
      if (now - (this.sentAt.get(frame.n) ?? 0) >= RESEND_EVERY) {
        this.sentAt.set(frame.n, now)
        this.send(frame)
      }
    }
  }

  /**
   * The other side's game started afresh (their page was reloaded) while this
   * one was mid-game: the two can no longer agree on the table. The page is
   * told, and so is the other game, which gives up too.
   */
  private breakOff(): void {
    if (this.broken) {
      return
    }
    this.broken = true
    Rakkit.post({ type: "broken" })
    this.send({ k: "x" })
  }

  private receive(frame: Frame): void {
    if (!frame) {
      return
    }
    if (this.broken) {
      // Whoever is still talking to this game has to be told it is over.
      if (frame.k !== "x") {
        this.send({ k: "x" })
      }
      return
    }
    if (frame.k === "x" || (this.peerSession ?? frame.s) !== frame.s) {
      this.breakOff()
      return
    }
    if (this.peerSession === null) {
      this.peerSession = frame.s
      this.resolveJoined()
    }
    switch (frame.k) {
      case "hello":
        this.send({ k: "hi" })
        return
      case "hi":
        return
      case "u":
        this.deliver(frame.d)
        return
      case "a":
        this.unacked = this.unacked.filter((sent) => {
          if (sent.n > frame.n) {
            return true
          }
          this.sentAt.delete(sent.n)
          return false
        })
        return
      case "r":
        if (frame.n >= this.expected) {
          this.held.set(frame.n, frame)
        }
        for (
          let next = this.held.get(this.expected);
          next;
          next = this.held.get(this.expected)
        ) {
          this.held.delete(this.expected)
          this.expected++
          this.partial += next.d
          if (next.m === 0) {
            const whole = this.partial
            this.partial = ""
            this.deliver(whole)
          }
        }
        this.send({ k: "a", n: this.expected - 1 })
    }
  }

  private deliver(message: string): void {
    for (const callback of this.subscribers) {
      callback(message)
    }
  }
}
