/**
 * Rakkit's side of the game: the game runs inside a Rakkit page, and tells
 * that page what happened with window messages. Nothing is sent anywhere
 * else: this build makes no calls to outside servers.
 */
export type RakkitMessage =
  | { type: "ready" }
  | { type: "result"; result: Record<string, unknown> }
  | { type: "attempt"; attempt: number; success: boolean; made: number }
  | { type: "drill-complete"; attempts: number; made: number }
  | { type: "exit" }
  /** One piece of a two-player game's traffic, for the other player's page. */
  | { type: "net"; frame: unknown }
  /** The two games can no longer agree on the table; the match cannot go on. */
  | { type: "broken" }

export class Rakkit {
  /** This build never calls the original game's servers. */
  static readonly offline: boolean = true

  /** Whether the game is running inside another page. */
  static embedded(): boolean {
    const self = globalThis as any
    return !!self.parent && self.parent !== self && !!self.location
  }

  /** Only the page that embeds the game, on the same site, is told. */
  static post(message: RakkitMessage): void {
    if (!Rakkit.embedded()) {
      return
    }
    globalThis.parent.postMessage(
      { source: "rakkit-cue", ...message },
      globalThis.location.origin
    )
  }

  /** Whether this is a game against another Rakkit player. */
  static match(): boolean {
    return Rakkit.param("match") !== null
  }

  static param(name: string): string | null {
    return new URLSearchParams(globalThis.location?.search ?? "").get(name)
  }
}
