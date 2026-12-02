/**
 * A child server's clock, moved for a test (server/testkit/earlyInMoon.ts). Loaded only by an e2e harness, with
 * `node --import <this file> dist/index.js`; production never loads it, and with TEST_CLOCK_SHIFT_MS unset it changes
 * nothing. `new Date()` and `Date.now()` read the real clock plus the shift, so time still runs; a Date built from a
 * value is that value, untouched.
 */
const shift = Number(process.env.TEST_CLOCK_SHIFT_MS || 0);
if (Number.isFinite(shift) && shift !== 0) {
  const RealDate = Date;
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + shift);
      else super(...args);
    }
    static now() {
      return RealDate.now() + shift;
    }
  }
  globalThis.Date = ShiftedDate;
}
