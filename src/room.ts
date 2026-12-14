// The transport under net.ts. A room is a star: one window is the host, the others are its
// clients, and the host's messages reach everyone while a client's reach the rest of the room.
// relayRoom.ts is the real one; localRoom.ts stands in for it between windows of one browser.
export interface Room {
  // True while this window is the host. Changes when the host leaves.
  readonly host: boolean
  // Settles once the first role is held.
  readonly ready: Promise<void>
  // To everyone else in the room.
  send(msg: unknown): void
  // Host only: to a single client link.
  sendTo(link: string, msg: unknown): void
  // `link` is the client link on the host and the constant 'host' on a client.
  onMessage(cb: (msg: unknown, link: string) => void): void
  // Host: a client link opened or closed. Client: the link to the host went down.
  onLink(cb: (up: boolean, link: string) => void): void
  // After every change of role, including the first one.
  onRole(cb: (host: boolean) => void): void
  // The room stayed unreachable for too long and is closed.
  onLost(cb: () => void): void
  // Client: the host said goodbye, so stop waiting for it.
  reelect(): void
  close(): void
}
