// Netvisor shows typographic dashes and curly quotes as "?" (seen on trial invoice 5), so every outgoing text and
// every read-back comparison goes through this 1:1 replacement; lengths never change.
export const nvText = (s: string) => s.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'").replace(/[\u201C-\u201F\u2033]/g, '"').replace(/[\u202F\u2009]/g, ' ');
