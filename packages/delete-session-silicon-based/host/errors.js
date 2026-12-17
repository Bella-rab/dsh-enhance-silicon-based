/** One failure that carries the HTTP status and stable code its caller reports. */
export class DeleteError extends Error {
  /**
   * @param {string} message - user-facing reason.
   * @param {number} status - HTTP status to answer with.
   * @param {string} code - stable machine code the Client localizes.
   */
  constructor(message, status, code) {
    super(message)
    this.name = 'DeleteError'
    this.status = status
    this.code = code
  }
}

export const unsafePath = () => new DeleteError('Unexpected session storage layout.', 409, 'unsafe-path')
export const unavailable = () => new DeleteError('Cannot verify session activity.', 503, 'activity-unavailable')
